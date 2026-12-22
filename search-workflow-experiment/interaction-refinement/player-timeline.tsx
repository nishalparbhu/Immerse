import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { ui, uiMessage } from '../../src/prototypes/shared-homepages/ui-language';

export function playbackClock(seconds: number, reference = seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const withHours = hours > 0 || reference >= 3600;
  const digits = String(Math.floor(Math.max(0, reference) / (withHours ? 3600 : 60))).length;
  const parts = withHours ? [hours, Math.floor(whole / 60) % 60, whole % 60] : [Math.floor(whole / 60) % 60, whole % 60];
  return parts.map((value, index) => String(value).padStart(index ? 2 : digits, '0')).join(':');
}

export type TimelineControls = { step: (direction: number, repeat: boolean) => void; commit: () => void; cancel: () => void };

export const PlaybackTimeline = forwardRef<TimelineControls, {
  first: number; last: number; current: number; live: boolean; atLiveEdge: boolean; enabled: boolean; knownDuration: boolean;
  seeking?: boolean; failed?: boolean;
  available?: [number, number][];
  seek: (seconds: number) => void;
}>(function PlaybackTimeline({ first, last, current, live, atLiveEdge, enabled, knownDuration, seeking, failed, seek, available }, ref) {
  const input = useRef<HTMLInputElement>(null);
  const pointer = useRef<number>();
  const held = useRef<{ position: number; repeats: number; direction: number; timer: ReturnType<typeof setTimeout> }>();
  const activeSeek = useRef(seek);
  activeSeek.current = seek;
  const [preview, setPreview] = useState<number>();
  const [hover, setHover] = useState<number>();
  const [recent, setRecent] = useState<number>();
  const [requested, setRequested] = useState<number>();
  const [pointerFocus, setPointerFocus] = useState(false);
  const dismissTip = useRef<ReturnType<typeof setTimeout>>();
  const clamp = (seconds: number) => Math.min(last, Math.max(first, seconds));
  const position = clamp(preview ?? requested ?? (atLiveEdge ? last : current));
  const width = Math.max(1, last - first);
  const fraction = (seconds: number) => (clamp(seconds) - first) / width;
  const behind = (seconds: number) => Math.max(0, last - seconds);
  const time = (seconds: number) => live ? behind(seconds) < .75 ? ui('Live') : `−${playbackClock(Math.ceil(behind(seconds)))}` : playbackClock(seconds);
  const availableAt = (seconds: number) => !available || behind(seconds) < 2 || available.some(([start, end]) => seconds >= start && seconds <= end);

  function clearHeld() {
    const previous = held.current;
    if (previous) clearTimeout(previous.timer);
    held.current = undefined;
    return previous;
  }

  function commit() {
    const session = clearHeld();
    if (!session) return;
    setPreview(undefined);
    requestSeek(session.position);
  }

  function requestSeek(seconds: number) {
    clearTimeout(dismissTip.current);
    setRecent(seconds);
    setRequested(seconds);
    dismissTip.current = setTimeout(() => setRecent(undefined), 1200);
    activeSeek.current(seconds);
  }

  useEffect(() => {
    if (requested !== undefined && (failed || !seeking && Math.abs(current - requested) < 1.5)) setRequested(undefined);
  }, [requested, current, seeking, failed]);

  useEffect(() => {
    if (requested === undefined || seeking) return;
    const timeout = setTimeout(() => setRequested(undefined), 3500);
    return () => clearTimeout(timeout);
  }, [requested, seeking]);

  useImperativeHandle(ref, () => ({
    step(direction, repeat) {
      if (!enabled || pointer.current !== undefined) return;
      const previous = clearHeld();
      const repeats = repeat && previous?.direction === direction ? previous.repeats + 1 : 0;
      const next = clamp((previous?.position ?? position) + direction * Math.min(120, 10 + Math.floor(repeats / 3) * 10));
      if (!previous && Math.abs(next - position) < .25) return;
      setPointerFocus(false);
      input.current?.focus({ preventScroll: true });
      setHover(undefined);
      setPreview(next);
      held.current = { position: next, direction, repeats, timer: setTimeout(commit, 650) };
    },
    commit,
    cancel() { clearHeld(); setPreview(undefined); setHover(undefined); setRecent(undefined); },
  }));

  useEffect(() => () => { clearHeld(); clearTimeout(dismissTip.current); }, []);

  function pointerPoint(event: PointerEvent<HTMLInputElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left - 8) / Math.max(1, rect.width - 16)));
  }

  const point = hover ?? (preview !== undefined ? fraction(preview) : recent !== undefined ? fraction(recent) : undefined);
  const duration = knownDuration ? playbackClock(last) : '–:––';
  return <div className="lab-timeline" data-live={live || undefined}>
    <span className="lab-timeline-start">{live ? !atLiveEdge && behind(current) >= 1 ? time(current) : null : playbackClock(position, last)}</span>
    <div className="lab-timeline-track" data-dragging={pointer.current !== undefined || undefined} data-availability={Boolean(available) || undefined}>
      {available && <span className="lab-availability" aria-hidden="true">{available.filter(([start, end]) => end > first && start < last)
        .map(([start, end], index) => <i key={index} style={{ left: `${fraction(start) * 100}%`, width: `${(fraction(end) - fraction(start)) * 100}%` }} />)}</span>}
      <input ref={input} type="range" data-stop="lab-seek" aria-label={ui('Playback position')}
        aria-valuetext={live ? behind(position) < .75 ? ui('Live') : uiMessage('{time} behind live', { time: playbackClock(Math.ceil(behind(position))) }) :
          knownDuration ? uiMessage('{position} of {duration}', { position: playbackClock(position), duration: playbackClock(last) }) : ui('Duration unavailable')}
        min={first} max={Math.max(first + .01, last)} step="any" disabled={!enabled && requested === undefined} value={position}
        data-pointer-focus={pointerFocus || undefined}
        style={{ '--elapsed': `${enabled || requested !== undefined ? 100 * fraction(position) : 0}%` } as CSSProperties}
        onPointerDown={(event) => {
          if (!enabled || event.button !== 0) return;
          event.preventDefault();
          clearHeld();
          setRecent(undefined);
          setPointerFocus(true);
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = event.pointerId;
          const next = pointerPoint(event);
          setHover(next);
          setPreview(first + width * next);
        }}
        onPointerMove={(event) => {
          if (!enabled) return;
          const next = pointerPoint(event);
          if (pointer.current === event.pointerId) { setHover(next); setPreview(first + width * next); }
          else if (event.pointerType === 'mouse') setHover(next);
        }}
        onPointerUp={(event) => {
          if (pointer.current !== event.pointerId) return;
          pointer.current = undefined;
          setPreview(undefined);
          const next = pointerPoint(event);
          setHover(event.pointerType === 'mouse' ? next : undefined);
          requestSeek(first + width * next);
        }}
        onLostPointerCapture={() => { pointer.current = undefined; setPreview(undefined); }}
        onPointerLeave={() => setHover(undefined)}
        onBlur={() => { clearHeld(); setPreview(undefined); setRecent(undefined); setPointerFocus(false); }}
        onChange={(event) => { if (pointer.current === undefined && enabled) requestSeek(event.currentTarget.valueAsNumber); }} />
      <span className="lab-timeline-thumb" aria-hidden="true" style={{ '--seek-point': `${fraction(position) * 100}%` } as CSSProperties} />
      {point !== undefined && enabled && <output className="lab-timeline-time" aria-hidden="true"
        style={{ '--preview-point': `${point * 100}%` } as CSSProperties}>{availableAt(first + width * point) ? time(first + width * point) : ui('Unavailable')}</output>}
    </div>
    <span className="lab-timeline-end">{live ? <strong>{ui('Live')}</strong> : duration}</span>
  </div>;
});
