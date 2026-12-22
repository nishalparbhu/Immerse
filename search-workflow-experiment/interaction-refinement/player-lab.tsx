import { ui, uiMessage } from '../../src/prototypes/shared-homepages/ui-language';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { GlassButton, GlassCard, GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger, GlassPopover, GlassPopoverClose, GlassPopoverContent, GlassPopoverTitle, GlassPopoverTrigger, GlassStyles, dismissGlassDropdown, toast } from '../../src/ui/liquid-glass';
import { NeutralGlass, Signal, Tabs } from '../../src/prototypes/shared-homepages/components';
import { remoteKey, spatial } from '../../src/prototypes/shared-homepages/spatial';
import { Skeleton } from './loading-skeleton';
import { NavigationIcon } from './navigation-icons';
import { PlaybackTimeline, playbackClock as clock } from './player-timeline';
import type { TimelineControls } from './player-timeline';
import type { GeetaRecord, GeetaRecording } from './geeta-catalogue';
import { useRecording } from './recording';
import { captionOptions, captionPreference, titleCaptionPreference } from './player-captions';
import type { PlayerTrack, SubtitleMatch } from './player-captions';

const layouts = [
  { value: 'dock', label: 'Floating dock' }, { value: 'theatre', label: 'Theatre' }, { value: 'split', label: 'Split controls' },
] as const;
const samples = [
  { value: 'live', label: 'Live TV', title: 'Where the Tide Turns', channel: 'Coastline One', clip: 'live-player', art: 'tide' },
  { value: 'replay', label: 'Catch-up', title: 'Midnight Session', channel: 'Room Tone', clip: 'catchup-player', art: 'jazz' },
  { value: 'movie', label: 'Movie', title: 'The Last Local', channel: 'Film', clip: 'trailer-player', art: 'train' },
] as const;
type Layout = (typeof layouts)[number]['value'];
type Sample = (typeof samples)[number];
type Choice = { id?: string; label: string; pick?: () => void; checked?: boolean; icon?: ReactNode };
const mobilePlayer = '(max-width: 760px) and (orientation: portrait), (max-width: 760px) and (max-height: 550px), (max-width: 950px) and (max-height: 550px) and (pointer: coarse)';
const settingsPanelGap = 12;
export type PlayerSnapshot = { ready: boolean; failed: boolean; interrupted?: boolean; paused: boolean; position: number; duration: number; canSeek: boolean;
  muted: boolean; volume: number; speed: number; full: boolean; title: string; audio: PlayerTrack[]; subtitles: PlayerTrack[];
  liveWindow?: { first: number; edge: number; behind: number; following?: boolean; available?: [number, number][] }; diagnostics?: [string, string][];
  height?: number; bitrate?: number; autoQuality?: boolean; audioIndex?: number; subtitleIndex: number; captionLines?: string;
  externalSubtitle?: boolean; savedSubtitle?: boolean; subtitlesRestored?: boolean; inheritedSubtitles?: boolean; captionInventoryReady?: boolean };
export type PlayerBinding = {
  chapters?: import('./full-media').MediaSegment[];
  id: string; kind: string; title?: string; episode?: string; profile?: string; captionKey?: string; snapshot: (includeDiagnostics?: boolean) => PlayerSnapshot;
  toggle: () => void; seek: (seconds: number) => void; liveEdge: () => void; audio: (index: number) => void;
  subtitles: (index: number) => void; speed: (rate: number) => void; volume: (value: number) => void; mute: () => void;
  quality?: (bitrate: number) => void;
  recording?: PlayerRecording;
  subtitleSearch?: { language?: string; find: (signal: AbortSignal) => Promise<SubtitleMatch>; download: (token: string, signal: AbortSignal) => Promise<void>;
    select?: () => void; off: () => void };
  retry?: () => void;
  fullscreen: () => void; exit: () => Promise<void>;
};

export type PlayerRecording = { programme?: string; channel?: string; request: GeetaRecord; saved?: (status: GeetaRecording) => void };

function Menu({ name, stop, choices, icon, disabled, onOpenChange, className = '' }: { name: string; stop: string; choices: Choice[]; icon?: ReactNode; disabled?: boolean; onOpenChange?: (open: boolean) => void; className?: string }) {
  return <GlassDropdownMenu presentation="attached" from="bottom" onOpenChange={onOpenChange}>
    <GlassDropdownMenuTrigger frosted={false} className={`lab-button lab-dock-icon ${className}`} data-glass-host={undefined} data-stop={stop} title={ui(name)}
      aria-label={ui(name)} disabled={disabled}>{icon ?? ui(name)}
    </GlassDropdownMenuTrigger>
    <GlassDropdownMenuContent className="detail-dropdown-content lab-menu" side="top" sideOffset={settingsPanelGap} aria-label={ui(name)}>
      {choices.map(({ id, label, pick, checked, icon }) => <GlassDropdownMenuItem key={id ?? label} aria-current={checked || undefined} disabled={!pick} onSelect={pick}>
        {ui(label)}{checked ? <span aria-hidden="true">✓</span> : icon}
      </GlassDropdownMenuItem>)}
    </GlassDropdownMenuContent>
  </GlassDropdownMenu>;
}

export function ConnectedPlayer({ player, overlay }: { player: PlayerBinding; overlay?: ReactNode }) {
  const binding = useRef(player);
  binding.current = player;
  const main = useRef<HTMLElement>(null);
  const [status, setStatus] = useState(() => player.snapshot());
  const [visible, setVisible] = useState(true);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<PlayerSnapshot['diagnostics']>();
  const [timedOut, setTimedOut] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const hide = useRef<ReturnType<typeof setTimeout>>();
  const revealedAt = useRef(0);
  const timeline = useRef<TimelineControls>(null);
  const appliedCaption = useRef('');
  const lastBounds = useRef<{ id: string; duration: number; window?: PlayerSnapshot['liveWindow'] }>({ id: '', duration: 0 });
  const [qualityChoice, setQualityChoice] = useState(0);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [subtitleMatch, setSubtitleMatch] = useState<SubtitleMatch | 'searching'>();
  const [downloading, setDownloading] = useState(false);
  const subtitleRequest = useRef<AbortController>();
  const live = player.kind === 'live';
  const vod = player.kind === 'movies' || player.kind === 'episodes' || player.kind === 'series';
  if (lastBounds.current.id !== player.id) lastBounds.current = { id: player.id, duration: 0 };
  if (status.duration > 0) lastBounds.current.duration = status.duration;
  if (status.liveWindow) lastBounds.current.window = status.liveWindow;
  const liveBounds = status.liveWindow ?? lastBounds.current.window;
  const first = liveBounds?.first ?? 0;
  const max = live ? liveBounds?.edge ?? 1 : Math.max(1, lastBounds.current.duration);
  const behind = live && status.liveWindow ? status.liveWindow.behind : 0;
  const position = status.position;
  const canSeek = status.canSeek && (live ? max - first >= 1 : lastBounds.current.duration > 0);
  const reveal = () => {
    revealedAt.current = performance.now();
    if (hide.current !== undefined) return;
    setVisible(true);
    const check = () => {
      const left = 4400 - (performance.now() - revealedAt.current);
      if (left > 0) { hide.current = setTimeout(check, left); return; }
      hide.current = undefined;
      setVisible(false);
    };
    hide.current = setTimeout(check, 4400);
  };
  useEffect(() => {
    const request = new AbortController();
    subtitleRequest.current = request;
    setSubtitleMatch(undefined);
    setDownloading(false);
    return () => request.abort();
  }, [player.id]);
  useEffect(() => {
    reveal();
    const timer = setInterval(() => setStatus(binding.current.snapshot()), 250);
    main.current?.querySelector<HTMLElement>('[data-stop="lab-play"]')?.focus({ preventScroll: true });
    return () => { clearTimeout(hide.current); hide.current = undefined; clearInterval(timer); };
  }, [player.id]);
  useEffect(() => {
    if (!diagnosticsOpen) return;
    const refresh = () => setDiagnostics(binding.current.snapshot(true).diagnostics);
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [diagnosticsOpen, player.id]);
  useEffect(() => {
    setTimedOut(false);
    if (status.ready) { reveal(); return; }
    const timeout = setTimeout(() => setTimedOut(true), 45000);
    return () => clearTimeout(timeout);
  }, [status.ready, retryAttempt]);
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session) return;
    const seekBy = (delta: number) => {
      const active = binding.current;
      const info = active.snapshot();
      if (!info.canSeek) return;
      const target = Math.max(info.liveWindow?.first ?? 0, Math.min(info.liveWindow?.edge ?? info.duration, info.position + delta));
      if (Math.abs(target - info.position) >= .25) run(() => active.seek(target));
    };
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => { if (binding.current.snapshot().paused) run(binding.current.toggle); }],
      ['pause', () => { if (!binding.current.snapshot().paused) run(binding.current.toggle); }],
      ['seekbackward', ({ seekOffset }) => seekBy(-(seekOffset ?? 10))],
      ['seekforward', ({ seekOffset }) => seekBy(seekOffset ?? 10)],
    ];
    for (const [action, handler] of handlers) try { session.setActionHandler(action, handler); } catch {}
    return () => { for (const [action] of handlers) try { session.setActionHandler(action, null); } catch {} };
  }, [player.id]);

  function run(action: () => void | Promise<void>) {
    void Promise.resolve().then(action).catch(() => toast(ui('This playback action is unavailable')));
  }
  const captions = useMemo(() => captionOptions(status.subtitles, status.subtitleIndex), [status.subtitles, status.subtitleIndex]);
  useEffect(() => {
    const session = `${player.id}:${player.profile ?? ''}`;
    if (!captions.length || appliedCaption.current === session || status.subtitlesRestored === false || status.inheritedSubtitles) return;
    appliedCaption.current = session;
    if (status.externalSubtitle) return;
    const preference = (player.captionKey && titleCaptionPreference(player.captionKey)) || captionPreference(player.profile);
    const match = captions.find(({ key }) => key === preference) ??
      captions.find(({ key }) => key === `${preference.split(':')[0]}:full`);
    const preferredIndex = match?.track.Index ?? -1;
    if (status.subtitleIndex !== preferredIndex) run(() => binding.current.subtitles(preferredIndex));
  }, [captions, player.id, player.profile, player.captionKey, status.subtitleIndex, status.externalSubtitle, status.subtitlesRestored, status.inheritedSubtitles]);
  function seek(seconds: number) {
    if (canSeek) run(() => binding.current.seek(Math.min(max, Math.max(first, seconds))));
  }
  function button(id: string, label: string, content: ReactNode, action: () => void | Promise<void>, primary = false) {
    return <GlassButton data-stop={id} data-watch-action={primary || undefined} material={primary ? 'tinted' : 'clear'} className={`lab-button${primary ? ' lab-primary' : ''}`}
      aria-label={ui(label)} title={ui(label)} onClick={() => run(action)}>{content}</GlassButton>;
  }
  const tracks = (items: PlayerTrack[], index: number | undefined, apply: (next: number) => void): Choice[] => {
    const labels = items.map((track, position) => track.DisplayTitle || track.Language || uiMessage('Track {number}', { number: position + 1 }));
    return items.map((track, position) => ({
      label: labels.filter(label => label === labels[position]).length > 1 ? `${labels[position]} · ${uiMessage('Track {number}', { number: position + 1 })}` : labels[position],
      checked: index === track.Index, pick: () => run(() => apply(track.Index)),
    }));
  };
  const audioChoices = status.audio.length > 1 ? tracks(status.audio, status.audioIndex, player.audio) : [];
  const changeCaption = (key: string, index: number) => {
    appliedCaption.current = `${player.id}:${player.profile ?? ''}`;
    captionPreference(player.profile, key);
    if (player.captionKey) titleCaptionPreference(player.captionKey, key);
    run(() => index < 0 && status.externalSubtitle ? player.subtitleSearch?.off() : player.subtitles(index));
  };
  const locale = document.documentElement.lang || 'en';
  const languageCode = player.subtitleSearch?.language ?? locale.split('-')[0];
  const hasBuiltInSubtitles = captions.some(({ key }) => key === `${languageCode}:full` || key === `${languageCode}:cc`);
  const canFindSubtitle = Boolean(player.subtitleSearch && !hasBuiltInSubtitles && status.captionInventoryReady !== false);
  useEffect(() => {
    const provider = binding.current.subtitleSearch;
    const signal = subtitleRequest.current?.signal;
    if (!captionsOpen || !canFindSubtitle || !provider || !signal || status.savedSubtitle || status.subtitlesRestored === false ||
        subtitleMatch === 'searching' || subtitleMatch?.status === 'found' || subtitleMatch?.status === 'no-match') return;
    setSubtitleMatch('searching');
    void provider.find(signal).catch((): SubtitleMatch => ({ status: 'unavailable' })).then(match => {
      if (signal.aborted) return;
      setSubtitleMatch(match);
      reveal();
    });
  }, [captionsOpen, player.id, status.subtitlesRestored, canFindSubtitle]);
  const language = useMemo(() => new Intl.DisplayNames(locale, { type: 'language' }).of(languageCode) ?? locale, [locale, languageCode]);
  const rememberExternal = () => {
    appliedCaption.current = `${player.id}:${player.profile ?? ''}`;
    if (player.captionKey) titleCaptionPreference(player.captionKey, `external:${languageCode}`);
  };
  const downloaded: Choice[] = !vod ? [] : status.externalSubtitle || status.savedSubtitle && !hasBuiltInSubtitles ? [{
    id: 'external-caption', label: language, checked: status.externalSubtitle,
    pick: () => { rememberExternal(); run(() => player.subtitleSearch?.select?.()); },
  }] : canFindSubtitle && subtitleMatch && subtitleMatch !== 'searching' && subtitleMatch.status === 'found' ? [{
    id: 'external-caption', label: language, checked: status.externalSubtitle, icon: <NavigationIcon name="download" />,
    pick: downloading ? undefined : () => {
      const signal = subtitleRequest.current?.signal;
      const provider = binding.current.subtitleSearch;
      if (!provider || !signal) return;
      appliedCaption.current = `${player.id}:${player.profile ?? ''}`;
      setDownloading(true);
      void provider.download(subtitleMatch.token, signal).then(() => { if (!signal.aborted) rememberExternal(); }).catch(() => {
        if (!signal.aborted) toast(ui('Subtitle download failed'));
      }).finally(() => { if (!signal.aborted) { setDownloading(false); reveal(); } });
    },
  }] : canFindSubtitle && (subtitleMatch === 'searching' || !subtitleMatch) ? [{ label: 'Searching for subtitles…' }] : [];
  const captionChoices = captions.length || vod ? [
    { label: 'Off', checked: status.subtitleIndex < 0 && !status.externalSubtitle, pick: () => changeCaption('off', -1) },
    ...captions.map(({ key, label, track }) => ({ label, checked: status.subtitleIndex === track.Index, pick: () => changeCaption(key, track.Index) })),
    ...downloaded,
  ] : [];
  const pickedQuality = status.autoQuality === true ? 0 : status.autoQuality === false ? status.bitrate ?? qualityChoice : qualityChoice;
  const setQuality = (rate: number) => run(async () => { await player.quality?.(rate); setQualityChoice(rate); });
  const portraitTracks = [...audioChoices.map(choice => ({ ...choice, label: `${ui('Audio')} · ${ui(choice.label)}` })),
    ...captionChoices.map(choice => ({ ...choice, label: choice.id === 'external-caption' ? choice.label : `${ui('Subtitles')} · ${ui(choice.label)}` }))];
  const failed = status.failed || (!status.ready && timedOut);
  const controlsVisible = visible || status.paused || !status.ready || failed;
  useEffect(() => {
    if (!controlsVisible) {
      dismissGlassDropdown();
      setDiagnosticsOpen(false);
    }
  }, [controlsVisible]);

  return <NeutralGlass.Provider value={true}><main ref={main} tabIndex={-1} className="player-lab immerse-connected-player" onPointerMove={reveal}
    onKeyUpCapture={(event) => {
      if (['ArrowLeft', 'ArrowRight'].includes(remoteKey(event.nativeEvent))) timeline.current?.commit();
    }}
    onKeyDownCapture={(event) => {
      reveal();
      const key = remoteKey(event.nativeEvent);
      const target = event.target as HTMLElement;
      if (target.closest('[role="menu"], [role="dialog"], [aria-expanded="true"]')) return;
      if (key === ' ' || key === 'Spacebar' || event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) run(player.toggle);
        return;
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        if (target.matches('input[type="range"]:not([data-stop="lab-seek"])')) return;
        event.preventDefault();
        timeline.current?.step(key === 'ArrowLeft' ? -1 : 1, event.repeat);
        return;
      }
      if (key === 'Escape') timeline.current?.cancel();
      const mediaActions: Record<string, () => void> = {
        MediaPlayPause: player.toggle, MediaStop: () => run(player.exit),
        MediaPlay: () => { if (status.paused) player.toggle(); },
        MediaPause: () => { if (!status.paused) player.toggle(); },
        MediaFastForward: () => { if (position < max - .25) seek(position + 10); },
        MediaRewind: () => { if (position > first + .25) seek(position - 10); },
        MediaTrackNext: () => { if (position < max - .25) seek(position + 10); },
        MediaTrackPrevious: () => { if (position > first + .25) seek(position - 10); },
      };
      if (mediaActions[key]) { event.preventDefault(); run(mediaActions[key]); return; }
      spatial(event.nativeEvent, () => { run(player.exit); return true; }, () => 'lab-play', event.currentTarget);
    }}>
    <section className="lab-stage" data-layout="geeta" data-visible={controlsVisible} aria-label={ui('Immerse player')}>
      <div className="connected-player-surface" onPointerDown={() => main.current?.focus({ preventScroll: true })}
        onClick={reveal}
        onDoubleClick={() => { if (!matchMedia(mobilePlayer).matches) run(player.fullscreen); }} />
      {!status.ready && !failed && <div className="lab-buffer" role="status" aria-label={ui("Loading video")}><GlassStyles />
        <span className="lab-spinner" data-glass-spin=""><NavigationIcon name="loading" /></span>
      </div>}
      {failed && <div className="lab-buffer lab-retry"><span role="status">{ui(status.interrupted ? 'Playback was interrupted' : 'Playback couldn’t start')}</span>
        {player.retry && <GlassButton className="lab-button lab-primary" data-stop="lab-retry" onClick={() => {
          setRetryAttempt(attempt => attempt + 1);
          player.retry?.();
        }}>{ui("Retry")}</GlassButton>}
      </div>}
      {status.captionLines && <div className="lab-captions" aria-hidden="true"><span>{status.captionLines}</span></div>}
      {overlay}
      <header className="lab-stage-header">
        {button('lab-exit', 'Back', <NavigationIcon name="back" />, player.exit)}
        <div><h2>{status.title || player.title}</h2>{player.episode && <span className="lab-episode">{player.episode}</span>}</div>
        {live && <Signal className="lab-connected-badge" />}
      </header>
      <footer className="lab-controls">
        <PlaybackTimeline ref={timeline} first={first} last={max} current={position} live={live}
          atLiveEdge={live && (status.liveWindow?.following ?? behind === 0) && !status.paused}
          available={liveBounds?.available} enabled={canSeek} knownDuration={lastBounds.current.duration > 0}
          seeking={!status.ready} failed={failed} seek={seek} />
        <div className="lab-transport">
          {button('lab-play', status.paused ? 'Play' : 'Pause', <NavigationIcon name={status.paused ? 'play' : 'pause'} />, player.toggle, true)}
          {live && behind >= 2 && button('lab-live-edge', 'Go live', ui('Go live') === 'Go live' ? 'Go Live' : ui('Go live'), player.liveEdge)}
          {live && player.recording && <PlayerDvr capability={player.recording} controlsVisible={controlsVisible} />}
        </div>
        <GlassCard className="lab-settings lab-settings-card" role="group" aria-label={ui('Playback settings')} blur={8}
          onClickCapture={event => {
            if (!(event.target instanceof Element) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const icon = event.target.closest('.lab-dock-icon:not(:disabled)')?.querySelector('svg');
            if (!icon) return;
            for (const motion of icon.getAnimations()) motion.cancel();
            icon.animate([{ scale: 1 }, { scale: .88, offset: .35 }, { scale: 1 }], {
              duration: 180, easing: 'cubic-bezier(.2,.75,.2,1)',
            });
          }}>
          {!!audioChoices.length && <Menu name="Audio" icon={<NavigationIcon name="audio" />} stop="lab-audio" choices={audioChoices} className="lab-separate-track" />}
          {!!captionChoices.length && <Menu name="Subtitles" icon={<NavigationIcon name="subtitles" />} stop="lab-captions" choices={captionChoices} onOpenChange={setCaptionsOpen} className="lab-separate-track" />}
          {!!portraitTracks.length && <Menu name={audioChoices.length && captionChoices.length ? 'Audio and subtitles' : captionChoices.length ? 'Subtitles' : 'Audio'}
            icon={<NavigationIcon name={captionChoices.length ? 'subtitles' : 'audio'} />}
            stop="lab-tracks" choices={audioChoices.length && captionChoices.length ? portraitTracks : captionChoices.length ? captionChoices : audioChoices}
            onOpenChange={setCaptionsOpen} className="lab-portrait-tracks" />}
          {!live && !!player.chapters?.length && <Menu name="Chapters" icon={<NavigationIcon name="menu" />} stop="lab-chapters" disabled={!canSeek}
            choices={player.chapters.map(({ start, end, kind, title }) => ({
              label: `${clock(start)} · ${title || ui(kind === 'PostCredits' ? 'After credits' : kind === 'Outro' ? 'Credits' : kind)}`,
              checked: position >= start && position < end, pick: () => seek(start),
            }))} />}
          {!live && <Menu name="Speed" icon={<NavigationIcon name="speed" />} stop="lab-settings" choices={[.75, 1, 1.25, 1.5, 2].map((rate) => ({
            label: `${rate}×`, checked: rate === status.speed, pick: () => run(() => player.speed(rate)),
          }))} />}
          {player.quality && <Menu name="Quality" icon={<NavigationIcon name="quality" />} stop="lab-quality" disabled={!status.ready} choices={[
            { label: 'Auto', checked: !pickedQuality, pick: () => setQuality(0) },
            ...[[360, 1], [480, 2], [720, 3], [1080, 6], [1440, 12], [2160, 20]].filter(([height, rate]) => rate * 1000000 === pickedQuality || status.height && height <= status.height + 16)
              .map(([height, rate]) => ({ label: height === 2160 ? '4K' : `${height}p`, checked: rate * 1000000 === pickedQuality,
                pick: () => setQuality(rate * 1000000) })),
          ]} />}
          <GlassPopover from="bottom" tempo="quick" open={diagnosticsOpen} onOpenChange={setDiagnosticsOpen}>
            <GlassPopoverTrigger data-stop="lab-diagnostics" className="lab-button lab-dock-icon lab-diagnostics-trigger" aria-label={ui("Playback diagnostics")} title={ui("Playback diagnostics")}><NavigationIcon name="info" /></GlassPopoverTrigger>
            <GlassPopoverContent over="edge" side="top" sideOffset={settingsPanelGap} className="lab-popover lab-diagnostics" aria-label={ui("Playback diagnostics")}>
              <GlassPopoverTitle>{ui("Playback diagnostics")}</GlassPopoverTitle>
              {diagnostics?.length ? <dl>{diagnostics.map(([key, value]) => <div key={key}><dt>{ui(key)}</dt><dd>{ui(value)}</dd></div>)}</dl> :
                <p>{ui('Unavailable')}</p>}
            </GlassPopoverContent>
          </GlassPopover>
          <button type="button" className="lab-button lab-dock-icon" data-stop="lab-fullscreen"
            aria-label={ui(status.full ? 'Exit full screen' : 'Full screen')}
            title={ui(status.full ? 'Exit full screen' : 'Full screen')} onClick={() => run(player.fullscreen)}>
            <NavigationIcon name={status.full ? 'minimize' : 'fullscreen'} />
          </button>
        </GlassCard>
      </footer>
    </section>
  </main></NeutralGlass.Provider>;
}

function PlayerDvr({ capability, controlsVisible }: { capability: PlayerRecording; controlsVisible: boolean }) {
  const { status, update, busy } = useRecording(capability.programme, capability.channel, capability.request,
    () => toast(ui('Recording couldn’t be updated')));
  const [discard, setDiscard] = useState<string>();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (status) capability.saved?.(status); }, [status, capability]);
  useEffect(() => { if (!controlsVisible) { setOpen(false); setDiscard(undefined); } }, [controlsVisible]);
  if (status?.state === 'recording' || status?.state === 'scheduled' || status?.state === 'starting' || status?.state === 'finishing') {
    const activeRecording = status.state === 'recording';
    const label = ui(activeRecording ? 'Recording' : status.state === 'starting' ? 'Starting recording' :
      status.state === 'finishing' ? 'Finishing recording' : 'Scheduled');
    const cancelLabel = ui('Cancel recording');
    const dot = <span className="recording-dot" data-active={activeRecording} aria-hidden="true" />;
    if (!status.canStop && !status.canDiscard && !status.canCancel) {
      return <GlassButton className="lab-button lab-recording" aria-label={label} disabled pull={false}>
        {dot}<span className="lab-wide-label">{label}</span>
      </GlassButton>;
    }
    return <GlassPopover from="bottom" tempo="quick" open={open} onOpenChange={(next) => { setOpen(next); if (!next) setDiscard(undefined); }}>
      <GlassPopoverTrigger className="lab-button lab-recording" aria-label={label} data-stop="lab-record">{dot}<span className="lab-wide-label">{label}</span></GlassPopoverTrigger>
      <GlassPopoverContent over="edge" side="top" sideOffset={settingsPanelGap} className="lab-popover lab-diagnostics" aria-label={ui('Recording actions')}>
        {discard ? <>
          <GlassPopoverTitle>{ui('Cancel this recording?')}</GlassPopoverTitle>
          <GlassButton className="lab-button" onClick={() => setDiscard(undefined)}>{ui("Keep recording")}</GlassButton>
          <GlassPopoverClose className="lab-button" onClick={() => void update(activeRecording && status.canDiscard ? 'discard' : 'cancel', discard)}>{cancelLabel}</GlassPopoverClose>
        </> : <>
          {status.canStop && <GlassPopoverClose className="lab-button" disabled={busy} onClick={() => void update('stop', status.programme)}>{ui("End recording")}</GlassPopoverClose>}
          {(status.canDiscard || status.canCancel) && <GlassButton className="lab-button" disabled={busy} onClick={() => setDiscard(status.programme)}>
            {cancelLabel}</GlassButton>}
        </>}
      </GlassPopoverContent>
    </GlassPopover>;
  }
  return status?.state === 'idle' && <GlassButton className="lab-button lab-recording" data-stop="lab-record" aria-label={ui("Record")}
    title={ui("Record")} pull={false} disabled={busy} onClick={() => void update('record', status.programme)}><span className="recording-dot" aria-hidden="true" /></GlassButton>;
}

function PlayerSample({ layout, sample }: { layout: Layout; sample: Sample }) {
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLElement>(null);
  const tracks = useRef<TextTrack[]>([]);
  const switching = useRef<{ time: number; playing: boolean }>();
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(.65);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState('324p');
  const [captions, setCaptions] = useState(-1);
  const [captionSize, setCaptionSize] = useState('Normal');
  const [full, setFull] = useState(false);
  const [recording, setRecording] = useState(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const live = sample.value === 'live';
  const atLiveEdge = live && duration - position < 1.2;

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.volume = .65;
    tracks.current = ['English', 'Español'].map((name, index) => {
      const track = el.addTextTrack('captions', name, index ? 'es' : 'en');
      if (typeof VTTCue !== 'undefined') {
        track.addCue(new VTTCue(0, 8, index ? '[Comienza la vista previa]' : '[Preview begins]'));
        track.addCue(new VTTCue(8, 70, index ? '[Continúa la vista previa]' : '[Preview continues]'));
      }
      return track;
    });
    const syncFullscreen = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  function seek(time: number) {
    const el = video.current;
    if (el && Number.isFinite(el.duration)) {
      el.currentTime = Math.min(el.duration, Math.max(0, time));
      setPosition(el.currentTime);
    }
  }
  function toggle() {
    const el = video.current;
    if (!el) return;
    if (!el.paused) el.pause();
    else {
      if (el.ended) seek(0);
      void el.play().catch(() => toast('Sample video couldn’t start'));
    }
  }
  function setCaption(index: number) {
    setCaptions(index);
    tracks.current.forEach((track, offset) => { track.mode = index === offset ? 'showing' : 'disabled'; });
  }
  function fullscreen() {
    const request = full ? document.exitFullscreen?.() : stage.current?.requestFullscreen?.();
    void request?.catch(() => toast('Full screen is unavailable'));
  }
  function adjustVolume(next: number) {
    if (!video.current) return;
    video.current.volume = next;
    video.current.muted = next === 0;
  }
  function button(id: string, label: string, content: ReactNode, pick: () => void, primary = false) {
    return <GlassButton data-stop={id} data-watch-action={primary || undefined} className={`lab-button${primary ? ' lab-primary' : ''}`} aria-label={label} title={label} onClick={pick}>{content}</GlassButton>;
  }

  const playControl = button('lab-play', paused ? 'Play' : 'Pause', paused ? '▶' : 'Ⅱ', toggle, true);
  const transport = <div className="lab-transport">
    {button('lab-rewind', 'Back 10 seconds', '−10', () => seek(position - 10))}
    {playControl}
    {button('lab-forward', 'Forward 10 seconds', '+10', () => seek(position + 10))}
    {live && button('lab-live-edge', 'Go live', 'Go live', () => { seek(Math.max(0, duration - .6)); if (paused) toggle(); })}
  </div>;
  const timeline = <div className="lab-timeline">
    <span>{clock(position)}</span>
    <input type="range" data-stop="lab-seek" aria-label={ui("Playback position")} aria-valuetext={`${clock(position)} of ${clock(duration)}`}
      min={0} max={duration || 1} step=".1" value={position} style={{ '--elapsed': `${duration ? position / duration * 100 : 0}%` } as CSSProperties}
      onChange={(event) => seek(event.target.valueAsNumber)} />
    <span>{clock(duration)}</span>
  </div>;
  const settings = <div className="lab-settings">
    {button('lab-mute', muted || !volume ? 'Unmute' : 'Mute', muted || !volume ? 'Sound off' : 'Sound', () => {
      if (video.current) video.current.muted = !video.current.muted;
    })}
    <input className="lab-volume" data-stop="lab-volume" type="range" min={0} max={1} step=".05" value={muted ? 0 : volume} aria-label="Volume"
      onChange={(event) => adjustVolume(event.target.valueAsNumber)} />
    <Menu name="Audio" stop="lab-audio" choices={[{ label: 'Original track', checked: true, pick: () => {} }]} />
    <Menu name="Subtitles" stop="lab-captions" choices={['Off', 'English', 'Español'].map((label, index) =>
      ({ label, checked: index - 1 === captions, pick: () => setCaption(index - 1) }))} />
    <Menu name="Settings" stop="lab-settings" choices={[
      ...[.75, 1, 1.25, 1.5, 2].map((rate) => ({ label: `Speed ${rate}×`, checked: rate === speed, pick: () => {
        if (video.current) video.current.playbackRate = rate;
        setSpeed(rate);
      } })),
      ...['Normal', 'Large'].map((size) => ({ label: `${size} captions`, checked: size === captionSize, pick: () => setCaptionSize(size) })),
      ...['324p', '180p'].map((resolution) => ({ label: `Quality ${resolution}`, checked: resolution === quality, pick: () => {
        if (!video.current || quality === resolution) return;
        switching.current = { time: video.current.currentTime, playing: !video.current.paused };
        setLoadState('loading');
        setQuality(resolution);
      } })),
      ...(live ? [{ label: recording ? 'Stop sample recording' : 'Record sample', pick: () => {
        setRecording(!recording);
        toast(recording ? 'Sample recording stopped' : 'Sample recording started');
      } }] : []),
    ]} />
    {button('lab-fullscreen', full ? 'Exit full screen' : 'Full screen', full ? 'Exit full screen' : 'Full screen', fullscreen)}
  </div>;

  return <section ref={stage} className="lab-stage" data-layout={layout} data-captions={captionSize.toLowerCase()} aria-label="Sample video player">
    <video ref={video} src={`media/${sample.clip}${quality === '180p' ? '-180p' : ''}.webm`} poster={`../../brand-first-trial/assets/${sample.art}.jpg`}
      preload="auto" playsInline aria-label={sample.title}
      onDoubleClick={fullscreen} onWaiting={() => setLoadState('loading')}
      onLoadedData={() => setLoadState('ready')} onCanPlay={() => setLoadState('ready')} onError={() => setLoadState('error')}
      onLoadedMetadata={(event) => {
        setLoadState('ready');
        const previous = switching.current;
        if (!previous) return;
        switching.current = undefined;
        seek(previous.time);
        event.currentTarget.playbackRate = speed;
        if (previous.playing) void event.currentTarget.play().catch(() => {});
      }}
      onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
      onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onPlay={() => setPaused(false)} onPause={() => setPaused(true)} onEnded={() => setPaused(true)}
      onVolumeChange={(event) => { setMuted(event.currentTarget.muted); setVolume(event.currentTarget.volume); }} />
    {loadState === 'loading' && <div className="lab-buffer" role="status" aria-label={ui("Loading video")}><Skeleton /></div>}
    {loadState === 'error' && <p className="lab-buffer" role="status">Sample video unavailable</p>}
    <header className="lab-stage-header">
      <a href="?page=home" className="lab-exit" data-stop="lab-exit">‹ Back to Home</a>
      <div><span>{sample.channel}</span><h2>{sample.title}</h2></div>
      {live && <Signal className="lab-badge" live={atLiveEdge && !recording}>{recording ? 'Recording' : atLiveEdge ? 'Live' : 'Live TV'}</Signal>}
    </header>
    <div className="lab-controls">{timeline}{transport}{settings}</div>
  </section>;
}

export function PlayerLab({ initial }: { initial?: string }) {
  const [layout, setLayout] = useState<Layout>(layouts.find(({ value }) => value === initial)?.value ?? 'dock');
  const [sample, setSample] = useState<Sample>(samples[2]);
  return <NeutralGlass.Provider value={true}><main className="player-lab" onKeyDownCapture={(event) => {
    const key = remoteKey(event.nativeEvent);
    const active = document.activeElement;
    if (active?.matches('[role="menu"] *, [aria-expanded="true"], input[type="range"]')) return;
    spatial(event.nativeEvent, () => {
      if (document.fullscreenElement) { void document.exitFullscreen(); return true; }
      return false;
    }, () => 'lab-play', event.currentTarget);
  }}>
    <header className="lab-heading"><h1>Liquid Glass player prototypes</h1>
      <div className="lab-pickers"><Tabs id="player-layout" title="Player layout" options={layouts} value={layout} pick={setLayout} />
        <Tabs id="player-source" title="Sample media" options={samples} value={sample.value} pick={(value) => {
          const next = samples.find((entry) => entry.value === value);
          if (next) setSample(next);
        }} /></div>
    </header>
    <PlayerSample key={sample.value} layout={layout} sample={sample} />
  </main></NeutralGlass.Provider>;
}
