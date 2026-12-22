const maximumHeader = 1024 * 1024;
export const liveHistoryLimit = 3 * 60 * 60;

export type PlaybackStreamEvent = {
  phase: 'Playback ticket' | 'Stream request' | 'Reading stream' | 'Video buffer';
  outcome: 'Stream ended' | 'Stream failed';
  status?: number;
  end?: number;
};

function initialization(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 0; offset + 8 <= bytes.length;) {
    const size = data.getUint32(offset);
    if (size < 8) throw new Error('Invalid stream initialization');
    if (offset + size > bytes.length) return;
    if (data.getUint32(offset + 4) === 0x6d6f6f76) return bytes.subarray(offset + 8, offset + size);
    offset += size;
  }
}

function codecType(header: Uint8Array) {
  let video: string | undefined;
  let audio = false;
  for (let position = 4; position + 8 < header.length; position++) {
    const type = String.fromCharCode(...header.subarray(position, position + 4));
    if (type === 'avcC' && header[position + 4] === 1) {
      video = `avc1.${Array.from(header.subarray(position + 5, position + 8), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    }
    if (type === 'mp4a') audio = true;
  }
  if (!video) throw new Error('The stream has no supported video track');
  return `video/mp4; codecs="${video}${audio ? ',mp4a.40.2' : ''}"`;
}

function waitFor(target: EventTarget, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const done = (error?: unknown) => {
      target.removeEventListener(event, complete);
      target.removeEventListener('error', failed);
      signal.removeEventListener('abort', abort);
      if (error) reject(error); else resolve();
    };
    const complete = () => done();
    const failed = () => done(new Error('Video buffer failed'));
    const abort = () => done(signal.reason);
    target.addEventListener(event, complete, { once: true });
    target.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', abort, { once: true });
  });
}

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function fetchPlayback(url: string, signal: AbortSignal, reportStatus?: (status: number | undefined) => void) {
  for (const retry of [0, 650, 1300]) {
    if (retry) await delay(retry, signal);
    reportStatus?.(undefined);
    const response = await fetch(url, { credentials: 'omit', signal });
    reportStatus?.(response.status);
    if (response.ok && response.body) return response.body;
    await response.body?.cancel();
    if (response.status !== 503) break;
  }
  throw new Error('Geeta did not open a media stream');
}

export function gatewayMedia(element: HTMLVideoElement, url: string, live: boolean, offset: number, desiredPlaying: () => boolean,
  failed: () => void, complete: (duration: number) => void, observe: (event: PlaybackStreamEvent) => void) {
  const request = new AbortController();
  const { signal } = request;
  const source = new MediaSource();
  const objectUrl = URL.createObjectURL(source);
  const opened = waitFor(source, 'sourceopen', signal);
  element.src = objectUrl;
  let started = false;
  let primed = false;
  let phase: PlaybackStreamEvent['phase'] = 'Video buffer';
  let status: number | undefined;
  const bufferedEnd = () => element.buffered.length ? element.buffered.end(element.buffered.length - 1) : undefined;

  async function reconnectLive() {
    while (!signal.aborted) {
      const ranges = element.buffered;
      const current = element.currentTime;
      const hasTail = Array.from({ length: ranges.length }, (_, index) => index)
        .some(index => ranges.start(index) <= current + .1 && current < ranges.end(index) - .5);
      if (!hasTail) {
        failed();
        return;
      }
      if (!started && desiredPlaying()) {
        started = true;
        void element.play().catch(() => {});
      }
      await delay(300, signal);
    }
  }

  void (async () => {
    await opened;
    phase = 'Stream request';
    const reader = (await fetchPlayback(url, signal, code => { status = code; })).getReader();
    let buffer: SourceBuffer | undefined;
    let header: Uint8Array<ArrayBuffer> = new Uint8Array();
    async function append(bytes: Uint8Array<ArrayBuffer>) {
      if (!buffer) return;
      const trim = async (until: number) => {
        const oldest = buffer.buffered.length ? buffer.buffered.start(0) : until;
        if (until <= oldest) return false;
        buffer.remove(oldest, until);
        await waitFor(buffer, 'updateend', signal);
        return true;
      };
      try {
        buffer.appendBuffer(bytes);
      } catch (error) {
        if (!live || !(error instanceof DOMException) || error.name !== 'QuotaExceededError' || !buffer.buffered.length) throw error;
        const oldest = buffer.buffered.start(0);
        const end = buffer.buffered.end(buffer.buffered.length - 1);
        if (!(await trim(Math.min(oldest + 60, end - 15)))) throw error;
        buffer.appendBuffer(bytes);
      }
      await waitFor(buffer, 'updateend', signal);
      const ranges = buffer.buffered;
      if (!ranges.length) return;
      const first = ranges.start(0);
      const end = ranges.end(ranges.length - 1);
      if (!primed) {
        primed = true;
        if (element.currentTime < first) element.currentTime = first;
      }
      const current = element.currentTime;
      if (!started && (!live || end - Math.max(current, first) >= 3)) {
        started = true;
        if (desiredPlaying()) void element.play().catch(() => {});
      }
      if (live) {
        source.duration = Infinity;
        source.setLiveSeekableRange?.(first, end);
        if (end - first > liveHistoryLimit + 30) await trim(end - liveHistoryLimit);
      } else {
        if (current - first > 150) await trim(current - 120);
        while (end - element.currentTime > 48) await delay(400, signal);
      }
    }
    try {
      while (!signal.aborted) {
        phase = 'Reading stream';
        const { done, value } = await reader.read();
        if (done) break;
        phase = 'Video buffer';
        if (buffer) { await append(value); continue; }
        const combined = new Uint8Array(header.length + value.length);
        combined.set(header);
        combined.set(value, header.length);
        header = combined;
        const metadata = initialization(header);
        if (metadata) {
          buffer = source.addSourceBuffer(codecType(metadata));
          if (offset) buffer.timestampOffset = offset;
          await append(header);
        } else if (header.length > maximumHeader) throw new Error('Incomplete video initialization');
      }
      if (!buffer) throw new Error('The stream did not return video');
      if (!signal.aborted && source.readyState === 'open') {
        observe({ outcome: 'Stream ended', phase, status, end: bufferedEnd() });
        if (live) await reconnectLive();
        else {
          source.endOfStream();
          if (Number.isFinite(source.duration) && source.duration > offset) complete(source.duration);
        }
      }
    } finally {
      if (!signal.aborted) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  })().catch(() => {
    if (signal.aborted) return;
    observe({ outcome: 'Stream failed', phase, status, end: bufferedEnd() });
    if (live) void reconnectLive().catch(() => {});
    else failed();
  });

  return () => {
    request.abort();
    element.pause();
    element.removeAttribute('src');
    element.load();
    URL.revokeObjectURL(objectUrl);
  };
}
