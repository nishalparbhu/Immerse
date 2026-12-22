import { useEffect, useMemo, useRef, useState } from 'react';
import { ConnectedPlayer } from './player-lab';
import type { PlayerBinding, PlayerRecording } from './player-lab';
import { catalogueMarkers, fullMovieRuntime, fullRewindGuide, fullTicket, fullTracks, GeetaResponseError, stableVodRuntime } from './full-media';
import type { Airing, FullTrack, Source, Ticket } from './full-media';
import { gatewayMedia, liveHistoryLimit } from './player-media-stream';
import type { PlaybackStreamEvent } from './player-media-stream';
import { playbackClock } from './player-timeline';
import { GlassButton, GlassCard, toast } from '../../src/ui/liquid-glass';
import { ui, uiMessage } from '../../src/prototypes/shared-homepages/ui-language';
import { remoteKey } from '../../src/prototypes/shared-homepages/spatial';
import { NavigationIcon } from './navigation-icons';
import { captionOptions, downloadSubtitle, findSubtitle, readSavedSubtitle, saveSubtitle, titleCaptionPreference } from './player-captions';
import { observeSourceHeight } from './observed-resolution';
import type { SubtitleCue, SubtitleIdentity } from './player-captions';

const quality = new Map([[1000000, 360], [2000000, 480], [3000000, 720], [6000000, 1080], [12000000, 1440], [20000000, 2160]]);
const unixTime = () => Date.now() / 1000;
const airingKey = (row: Airing) => `${row.channelId}:${row.id}`;
const mergeTracks = (known: FullTrack[], found: FullTrack[]) => [...new Map([...found, ...known].map(track => [track.Index, track])).values()]
  .sort((first, second) => first.Index - second.Index);

function automaticHeight() {
  const connection = (navigator as Navigator & { connection?: { effectiveType?: string; downlink?: number; saveData?: boolean } }).connection;
  if (connection?.saveData || connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g') return 480;
  if (connection?.effectiveType === '3g') return 720;
  return connection?.downlink && connection.downlink < 5 ? 1080 : 2160;
}
const resumeKey = (source: Source, profile?: string) => `immerse.full-progress.${profile ? `${profile}.` : ''}${source.kind}.${source.series ?? ''}.${source.id}.${source.start ?? ''}`;
const viewingPrefix = (profile: string) => `immerse.full-viewing.${profile}.`;
const viewingKey = (source: Source, profile: string) => `${viewingPrefix(profile)}${source.series ? 'series' : source.kind}.${source.series || source.id}`;
type FullViewing = { position: number; duration: number; watchedAt: number; episode?: string };
export function fullViewing(source: Source, profile?: string): FullViewing | undefined {
  if (!profile) return;
  try {
    const value = localStorage.getItem(viewingKey(source, profile));
    return value ? JSON.parse(value) as FullViewing : undefined;
  } catch { return; }
}
export function fullViewingSnapshot(profile?: string) {
  const history = new Map<string, FullViewing>();
  const recent: { id: string; watchedAt: number }[] = [];
  if (profile) try {
    const prefix = viewingPrefix(profile);
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const value = localStorage.getItem(key);
        if (!value) continue;
        const progress: FullViewing = JSON.parse(value);
        history.set(key, progress);
      } catch {}
    }
    const previousPrefix = `immerse.full-progress.${profile}.`;
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(previousPrefix)) continue;
      const media = /^(movies\.|episodes\.([0-9]{1,14}))\.([0-9]{1,14})\.$/.exec(key.slice(previousPrefix.length));
      if (!media) continue;
      const [, , series, id] = media;
      const target = `${prefix}${series ? `series.${series}` : `movies.${id}`}`;
      if (history.has(target)) continue;
      const position = Number(localStorage.getItem(key));
      if (Number.isFinite(position) && position >= 5) history.set(target, { position, duration: 0, watchedAt: 1, episode: series ? id : undefined });
    }
    for (const [key, progress] of history) {
      const media = /^(movies|series)\.([0-9]{1,14})$/.exec(key.slice(prefix.length));
      if (media && progress && progress.position >= 5 && (!progress.duration || progress.position < progress.duration * .95) && Number.isFinite(progress.watchedAt)) {
        recent.push({ id: `${media[1]}:${media[2]}`, watchedAt: progress.watchedAt });
      }
    }
  } catch {}
  return {
    lookup: (source: Source) => profile ? history.get(viewingKey(source, profile)) : undefined,
    recent: recent.sort((first, second) => second.watchedAt - first.watchedAt).slice(0, 24),
  };
}
export function fullProgress(source: Source, profile?: string) {
  if (source.kind === 'live') return 0;
  try { return Math.max(0, Number(localStorage.getItem(resumeKey(source, profile))) || 0); } catch { return 0; }
}

export function FullPlayer({ source, title, episode, subtitleIdentity, profile, resume, exit, recording, nextEpisode, autoCaptionLanguage }: {
  source: Source; title: string; episode?: string; subtitleIdentity?: SubtitleIdentity; profile?: string; resume: boolean; exit: () => void; recording?: PlayerRecording;
  nextEpisode?: (signal: AbortSignal) => Promise<((language?: string) => void) | undefined>;
  autoCaptionLanguage?: string;
}) {
  const locale = document.documentElement.lang || 'en';
  const captionKey = `${profile ?? 'default'}:${source.kind}:${source.series ?? ''}:${source.id}`;
  const [subtitleLanguage] = useState(() => autoCaptionLanguage ?? /^external:([a-z]{2,3})$/.exec(titleCaptionPreference(captionKey) ?? '')?.[1] ?? locale.split('-')[0]);
  const subtitleKey = subtitleIdentity ? `${captionKey}:${subtitleLanguage}` : undefined;
  const languages = useMemo(() => new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' }), [locale]);
  const video = useRef<HTMLVideoElement>(null);
  const still = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [issued, setIssued] = useState<{ key: string; ticket: Ticket }>();
  const [bitrate, setBitrate] = useState(0);
  const [autoHeight, setAutoHeight] = useState(automaticHeight);
  const [failed, setFailed] = useState(false);
  const initial = useRef(resume ? fullProgress(source, profile) : 0);
  const [offset, setOffset] = useState(initial.current);
  const [retry, setRetry] = useState(0);
  const [ticketReload, setTicketReload] = useState(0);
  const [audio, setAudio] = useState(-1);
  const [subtitles, setSubtitles] = useState(-1);
  const [captionLines, setCaptionLines] = useState('');
  const [externalTrack, setExternalTrack] = useState<SubtitleCue[] | false>();
  const [savedSubtitle, setSavedSubtitle] = useState<SubtitleCue[]>();
  const [subtitlesRestored, setSubtitlesRestored] = useState(!subtitleKey);
  const [tracksReady, setTracksReady] = useState(false);
  const autoCaption = useRef<AbortController>();
  const captionChosen = useRef(false);
  const [externalLines, setExternalLines] = useState('');
  const downloadedTrack = useRef<TextTrack>();
  useEffect(() => {
    if (!subtitleKey) return;
    let disposed = false;
    void readSavedSubtitle(subtitleKey).then(track => {
      if (disposed) return;
      setSavedSubtitle(track);
      if (track && !autoCaptionLanguage && !captionChosen.current && titleCaptionPreference(captionKey) === `external:${subtitleLanguage}`) setExternalTrack(track);
      setSubtitlesRestored(true);
    });
    return () => { disposed = true; };
  }, [captionKey, subtitleKey, subtitleLanguage, autoCaptionLanguage]);
  const [tracks, setTracks] = useState<{ audio: FullTrack[]; subtitles: FullTrack[] }>({ audio: [], subtitles: [] });
  const [history, setHistory] = useState<Airing[]>([]);
  const archiveOptions = useRef<Airing[]>([]);
  const [airing, setAiring] = useState<Airing>();
  const [liveArchiveCurrent, setLiveArchiveCurrent] = useState(false);
  const captions = useRef<TextTrack>();
  const wantsPlayback = useRef(true);
  const liveClock = useRef<number>();
  const followingLive = useRef(true);
  const joiningLive = useRef(false);
  const pendingLivePosition = useRef<number>();
  const attemptedArchives = useRef(new Set<string>());
  const checkpoint = useRef(initial.current);
  const viewed = useRef(false);
  const saveViewing = useRef<() => void>();
  const highest = useRef(0);
  const knownDuration = useRef(source.runtime || 0);
  const [timings, setTimings] = useState<{ source: Source; duration: number; rows: NonNullable<Source['segments']> }>();
  const [next, setNext] = useState<(language?: string) => void>();
  const [countdown, setCountdown] = useState<number>();
  const [segment, setSegment] = useState<NonNullable<Source['segments']>[number]>();
  const countdownStarted = useRef(false);
  const countdownDismissed = useRef(false);
  const completed = useRef(false);
  const runtimeLookup = useRef<Promise<number>>();
  const mediaAttempt = useRef(0);
  const usesMediaBuffer = useRef(false);
  const interruptedAt = useRef<number>();
  const streamEvent = useRef<PlaybackStreamEvent & { utc: string }>();
  const retryPosition = useRef<number>();
  const live = source.kind === 'live';
  const liveStream = live && !airing;
  const height = quality.get(bitrate) ?? autoHeight;
  const stream = useMemo<Source>(() => airing ? { kind: 'archive', id: airing.channelId ?? source.id, start: airing.id } : source, [source, airing]);
  const key = `${stream.kind}:${stream.id}:${stream.start ?? ''}:${height}:${audio}:${subtitles}:${offset}:${retry}:${ticketReload}`;
  const ticket = issued?.key === key ? issued.ticket : undefined;

  const duration = ticket?.duration;
  const markers = useMemo(() => {
    const native = source.segments ?? [];
    if (!timings || timings.source !== source || timings.duration !== duration) return native;
    return [...native, ...timings.rows.filter(row => !native.some(local => local.kind === row.kind &&
      (row.kind !== 'Chapter' || row.start === local.start)))].sort((a, b) => a.start - b.start);
  }, [timings, source, duration]);
  useEffect(() => {
    if (!duration || !['episodes', 'movies'].includes(source.kind)) return;
    const request = new AbortController();
    void catalogueMarkers(source, duration, request.signal).then(rows => {
      if (!request.signal.aborted) setTimings({ source, rows, duration });
    }).catch(() => {});
    return () => request.abort();
  }, [source, duration]);

  useEffect(() => {
    if (!nextEpisode) return;
    const request = new AbortController();
    void nextEpisode(request.signal).then(advance => {
      if (advance && !request.signal.aborted) {
        setNext(() => advance);
        if (completed.current || markers.some(({ kind, start, end }) => kind === 'Outro' && end <= knownDuration.current + 1 && start <= checkpoint.current && checkpoint.current < end)) beginCountdown();
      }
    }).catch(() => {});
    return () => request.abort();
  }, [nextEpisode, markers]);

  function chooseCaption() {
    captionChosen.current = true;
    autoCaption.current?.abort();
  }

  function beginCountdown() {
    if (countdownStarted.current || countdownDismissed.current) return;
    countdownStarted.current = true;
    setSeconds(5);
    setCountdown(Date.now() + 5000);
  }

  function stopCountdown() {
    countdownStarted.current = false;
    setCountdown(undefined);
  }

  const [seconds, setSeconds] = useState(5);
  useEffect(() => {
    if (countdown === undefined || !next) return;
    const tick = () => {
      const remaining = Math.ceil((countdown - Date.now()) / 1000);
      if (remaining <= 0) {
        setCountdown(undefined);
        checkpoint.current = Math.max(checkpoint.current, knownDuration.current);
        saveViewing.current?.();
        const nativeLanguage = subtitles >= 0 && captionOptions(tracks.subtitles, subtitles).find(({ track }) => track.Index === subtitles)?.key.split(':')[0];
        next(externalTrack ? subtitleLanguage : nativeLanguage && nativeLanguage !== 'und' ? nativeLanguage : undefined);
      } else setSeconds(remaining);
    };
    const timer = window.setInterval(tick, 100);
    const returnToPlayer = (event: KeyboardEvent) => {
      if (remoteKey(event) !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      countdownDismissed.current = true;
      stopCountdown();
      stage.current?.querySelector<HTMLElement>('[data-stop=lab-play]')?.focus({ preventScroll: true });
    };
    window.addEventListener('keydown', returnToPlayer, true);
    return () => { window.clearInterval(timer); window.removeEventListener('keydown', returnToPlayer, true); };
  }, [countdown, next, externalTrack, subtitleLanguage, subtitles, tracks.subtitles]);

  function keepFrame() {
    const media = video.current;
    const frame = still.current;
    if (!media || !frame || media.readyState < 2 || !media.videoWidth) return;
    const width = Math.min(media.videoWidth, 1280);
    frame.width = width;
    frame.height = Math.round(width * media.videoHeight / media.videoWidth);
    frame.getContext('2d')?.drawImage(media, 0, 0, frame.width, frame.height);
    frame.hidden = false;
  }

  function clearFrame() { if (still.current) still.current.hidden = true; }

  function recordStreamEvent(event: PlaybackStreamEvent) {
    streamEvent.current = { ...event, utc: new Date().toISOString().slice(11, 19) };
  }

  function markInterruption(position: number) {
    if (countdownStarted.current) stopCountdown();
    setCountdown(undefined);
    if (interruptedAt.current !== undefined) return;
    interruptedAt.current = position;
    checkpoint.current = position;
    keepFrame();
    video.current?.pause();
    setFailed(true);
  }

  function switchArchive(target: number, next?: Airing) {
    keepFrame();
    joiningLive.current = !next;
    if (next) followingLive.current = false;
    pendingLivePosition.current = target;
    interruptedAt.current = undefined;
    mediaAttempt.current = 0;
    if (next) attemptedArchives.current.add(airingKey(next));
    setAiring(next);
    setOffset(next ? Math.floor(target - next.start) : 0);
    setRetry(value => value + 1);
  }

  function delayedPosition(media: HTMLVideoElement) {
    const clock = airing ? airing.start + (usesMediaBuffer.current ? 0 : offset) : liveClock.current ?? unixTime() - media.currentTime;
    return pendingLivePosition.current ?? clock + media.currentTime;
  }

  function archiveAt(target: number) {
    return archiveOptions.current.find(row => row.start <= target && target < Math.min(row.end, unixTime() - 2) &&
      !attemptedArchives.current.has(airingKey(row)));
  }

  function recoverDelayed(target: number, alternative = archiveAt(target)) {
    if (alternative) switchArchive(target, alternative);
    else {
      pendingLivePosition.current = target;
      markInterruption(target);
    }
  }

  function recoverArchive() {
    if (!live || !airing) return false;
    const target = pendingLivePosition.current ?? airing.start + offset;
    attemptedArchives.current.add(airingKey(airing));
    const next = archiveAt(target);
    if (!next && mediaAttempt.current++ < 1) return false;
    recoverDelayed(target, next);
    return true;
  }

  useEffect(() => {
    if (!live) return;
    const request = new AbortController();
    const update = () => void fullRewindGuide(source.id, liveArchiveCurrent, request.signal).then(response => {
      if (!request.signal.aborted) {
        archiveOptions.current = response;
        setHistory(response);
      }
    }).catch(() => {});
    update();
    const timer = setInterval(update, 60_000);
    return () => { request.abort(); clearInterval(timer); };
  }, [live, source.id, liveArchiveCurrent]);

  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    void fullTicket(stream, height, audio, subtitles, request.signal).then((item) => {
      if (request.signal.aborted) return;
      if (live && item.liveArchiveCurrent) setLiveArchiveCurrent(true);
      if (!live) {
        const expected = source.runtime || knownDuration.current;
        knownDuration.current = stableVodRuntime(item.duration, expected);
        if (source.kind === 'movies' && item.duration < 300 && expected < 600) {
          runtimeLookup.current ??= fullMovieRuntime(source, AbortSignal.timeout(14000)).catch(() => 0);
          void runtimeLookup.current.then(runtime => {
            if (!request.signal.aborted && runtime) knownDuration.current = stableVodRuntime(item.duration, runtime);
          });
        }
      }
      setIssued({ key, ticket: item });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      recordStreamEvent({ phase: 'Playback ticket', outcome: 'Stream failed',
        status: error instanceof GeetaResponseError ? error.status : undefined });
      if (recoverArchive()) return;
      if (live && airing) setRetry(value => value + 1);
      else setFailed(true);
    });
    return () => request.abort();
  }, [key, stream, source, height, audio, subtitles, live, ticketReload]);

  useEffect(() => {
    if (!ticket || !video.current) return;
    const element = video.current;
    const url = `${ticket.base}/media/${ticket.token}?offset=${Math.floor(offset)}&attempt=${retry}`;
    let stall: number | undefined;
    let hasPlayed = false;
    let failing = false;
    let startup: number | undefined;
    if (liveStream) liveClock.current = undefined;
    setFailed(false);
    const atRequestedFrame = () => element.readyState >= 2 && !element.seeking &&
      (liveStream || !usesMediaBuffer.current || element.currentTime >= offset - .2);
    const ready = () => {
      if (atRequestedFrame()) {
        if (liveStream && joiningLive.current) {
          joiningLive.current = false;
          followingLive.current = true;
        }
        interruptedAt.current = undefined;
        pendingLivePosition.current = undefined;
        clearFrame();
        window.clearTimeout(startup);
        mediaAttempt.current = 0;
      }
      highest.current = Math.max(highest.current, element.videoHeight);
      if (liveStream && followingLive.current) liveClock.current = unixTime() - element.currentTime;
    };
    const fail = () => {
      if (failing) return;
      if (!live && hasPlayed && element.error) {
        markInterruption((usesMediaBuffer.current ? 0 : offset) + element.currentTime);
        return;
      }
      if (!liveStream && atRequestedFrame() && !element.error) return;
      failing = true;
      if (liveStream && !followingLive.current && !joiningLive.current) {
        recoverDelayed(delayedPosition(element));
        return;
      }
      if (live && airing && !hasPlayed) {
        if (!recoverArchive()) setRetry(value => value + 1);
        return;
      }
      if (live && airing) {
        attemptedArchives.current.add(airingKey(airing));
        recoverDelayed(delayedPosition(element));
        return;
      }
      if (mediaAttempt.current++ < 1) {
        setRetry(current => current + 1);
      } else setFailed(true);
    };
    const resumed = () => {
      if (live && airing && !atRequestedFrame()) return;
      if (!live && interruptedAt.current !== undefined && atRequestedFrame()) ready();
      hasPlayed = true;
      window.clearTimeout(stall);
      stall = undefined;
    };
    const waiting = () => {
      if (!hasPlayed || !wantsPlayback.current || stall !== undefined) return;
      if (!live) {
        stall = window.setTimeout(() => {
          stall = undefined;
          if (wantsPlayback.current && !element.paused && !element.seeking && element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
            markInterruption((usesMediaBuffer.current ? 0 : offset) + element.currentTime);
          }
        }, 10_000);
        return;
      }
      if (!liveStream || bitrate || !followingLive.current) return;
      const actual = Math.min(height, element.videoHeight || height);
      const lower = [1080, 720, 480, 360].find(candidate => candidate < actual - 16);
      if (!lower) return;
      stall = window.setTimeout(() => {
        stall = undefined;
        if (wantsPlayback.current && element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) setAutoHeight(lower);
      }, 2600);
    };
    element.addEventListener('loadeddata', ready, { once: true });
    element.addEventListener('error', fail);
    element.addEventListener('playing', resumed);
    element.addEventListener('waiting', waiting);
    if (live && airing) startup = window.setTimeout(fail, 22_000);
    usesMediaBuffer.current = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('video/mp4; codecs="avc1.42e01e,mp4a.40.2"');
    const detach = usesMediaBuffer.current ? gatewayMedia(element, url, liveStream, liveStream ? 0 : offset, () => wantsPlayback.current, fail,
      (duration) => { if (!live && !knownDuration.current) knownDuration.current = duration; },
      recordStreamEvent) : undefined;
    if (!detach) {
      element.src = url;
      if (wantsPlayback.current) void element.play().catch(() => {});
    }
    return () => {
      keepFrame();
      window.clearTimeout(stall);
      window.clearTimeout(startup);
      element.removeEventListener('loadeddata', ready);
      element.removeEventListener('error', fail);
      element.removeEventListener('playing', resumed);
      element.removeEventListener('waiting', waiting);
      if (detach) detach();
      else { element.pause(); element.removeAttribute('src'); element.load(); }
    };
  }, [ticket, offset, retry, live, liveStream, bitrate, height]);

  useEffect(() => {
    if (!ticket) return;
    if (!ticket.selectableTracks) { setTracksReady(true); return; }
    const abort = new AbortController();
    let attempts = 0;
    const update = () => {
      if (++attempts > 15) { clearInterval(timer); setTracksReady(true); return; }
      void fullTracks(ticket, abort.signal).then((data) => {
        if (abort.signal.aborted) return;
        if (data.sourceHeight) {
          highest.current = Math.max(highest.current, data.sourceHeight);
          observeSourceHeight(stream, data.sourceHeight);
        }
        if (data.audio.length || data.subtitles.length) setTracks(current => ({
          audio: mergeTracks(current.audio, data.audio), subtitles: mergeTracks(current.subtitles, data.subtitles),
        }));
        if (data.sourceHeight || data.audio.length || data.subtitles.length) setTracksReady(true);
      }).catch(() => {});
    };
    const timer = setInterval(update, 700);
    update();
    return () => { clearInterval(timer); abort.abort(); };
  }, [ticket, stream]);

  useEffect(() => () => autoCaption.current?.abort(), []);
  useEffect(() => {
    if (!subtitleIdentity || !subtitleKey || !autoCaptionLanguage || !subtitlesRestored || !tracksReady || captionChosen.current || autoCaption.current) return;
    const options = captionOptions(tracks.subtitles, subtitles);
    const native = options.find(({ key }) => key === `${autoCaptionLanguage}:full`) ??
      options.find(({ key }) => key === `${autoCaptionLanguage}:cc`);
    if (native) {
      captionChosen.current = true;
      titleCaptionPreference(captionKey, native.key);
      setOffset(Math.floor(checkpoint.current));
      setSubtitles(native.track.Index);
      return;
    }
    const request = new AbortController();
    autoCaption.current = request;
    void (async () => {
      let track = savedSubtitle;
      if (!track) {
        const match = await findSubtitle(subtitleIdentity, autoCaptionLanguage, request.signal);
        if (match.status !== 'found') return;
        track = await downloadSubtitle(match.token, request.signal);
        await saveSubtitle(subtitleKey, track);
      }
      if (request.signal.aborted) return;
      titleCaptionPreference(captionKey, `external:${autoCaptionLanguage}`);
      setSavedSubtitle(track);
      setExternalTrack(track);
    })().catch(() => {});
  }, [autoCaptionLanguage, captionKey, savedSubtitle, subtitleIdentity, subtitleKey, subtitles, subtitlesRestored, tracks.subtitles, tracksReady]);

  useEffect(() => {
    const element = video.current;
    setCaptionLines('');
    if (!ticket?.selectableTracks || !element || subtitles < 0) { if (captions.current) captions.current.mode = 'disabled'; return; }
    const track = captions.current ??= element.addTextTrack('subtitles', 'Subtitles');
    track.mode = 'hidden';
    const abort = new AbortController();
    const added = new Set<string>();
    let previous = '';
    let timer: number;
    const timeline = usesMediaBuffer.current && !liveStream ? offset : 0;
    const publish = () => setCaptionLines([...new Set(Array.from(track.activeCues ?? [], cue =>
      cue instanceof VTTCue ? cue.getCueAsHTML().textContent ?? '' : '').filter(Boolean))].join('\n'));
    track.addEventListener('cuechange', publish);
    const seconds = (value: string) => value.split(':').map(Number).reduce((total, part) => total * 60 + part, 0);
    const refresh = () => {
      void fetch(`${ticket.base}/captions/${ticket.token}`, { signal: abort.signal }).then(response => response.ok ? response.text() : '').then((vtt) => {
        if (!vtt || abort.signal.aborted || typeof VTTCue === 'undefined') return;
        const blocks = vtt.split(/\r?\n\r?\n/);
        if (previous !== vtt) blocks.pop();
        previous = vtt;
        for (const block of blocks) {
          const timing = block.match(/^(\d[\d:.]+) --> (\d[\d:.]+)[^\n]*\r?\n([\s\S]+)/m);
          if (!timing) continue;
          const from = seconds(timing[1]);
          const to = seconds(timing[2]);
          const text = timing[3].trim();
          const id = `${from}:${to}:${text}`;
          if (!text || added.has(id) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
          track.addCue(new VTTCue(from + timeline, to + timeline, text));
          added.add(id);
        }
        publish();
      }).catch(() => {}).finally(() => { if (!abort.signal.aborted) timer = window.setTimeout(refresh, 1600); });
    };
    refresh();
    return () => { abort.abort(); window.clearTimeout(timer); track.removeEventListener('cuechange', publish); for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue); };
  }, [ticket, subtitles, offset, retry, liveStream]);

  useEffect(() => {
    const element = video.current;
    setExternalLines('');
    if (!externalTrack || !element) return;
    const track = downloadedTrack.current ??= element.addTextTrack('subtitles', 'Downloaded subtitles');
    const origin = usesMediaBuffer.current ? 0 : offset;
    for (const { start, end, text } of externalTrack) {
      if (end > origin) track.addCue(new VTTCue(Math.max(0, start - origin), end - origin, text));
    }
    const update = () => setExternalLines(Array.from(track.activeCues ?? [], cue => (cue as VTTCue).text).join('\n'));
    track.mode = 'hidden';
    track.addEventListener('cuechange', update);
    update();
    return () => {
      track.removeEventListener('cuechange', update);
      for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue);
      track.mode = 'disabled';
    };
  }, [externalTrack, ticket, offset, retry]);

  useEffect(() => {
    if (live) return;
    const save = () => {
      const seconds = checkpoint.current;
      if (!viewed.current || seconds < 5) return;
      try {
        localStorage.setItem(resumeKey(source, profile), String(seconds));
        if (profile && (source.kind === 'movies' || source.kind === 'episodes')) {
          const progress: FullViewing = { position: seconds, duration: knownDuration.current, watchedAt: Date.now(), episode: source.series ? source.id : undefined };
          localStorage.setItem(viewingKey(source, profile), JSON.stringify(progress));
        }
      } catch {}
    };
    const timer = setInterval(save, 4000);
    saveViewing.current = save;
    return () => { clearInterval(timer); save(); saveViewing.current = undefined; };
  }, [source, live, profile]);

  const player = useMemo<PlayerBinding>(() => {
    const clockOrigin = (media: HTMLVideoElement, edge: number) => airing ?
      airing.start + (usesMediaBuffer.current ? 0 : offset) : liveClock.current ?? edge - media.currentTime;
    const windowFor = (media: HTMLVideoElement | null) => {
      if (!live || !media) return undefined;
      const ranges = usesMediaBuffer.current ? media.buffered : media.seekable;
      const edge = unixTime();
      const origin = clockOrigin(media, edge);
      const following = followingLive.current && !media.paused;
      const position = following ? edge : pendingLivePosition.current ?? origin + media.currentTime;
      const available: [number, number][] = history.filter(row => row.end > edge - liveHistoryLimit)
        .map(row => [row.start, Math.min(row.end, edge - 2)]);
      if (liveStream) for (let index = 0; index < ranges.length; index++) available.push([origin + ranges.start(index), origin + ranges.end(index)]);
      const first = history.length ? edge - liveHistoryLimit : Math.max(edge - liveHistoryLimit, Math.min(edge, ...available.map(([start]) => start)));
      return { first, edge, behind: Math.max(0, edge - position), following, available };
    };
    const changeStream = (next: Airing | undefined, seconds: number) => {
      if (live) {
        attemptedArchives.current.clear();
        switchArchive(next ? next.start + seconds : 0, next);
        return;
      }
      keepFrame();
      mediaAttempt.current = 0;
      interruptedAt.current = undefined;
      setAiring(next);
      setOffset(seconds);
      setRetry(current => current + 1);
    };
    const goLive = () => {
      const element = video.current;
      wantsPlayback.current = true;
      if (airing || interruptedAt.current !== undefined || !element?.buffered.length) {
        attemptedArchives.current.clear();
        switchArchive(element ? delayedPosition(element) : unixTime());
        return;
      }
      if (element.buffered.length) {
        followingLive.current = true;
        pendingLivePosition.current = undefined;
        const last = element.buffered.length - 1;
        element.currentTime = Math.max(element.buffered.start(last), element.buffered.end(last) - 3);
        liveClock.current = unixTime() - element.currentTime;
        return element.play();
      }
    };
    const move = (seconds: number) => {
      if (countdownStarted.current) stopCountdown();
      const media = video.current;
      if (!media) return;
      const window = windowFor(media);
      const target = live && window ? Math.max(window.first, Math.min(window.edge, seconds)) : seconds;
      if (live && window && target >= window.edge - 1) { goLive(); return; }
      if (live && !airing && followingLive.current) liveClock.current = unixTime() - media.currentTime;
      const origin = live ? clockOrigin(media, unixTime()) : usesMediaBuffer.current ? 0 : offset;
      const time = target - (origin ?? Infinity);
      const ranges = media.buffered;
      const seekable = media.seekable;
      const canSeekInBuffer = live || usesMediaBuffer.current || Array.from({ length: seekable.length }, (_, index) => index)
        .some(index => time >= seekable.start(index) && time <= seekable.end(index));
      for (let index = 0; canSeekInBuffer && interruptedAt.current === undefined && index < ranges.length; index++) {
        if (ranges.start(index) - .1 <= time && time < ranges.end(index)) {
          if (Math.abs(media.currentTime - time) < .1) return;
          if (live) {
            followingLive.current = false;
            pendingLivePosition.current = target;
          }
          keepFrame();
          media.currentTime = Math.max(ranges.start(index), time);
          return;
        }
      }
      if (!live) {
        if (ticket && !ticket.absoluteVodSeek && ticket.duration > 0 && knownDuration.current > ticket.duration && target >= ticket.duration) {
          toast(ui('This playback action is unavailable'));
          return;
        }
        if (media.readyState >= 2) wantsPlayback.current = interruptedAt.current !== undefined || !media.paused;
        changeStream(undefined, Math.floor(Math.min(target, knownDuration.current ? knownDuration.current - 1 : target)));
        return;
      }
      const past = history.find(row => row.start <= target && target < Math.min(row.end, unixTime() - 2));
      if (past) changeStream(past, Math.floor(target - past.start));
      else if (window) toast(ui('That part of the channel history is unavailable'));
    };
    const localTime = () => {
      if (interruptedAt.current !== undefined) return interruptedAt.current;
      const media = video.current;
      if (!media || !media.buffered.length) return offset;
      return Math.floor((usesMediaBuffer.current ? 0 : offset) + media.currentTime);
    };
    const displayTrack = (track: FullTrack) => ({ ...track, DisplayTitle: track.Language && /^[a-z]{2,3}$/i.test(track.Language) ? languages.of(track.Language) : undefined });
    const audioTracks = tracks.audio.map(displayTrack);
    const subtitleTracks = tracks.subtitles.map(displayTrack);
    const retryPlayback = () => {
      mediaAttempt.current = 0;
      wantsPlayback.current = true;
      if (live && !followingLive.current && !joiningLive.current && interruptedAt.current !== undefined) {
        attemptedArchives.current.clear();
        const target = interruptedAt.current;
        const next = archiveAt(target);
        if (next) switchArchive(target, next);
        else toast(ui('That part of the channel history is unavailable'));
        return;
      }
      if (!live) {
        const target = Math.floor(interruptedAt.current ?? offset);
        retryPosition.current = target;
        setOffset(target);
      }
      if (ticket) setRetry(value => value + 1);
      else setTicketReload(value => value + 1);
    };
    const chapters = markers.filter(row => row.start < knownDuration.current && row.end <= knownDuration.current + 1);
    return { id: source.id, title, episode, profile, captionKey, chapters, kind: live ? 'live' : source.kind === 'archive' ? 'replay' : 'movies', recording,
      subtitleSearch: subtitleIdentity ? {
        language: subtitleLanguage,
        find: signal => findSubtitle(subtitleIdentity, subtitleLanguage, signal),
        download: async (token, signal) => {
          chooseCaption();
          const track = await downloadSubtitle(token, signal);
          if (subtitleKey) await saveSubtitle(subtitleKey, track);
          if (!signal.aborted) { setSavedSubtitle(track); setExternalTrack(track); }
        },
        select: () => { chooseCaption(); if (savedSubtitle) setExternalTrack(savedSubtitle); },
        off: () => { chooseCaption(); setExternalTrack(false); },
      } : undefined,
      retry: live && failed && interruptedAt.current !== undefined && !archiveOptions.current.some(row =>
        row.start <= interruptedAt.current! && interruptedAt.current! < Math.min(row.end, unixTime() - 2)) ? undefined : retryPlayback,
      snapshot(includeDiagnostics = false) {
        const element = video.current;
        const liveWindow = windowFor(element);
        const ready = (element?.readyState ?? 0) >= 2 && !element?.seeking && Boolean(still.current?.hidden ?? true);
        const position = liveWindow ? liveWindow.edge - liveWindow.behind : localTime();
        const duration = knownDuration.current;
        let diagnostics: [string, string][] | undefined;
        if (includeDiagnostics) {
          const frames = element?.getVideoPlaybackQuality?.();
          diagnostics = [['Playback', 'Geeta transcoding'], ['Container', 'MP4'], ['Video codec', 'H.264']];
          if (element?.videoWidth) diagnostics.push(['Resolution', `${element.videoWidth} × ${element.videoHeight}`]);
          if (frames) diagnostics.push(['Dropped frames', `${frames.droppedVideoFrames} / ${frames.totalVideoFrames}`]);
          const event = streamEvent.current;
          if (event) {
            diagnostics.push(['Last playback event', event.outcome], ['UTC', event.utc], ['Stream phase', event.phase]);
            if (event.status !== undefined) diagnostics.push(['HTTP status', String(event.status)]);
            if (!live && event.end !== undefined) diagnostics.push(['Buffered through', playbackClock(event.end)]);
          }
          if (!live && duration > 0) diagnostics.push(['Reported runtime', playbackClock(duration)]);
          if (retryPosition.current !== undefined) diagnostics.push(['Retry position', playbackClock(retryPosition.current)]);
        }
        return { title, ready, failed, interrupted: interruptedAt.current !== undefined,
          captionLines: externalTrack === undefined ? captionLines : externalLines, externalSubtitle: Boolean(externalTrack),
          savedSubtitle: Boolean(savedSubtitle), subtitlesRestored, inheritedSubtitles: Boolean(autoCaptionLanguage), captionInventoryReady: tracksReady,
          paused: ready ? element!.paused : !wantsPlayback.current, position, duration, liveWindow,
          canSeek: live ? Boolean(liveWindow && liveWindow.edge > liveWindow.first + 1) : duration > 0,
          muted: element?.muted ?? false, volume: element?.volume ?? 1, speed: element?.playbackRate ?? 1, full: Boolean(document.fullscreenElement),
          diagnostics, bitrate: bitrate || undefined, autoQuality: bitrate === 0, height: highest.current,
          audio: audioTracks, subtitles: subtitleTracks,
          audioIndex: audio >= 0 ? audio : tracks.audio[0]?.Index, subtitleIndex: externalTrack === undefined ? subtitles : -1 };
      },
      toggle() {
        const element = video.current;
        if (!element) return;
        if (interruptedAt.current !== undefined) { retryPlayback(); return; }
        wantsPlayback.current = element.readyState >= 2 ? element.paused : !wantsPlayback.current;
        if (wantsPlayback.current) {
          if (liveStream && !followingLive.current && element.buffered.length && element.currentTime + .1 < element.buffered.start(0)) {
            recoverDelayed(delayedPosition(element));
            return;
          }
          return element.play();
        }
        if (live && followingLive.current) {
          liveClock.current = unixTime() - element.currentTime;
          followingLive.current = false;
        }
        element.pause();
      },
      seek: move,
      liveEdge: goLive,
      audio(index) { if (!live || airing) setOffset(localTime()); mediaAttempt.current = 0; setAudio(index); },
      subtitles(index) {
        chooseCaption();
        setExternalTrack(undefined);
        if (index === subtitles) return;
        if (!live || airing) setOffset(localTime());
        mediaAttempt.current = 0;
        setSubtitles(index);
      },
      speed(rate) { if (video.current) video.current.playbackRate = rate; },
      volume(value) { if (video.current) { video.current.volume = value; video.current.muted = value === 0; } },
      mute() { if (video.current) video.current.muted = !video.current.muted; },
      quality(next) {
        if (next === bitrate || next && !quality.has(next)) return;
        if (!live || airing) setOffset(localTime());
        mediaAttempt.current = 0;
        if (!next) setAutoHeight(automaticHeight());
        setBitrate(next);
      },
      fullscreen() { return document.fullscreenElement ? document.exitFullscreen?.() : stage.current?.requestFullscreen?.(); },
      async exit() { saveViewing.current?.(); if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {}); exit(); },
    };
  }, [markers, source.id, source.kind, title, episode, subtitleIdentity, profile, captionKey, subtitleKey, subtitleLanguage, savedSubtitle, subtitlesRestored, autoCaptionLanguage, tracksReady, live, liveStream, failed, captionLines, externalTrack, externalLines, offset, bitrate, audio, subtitles, tracks, exit, recording, airing, history, ticket, languages, locale]);

  return <div className="full-player-session" ref={stage}>
    <video ref={video} data-glass-skip="" crossOrigin="anonymous" playsInline preload="auto" aria-label={title} onSeeked={({ currentTarget }) => {
      if (currentTarget.readyState >= 2 && (liveStream || !usesMediaBuffer.current || currentTarget.currentTime >= offset - .2)) {
        interruptedAt.current = undefined;
        pendingLivePosition.current = undefined;
        clearFrame();
      }
    }} onPause={({ currentTarget }) => {
      if (!currentTarget.ended && countdownStarted.current) stopCountdown();
    }} onTimeUpdate={({ currentTarget }) => {
      if (!live && !currentTarget.seeking && currentTarget.readyState >= 2 && !currentTarget.paused) {
        viewed.current = true;
        checkpoint.current = (usesMediaBuffer.current ? 0 : offset) + currentTarget.currentTime;
        const active = markers.find(({ kind, start, end }) => kind !== 'Chapter' && kind !== 'PostCredits' && start >= 0 && end <= (knownDuration.current || 86400) + 1 &&
          start <= checkpoint.current && checkpoint.current < end && end - start >= 2);
        if (active?.kind === 'Outro' && next) beginCountdown();
        const skippable = active?.kind === 'Intro' || active?.kind === 'Recap' ? active : undefined;
        if (segment !== skippable) setSegment(skippable);
      }
    }} onEnded={event => {
      if (event.currentTarget.currentTime < .2) { setFailed(true); return; }
      if (!live) {
        const position = (usesMediaBuffer.current ? 0 : offset) + event.currentTarget.currentTime;
        const duration = knownDuration.current;
        const tolerance = Math.max(8, Math.min(15, duration * .01));
        if (duration - position > tolerance) markInterruption(position);
        else if (duration > 0) {
          completed.current = true;
          if (next) beginCountdown();
        }
        return;
      }
      if (live && airing) {
        const next = history.filter(row => row.start >= airing.end && row.start - airing.end <= 10)
          .sort((a, b) => a.start - b.start || Number(b.channelId === airing.channelId) - Number(a.channelId === airing.channelId))[0];
        if (next) { pendingLivePosition.current = next.start; setAiring(next); setOffset(0); }
        else markInterruption(delayedPosition(event.currentTarget));
      } else if (!followingLive.current && !joiningLive.current) {
        recoverDelayed(delayedPosition(event.currentTarget));
      }
    }} />
    <canvas ref={still} className="full-player-still" data-glass-skip="" hidden aria-hidden="true" />
    <ConnectedPlayer player={player} overlay={countdown !== undefined ? <GlassCard className="lab-next-episode" aria-label={ui('Next episode')}>
      <span role="status" aria-live="off" aria-label={ui('Next episode')}>{uiMessage('Next episode in {seconds}', { seconds })}</span>
      <GlassButton size="sm" pull={false} data-stop="lab-cancel-next" aria-label={ui('Cancel autoplay')} onClick={() => {
        countdownDismissed.current = true;
        stopCountdown();
        stage.current?.querySelector<HTMLElement>('[data-stop=lab-play]')?.focus({ preventScroll: true });
      }}><NavigationIcon name="close" /></GlassButton>
    </GlassCard> : segment ? <GlassButton className="lab-skip-segment" data-stop="lab-skip-segment" onClick={() => {
      void player.seek?.(segment.end); setSegment(undefined);
    }}>{ui(segment.kind === 'Intro' ? 'Skip intro' : 'Skip recap')}</GlassButton> : undefined} />
  </div>;
}
