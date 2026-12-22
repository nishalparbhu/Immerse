import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogTitle } from '../../ui/liquid-glass';
import { createPlaybackHandoff } from '../../playback-handoff.mjs';
import { Action, Filters, Signal, Surface, Tabs } from '../shared-homepages/components';
import { art, catalogue, labels, matches } from '../shared-homepages/catalogue';
import type { Filter, Media, Mode, Programme } from '../shared-homepages/catalogue';
import { focusKey, focusOn, remoteKey, spatial } from '../shared-homepages/spatial';

type Start = 'live' | 'restart' | 'replay' | 'movie' | 'episode';
type Detail = { kind: 'detail'; item: Programme };
export type PlaybackCaption = { title: string; position: string; fromBeginning?: boolean };
type Playback = { kind: 'play'; item: Programme; from: string; start: Start; detail?: Detail; caption?: PlaybackCaption };
type Overlay = Detail | Playback;
type PremierePage = { items: Programme[]; show: (item: Programme) => void; play: (item: Programme, caption?: PlaybackCaption) => void };
type ProgrammePage = { item: Programme; items: Programme[]; back: () => void; watch: (caption?: PlaybackCaption, edition?: Programme) => void; restart: () => void };
type PremiereExtension = {
  header: ReactNode;
  page?: (page: PremierePage) => ReactNode;
  poster?: (item: Programme, open: () => void) => ReactNode;
  metadata: (item: Programme) => ReactNode;
  detailActions?: (item: Programme) => ReactNode;
  back: () => boolean;
  initial: string;
  pageFocus: string;
  sideNavigation: boolean;
  leftRailHome?: string;
  railExitFocus?: () => string | undefined;
  onPlaybackChange?: (playing: boolean) => void;
  inlinePlayback?: boolean;
  catalogue?: Programme[];
  launchPlayback?: (item: Programme, resume: boolean) => void;
  playbackArtwork?: (item: Programme) => ReactNode;
  programme?: { id?: string; extra?: Programme[]; show: (item: Programme) => void; render: (page: ProgrammePage) => ReactNode };
  moveFocus?: (key: string, active: HTMLElement) => boolean;
  remote?: (key: string) => boolean;
};

const baseline = catalogue.filter((item) => item.id !== 'earlier-news');
const defaults: Filter = { language: 'All', category: 'All' };
const destinations: readonly { value: Media; label: string; note: string; icon: string }[] = [
  { value:'live', label:'Live TV', note:'Filter by language and category', icon:'M6 8a8 8 0 0 0 0 8m12-8a8 8 0 0 1 0 8M8.8 9.7a4 4 0 0 0 0 4.6m6.4-4.6a4 4 0 0 1 0 4.6' },
  { value:'replay', label:'Catch-up', note:'Recently aired programmes', icon:'M4 11a8 8 0 1 1 2 6M4 5v6h6m2-3v5l3 2' },
  { value:'movies', label:'Movies', note:'Feature films', icon:'M3 5h18v14H3zM7 5v14m10-14v14M3 11h4m10 0h4M3 15h4m10 0h4' },
  { value:'series', label:'Series', note:'Pick a season', icon:'M3 5h18v12H3zM7 21h10m-5-4v4' }
];
const order = ['replay', 'movies', 'series'] as const;
const starts: Record<Start, string> = {
  live:'Live position · 19:42', restart:'Programme start · 00:00', replay:'Catch-up · 00:00',
  movie:'Movie · 00:00', episode:'Season 1 · Episode 1 · 00:00'
};
const options = [{ value:'home' as Mode, label:'Home' }, ...destinations.map(({ value, label }) => ({ value, label }))];
const outline = { borderColor:'#ffd080', borderAlpha:.25 };
const stressTitle = 'Evening Bulletin from the International Waterfront: a special edition on transport, education and tomorrow’s weather';
const startFor = { live: 'live', replay: 'replay', movies: 'movie', series: 'episode' } as const;

function fixture(stress: boolean) {
  if (!stress) return baseline;
  return baseline.map((item) => item.id === 'bulletin' ? {
    ...item, title: stressTitle, channel:'Janvaani News International Service',
    original:'अंतरराष्ट्रीय समुद्री तट से शाम का विस्तृत समाचार और मौसम का विशेष प्रसारण'
  } : item.id === 'harbour' ? { ...item, artwork:'', title:'Môr' } : item);
}

export function Picture({ item, className = '', fallback }: { item: Programme; className?: string; fallback?: string }) {
  const source = item.imageUrl || (item.artwork && art(item.artwork)) || fallback;
  return <span className={'picture ' + className} aria-hidden="true">
    {source ? <img src={source} width="768" height="512" alt="" decoding="async" onError={(event) => {
      if (fallback && event.currentTarget.getAttribute('src') !== fallback) event.currentTarget.src = fallback;
    }} /> : <span className="missing-art">Artwork unavailable</span>}
  </span>;
}

function Icon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

function Poster({ item, show }: { item: Programme; show: (item: Programme) => void }) {
  return <Surface className="shelf-surface">
    <Action id={'tile-' + item.id} className="poster-action" run={() => show(item)}>
      <span className="poster-layout"><Picture item={item} /><span className="poster-copy">
        <strong>{item.title}</strong><small>{item.kind === 'replay' ? item.detail : (item.kind === 'movies' ? 'Movie · ' : 'Series · ') + item.detail}</small>
      </span></span>
    </Action>
  </Surface>;
}

function Close({ id, children }: { id: string; children: string }) {
  return <GlassDialogClose data-stop={id} data-shared="GlassDialogClose" className="trial-action pane-close">{children}</GlassDialogClose>;
}

function TunerMonitor({ item, channels, play, metadata }: { item: Programme; channels: Programme[]; play: (item: Programme, start: Start) => void; metadata?: PremiereExtension['metadata'] }) {
  return <Surface className="tuner-monitor">
    <Picture className="monitor-art" item={item} />
    <div className="monitor-copy">
      <div className="monitor-meta"><Signal /><span>{item.channel} · {item.detail}</span></div>
      {metadata && <div className="monitor-badges">{metadata(item)}</div>}
      <div className="monitor-text">
        {channels.map((entry) => <div className="monitor-measure" key={entry.id} aria-hidden="true">
          <span className="monitor-title">{entry.title}</span>
          {entry.original && <span className="monitor-original" lang={entry.lang}>{entry.original}</span>}
          <p className="monitor-summary">{entry.summary}</p>
        </div>)}
        <div className="monitor-selected">
          <h2 className="monitor-title">{item.title}</h2>
          {item.original && <p className="monitor-original" lang={item.lang}>{item.original}</p>}
          <p className="monitor-summary">{item.summary}</p>
        </div>
      </div>
      <div className="monitor-actions">
        <Action id="monitor-watch" primary run={() => play(item, 'live')}>Watch live</Action>
        <Action id="monitor-restart" disabled={!item.eligible} run={() => play(item, 'restart')}>{item.eligible ? 'From start' : 'Restart unavailable'}</Action>
      </div>
    </div>
  </Surface>;
}

export function Premiere({ extension }: { extension?: PremiereExtension }) {
  const stress = new URLSearchParams(location.search).get('data') === 'stress';
  const [mode, setMode] = useState<Mode>('home');
  const [filter, setFilter] = useState<Filter>(defaults);
  const [wanted, setWanted] = useState('coast');
  const [tuner, setTuner] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>();
  const [phase, setPhase] = useState('idle');
  const origin = useRef({ key:'quick-live', scroll:0 });
  const tunerOrigin = useRef('quick-live');
  const reviewOrigin = useRef('feature-details');
  const playbackScroll = useRef(0);
  const playbackAddress = useRef('');
  const pending = useRef('');
  const timer = useRef<number | undefined>(undefined);
  const handoff = useRef(createPlaybackHandoff()).current;
  const items = extension?.catalogue ?? fixture(stress);
  const lead = items[0];
  const channels = items.filter((item) => item.kind === 'live');
  const stations = channels.filter((item) => matches(item, filter));
  const selected = stations.find((item) => item.id === wanted) || stations[0];
  const programme = items.find(({ id }) => id === extension?.programme?.id) ?? extension?.programme?.extra?.find(({ id }) => id === extension.programme?.id);
  const inlinePlayer = extension?.inlinePlayback && overlay?.kind === 'play' ? overlay : undefined;

  function route(next: Mode) {
    if (next === 'live') {
      tunerOrigin.current = focusKey() || 'quick-live';
      setTuner(true);
      return;
    }
    if (next === mode) return;
    if (mode === 'home') origin.current = { key:focusKey() || 'quick-' + next, scroll:scrollY };
    pending.current = next === 'home' ? origin.current.key : 'library-back';
    setMode(next);
  }

  function show(item: Programme) {
    if (extension?.programme) { extension.programme.show(item); return; }
    const from = focusKey() || 'feature-details';
    reviewOrigin.current = from;
    setOverlay({ kind:'detail', item });
  }

  function play(item: Programme, start: Start, caption?: PlaybackCaption) {
    if ((start === 'restart' || start === 'replay') && !item.eligible) return;
    if (extension?.launchPlayback) { extension.launchPlayback(item, start !== 'restart' && !caption?.fromBeginning); return; }
    const from = focusKey() || 'feature-watch';
    if (!overlay) reviewOrigin.current = from;
    if (extension?.inlinePlayback) {
      playbackScroll.current = scrollY;
      playbackAddress.current = location.href;
      if (!history.state?.immersePlayback) history.pushState({ ...history.state, immersePlayback: true }, '');
    }
    const ticket = handoff.begin({ id:item.id, start });
    setPhase(handoff.snapshot().phase);
    pending.current = 'play-back';
    extension?.onPlaybackChange?.(true);
    setOverlay({ kind:'play', item, start, from, caption, detail:overlay?.kind === 'detail' ? overlay : undefined });
    timer.current = window.setTimeout(() => {
      handoff.settle(ticket, 'playing');
      setPhase(handoff.snapshot().phase);
    }, 120);
  }

  function closeOverlay(dismiss = false, fromHistory = false) {
    if (!overlay) return;
    if (inlinePlayer && !fromHistory && history.state?.immersePlayback) {
      history.back();
      return;
    }
    if (overlay.kind === 'play') {
      extension?.onPlaybackChange?.(false);
      window.clearTimeout(timer.current);
      handoff.leave();
      setPhase(handoff.snapshot().phase);
      if (inlinePlayer) pending.current = overlay.from;
      if (overlay.detail && !dismiss) {
        pending.current = overlay.from;
        setOverlay(overlay.detail);
        return;
      }
    }
    setOverlay(undefined);
  }

  function back() {
    if (overlay) { closeOverlay(); return true; }
    if (tuner) { setTuner(false); return true; }
    if ((programme || extension?.page) && extension?.back()) return true;
    if (mode !== 'home') { route('home'); return true; }
    return false;
  }

  useLayoutEffect(() => {
    if (!pending.current) return;
    const key = pending.current;
    pending.current = '';
    if (extension?.inlinePlayback && key === 'play-back') window.scrollTo(0, 0);
    else if (extension?.inlinePlayback && !overlay) window.scrollTo(0, playbackScroll.current);
    else if (key === 'library-back' || !overlay) window.scrollTo(0, mode === 'home' ? origin.current.scroll : 0);
    if (!focusOn(key, false) && extension?.inlinePlayback && !overlay) focusOn(programme ? 'watch' : extension.pageFocus, false);
  }, [mode, overlay]);

  useEffect(() => {
    if (!inlinePlayer) return;
    const onPop = (event: PopStateEvent) => {
      if (location.href === playbackAddress.current) event.stopImmediatePropagation();
      closeOverlay(false, true);
    };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, [inlinePlayer]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const command = remoteKey(event);
      if (command === 'Escape' && event.target instanceof HTMLElement && event.target.closest('[data-slot="popover-content"]')) {
        if (event.key !== 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          event.target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        }
        return;
      }
      const menuTarget = event.target instanceof HTMLElement ? event.target.closest('[role="menu"], [aria-haspopup="menu"]') : null;
      const openMenu = menuTarget?.matches('[role="menu"], [aria-expanded="true"]');
      if (menuTarget && ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', 'Escape'].includes(command) &&
          (!extension?.sideNavigation || openMenu || command === 'Enter') && (command !== 'Escape' || openMenu)) {
        if (command !== event.key) {
          event.preventDefault();
          event.stopPropagation();
          event.target.dispatchEvent(new KeyboardEvent('keydown', { key: command, bubbles: true, cancelable: true }));
        }
        return;
      }
      const toolbar = event.target instanceof HTMLElement ? event.target.closest('[data-immerse-glass-button-group][role="toolbar"]') : null;
      const toolbarArrows = toolbar?.getAttribute('aria-orientation') === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      if (toolbar && [...toolbarArrows, 'Home', 'End', 'Enter'].includes(command)) {
        if (command !== event.key) {
          event.preventDefault();
          event.stopPropagation();
          event.target?.dispatchEvent(new KeyboardEvent('keydown', { key: command, bubbles: true, cancelable: true }));
        }
        return;
      }
      const surface = overlay ? document.querySelector<HTMLElement>(inlinePlayer ? '.playback-page' : '.review-pane') : tuner ? document.querySelector<HTMLElement>('.tuner-pane') : document;
      const active = focusKey();
      const intoPage = extension?.sideNavigation ? (matchMedia('(max-width: 760px)').matches ? 'ArrowUp' : 'ArrowRight') : 'ArrowDown';
      const consume = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (extension?.remote && overlay?.kind === 'play' && command === 'MediaStop') { closeOverlay(); consume(); return; }
      if (inlinePlayer && ['MediaPlayPause', 'MediaPlay', 'MediaPause'].includes(command)) {
        const video = surface?.querySelector('video');
        if (video && (command === 'MediaPlay' || (command === 'MediaPlayPause' && video.paused))) void video.play().catch(() => {});
        else video?.pause();
        consume();
        return;
      }
      if (extension?.remote && tuner && (command === 'ChannelUp' || command === 'ChannelDown') && selected) {
        const offset = command === 'ChannelUp' ? 1 : -1;
        const next = stations[(stations.indexOf(selected) + offset + stations.length) % stations.length];
        setWanted(next.id);
        focusOn('programme-' + next.id, true, surface || document);
        consume();
        return;
      }
      if (extension?.remote && !overlay && !tuner && extension.remote(command)) { consume(); return; }
      if (event.target instanceof Element && event.target.closest('[data-local-navigation]') &&
          ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(command)) return;
      if (extension && event.target instanceof HTMLInputElement) {
        if (event.key === 'Backspace') return;
        if (event.key !== command && !event.repeat && ['Enter', 'Escape'].includes(command) &&
          event.target.getAttribute('aria-expanded') === 'true') {
          event.target.dispatchEvent(new KeyboardEvent('keydown', { key: command, bubbles: true, cancelable: true }));
          consume();
          return;
        }
        const emptySearchTarget = command === 'ArrowUp' ? extension.initial : command === 'ArrowDown' ? 'tile-local' : '';
        if (emptySearchTarget && event.target.getAttribute('aria-expanded') !== 'true' && focusOn(emptySearchTarget)) {
          document.documentElement.dataset.remote = 'true';
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (command !== 'Escape' || event.target.getAttribute('aria-expanded') === 'true') return;
      }
      if (!overlay && !tuner && extension && (active.startsWith('main-nav:') || active.startsWith('nav-')) &&
        command === intoPage && (focusOn(extension.railExitFocus?.() ?? '') || focusOn(extension.pageFocus))) {
        document.documentElement.dataset.remote = 'true';
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!overlay && tuner && command === 'ArrowRight' && active.startsWith('programme-') && surface && focusOn('monitor-watch', true, surface)) {
        document.documentElement.dataset.remote = 'true';
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!overlay && !tuner && !extension?.page && mode === 'home' && command === 'ArrowDown' && active === 'feature-watch' && focusOn('quick-live')) {
        document.documentElement.dataset.remote = 'true';
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!overlay && !tuner && mode === 'home' && document.activeElement instanceof HTMLElement && extension?.moveFocus &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(command)) {
        document.documentElement.dataset.remote = 'true';
        if (extension.moveFocus(command, document.activeElement)) { consume(); return; }
      }
      const leftRailHome = !overlay && !tuner && intoPage === 'ArrowRight' ? extension?.leftRailHome : undefined;
      spatial(event, back, () => overlay ? (overlay.kind === 'play' ? 'play-back' : 'detail-back') : tuner ? 'language:0' : extension ? extension.initial : mode === 'home' ? 'feature-watch' : 'library-back', surface || document, leftRailHome, extension?.sideNavigation);
    };
    const pointer = () => delete document.documentElement.dataset.remote;
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', pointer);
    return () => {
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', pointer);
    };
  });

  const part = (key: string) => () => [...document.querySelectorAll<HTMLElement>('[data-stop],[role=radio]')].find((node) => focusKey(node) === key);
  const reviewReturn = () => part(reviewOrigin.current)() ?? (extension && part(extension.pageFocus)());
  const list = (kind: Media) => items.filter((item) => item.kind === kind);
  const poster = (item: Programme) => extension?.poster ? extension.poster(item, () => show(item)) : <Poster item={item} show={show} />;

  return <>
    <a className="skip" href="#main">Skip to content</a>
    {!inlinePlayer && (extension?.header ?? <header className="premiere-mast">
      <a className="brand-lockup" href="index.html" aria-label="Immerse home" data-stop="brand"><img src="../brand/logo.svg" width="35" height="35" alt="" /><span>immerse</span></a>
      <nav aria-label="Browse"><Tabs id="navigation" title="Browse type" options={options} value={tuner ? 'live' : mode} pick={route} /></nav>
    </header>)}
    <main id="main" tabIndex={-1}>
      {inlinePlayer && <section className="playback-page" aria-labelledby="playback-title">
        <header><Action id="play-back" run={() => closeOverlay()}>Back</Action><h1 id="playback-title">{inlinePlayer.caption?.title ?? inlinePlayer.item.title}</h1></header>
        {extension?.playbackArtwork?.(inlinePlayer.item) ?? <div className="playback-empty"><Picture item={inlinePlayer.item} /><p>This title has no local playback sample.</p></div>}
        <p className="playback-position">{inlinePlayer.caption?.position ?? starts[inlinePlayer.start]}</p>
      </section>}
      <div hidden={!!inlinePlayer} style={inlinePlayer ? undefined : { display: 'contents' }}>
      {programme && extension?.programme && extension.programme.render({ item: programme, items: [...items, ...(extension.programme.extra ?? [])], back: extension.back,
        watch: (caption, edition = programme) => play(edition, startFor[edition.kind], caption), restart: () => play(programme, 'restart') })}
      <div hidden={!!programme} style={programme ? undefined : { display: 'contents' }}>
        {extension?.page ? extension.page({ items, show, play: (item, caption) => play(item, startFor[item.kind], caption) }) : mode === 'home' ? <div className="premiere-home-content">
        <section className="premiere-hero" aria-labelledby="feature-title">
          <Picture className="hero-art" item={lead} />
          <div className="hero-content">
            <div className="hero-meta"><Signal /><span>{lead.channel} · {lead.language}</span></div>
            {extension ? <div className="feature-title-line"><h1 id="feature-title">{lead.title}</h1>{extension.metadata(lead)}</div> : <h1 id="feature-title">{lead.title}</h1>}
            <p>{lead.summary}</p>
            <div className="feature-actions">
              <Action id="feature-watch" primary run={() => play(lead, 'live')}>Watch live</Action>
              <Action id="feature-details" run={() => show(lead)}>Details</Action>
            </div>
          </div>
        </section>
        <section className="jump-grid" aria-label="Browse by type">{destinations.map((item) =>
          <Action id={'quick-' + item.value} key={item.value} className="jump-action" run={() => route(item.value)}>
            <span className="jump-content"><Icon path={item.icon} /><span><strong>{item.label}</strong><small>{item.note}</small></span><span aria-hidden="true">→</span></span>
          </Action>)}</section>
        {order.map((kind) => <section className="shelf" key={kind} data-section={kind}>
          <div className="shelf-heading"><h2>{labels[kind]}</h2><Action id={'browse-' + kind} run={() => route(kind)}>Browse {labels[kind].toLowerCase()}</Action></div>
          <div className="shelf-grid">{list(kind).map((item) => <div key={item.id} className="programme-slot">{poster(item)}</div>)}</div>
        </section>)}
      </div> : <section className="browse-view" data-section={mode}>
        <div className="shelf-heading"><h1>{labels[mode]}</h1><Action id="library-back" run={() => route('home')}>Back to home</Action></div>
        <div className="shelf-grid">{list(mode).map((item) => <div key={item.id} className="programme-slot">{poster(item)}</div>)}</div>
        </section>}
      </div>
      </div>
    </main>
    <GlassDialog open={tuner} onOpenChange={(open) => { if (!open) setTuner(false); }}>
      <GlassDialogContent className="tuner-pane" data-shared="GlassDialog" initialFocus='[data-segments="language"] [role="radio"][aria-checked="true"]'
        finalFocus={part(tunerOrigin.current)} tint={.94} dim={.54} blur={0} optics={outline}>
        <div className="tuner-scroll" data-tuner-scroll>
          <div className="tuner-heading"><div><p className="eyebrow">Live TV</p><GlassDialogTitle>Find a live channel</GlassDialogTitle></div>
            <Close id="tuner-close">Back to home</Close></div>
          <Filters value={filter} update={(next) => { setFilter(next); setWanted(''); }} />
          <p className="result-count" aria-live="polite">{stations.length} {stations.length === 1 ? 'channel' : 'channels'}</p>
          {selected ? <div className="tuner-body">
            <div className="stations" aria-label="Live channels">{stations.map((item) =>
              <Action id={'programme-' + item.id} key={item.id} className="station-action" active={selected.id === item.id} run={() => setWanted(item.id)}>
                <span className="station-layout"><Picture item={item} /><span className="station-text"><strong>{item.channel}</strong><span>{item.title}</span><small>{item.language} · {item.category}</small></span></span>
              </Action>)}</div>
            <TunerMonitor item={selected} channels={channels} play={play} metadata={extension?.metadata} />
          </div> : <Surface className="empty-result"><h2>No channels match</h2><p>Try another language or category.</p>
            <Action id="reset" run={() => { setFilter(defaults); setWanted('coast'); }}>Reset filters</Action></Surface>}
        </div>
      </GlassDialogContent>
    </GlassDialog>
    {!inlinePlayer && <GlassDialog open={!!overlay} onOpenChange={(open) => { if (!open) closeOverlay(true); }}>
      <GlassDialogContent className="review-pane" data-shared="GlassDialog" finalFocus={reviewReturn}
        initialFocus={part(overlay?.kind === 'play' ? 'play-back' : 'detail-back')}
        tint={.96} dim={.75} blur={0} optics={outline}>
        {overlay && <div className="review-scroll" data-screen={overlay.kind}>
          {(overlay.kind === 'play' && extension?.playbackArtwork?.(overlay.item)) || <Picture className="review-art" item={overlay.item} />}
          <div className="review-copy">
            {overlay.kind === 'play' ? <>
              <Signal live={false}>Simulation</Signal><GlassDialogTitle>{overlay.caption?.title ?? overlay.item.title}</GlassDialogTitle>{extension?.metadata(overlay.item)}
              <GlassDialogDescription className="position">{phase === 'playing' ? overlay.caption?.position ?? starts[overlay.start] : 'Opening programme…'}</GlassDialogDescription>
              {overlay.detail ? <Action id="play-back" run={() => closeOverlay()}>Back to programme</Action> : <Close id="play-back">Back</Close>}
            </> : <>
              <Signal live={overlay.item.kind === 'live'}>{overlay.item.kind === 'live' ? 'Live' : labels[overlay.item.kind]}</Signal>
              {extension ? <div className="detail-title-line"><GlassDialogTitle>{overlay.item.title}</GlassDialogTitle>{extension.metadata(overlay.item)}</div> : <GlassDialogTitle>{overlay.item.title}</GlassDialogTitle>}
              {overlay.item.original && <p className="original" lang={overlay.item.lang}>{overlay.item.original}</p>}
              <GlassDialogDescription>{overlay.item.summary}</GlassDialogDescription><p className="availability">{overlay.item.detail}</p>
              <div className="detail-actions">
                <Close id="detail-back">Back</Close>
                <Action id="watch" primary disabled={overlay.item.kind === 'replay' && !overlay.item.eligible}
                  run={() => play(overlay.item, startFor[overlay.item.kind])}>
                  {{ live:'Watch live', replay:'Watch catch-up', movies:'Watch movie', series:'Watch episode 1' }[overlay.item.kind]}
                </Action>
                {overlay.item.kind === 'live' && <Action id="restart" disabled={!overlay.item.eligible} run={() => play(overlay.item, 'restart')}>
                  {overlay.item.eligible ? 'From start' : 'Restart unavailable'}
                </Action>}
              </div>
              {extension?.detailActions?.(overlay.item)}
            </>}
          </div>
        </div>}
      </GlassDialogContent>
    </GlassDialog>}
  </>;
}
