import { applyUiLanguage, contentLanguages, ui, uiMessage } from '../../src/prototypes/shared-homepages/ui-language';
import type { ContentLanguage } from '../../src/prototypes/shared-homepages/ui-language';
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ScrollingText } from './scrolling-text';
import { LineupLab, lineupView } from './lineup-lab';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import { Premiere } from '../../src/prototypes/premiere/app';
import { TitleArt as Picture } from './title-art';
import { Guide, You } from '../../src/prototypes/premiere-navigation/pages';
import type { YouCollection } from '../../src/prototypes/premiere-navigation/pages';
import { canDownload, locationFor, pages, readLibrary, rememberLibrary, titleFlags } from '../../src/prototypes/premiere-navigation/model';
import type { Collection, Settings } from '../../src/prototypes/premiere-navigation/model';
import { Action, EmptyState, NeutralGlass, Surface, Tabs } from '../../src/prototypes/shared-homepages/components';
import { labels } from '../../src/prototypes/shared-homepages/catalogue';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { focusKey, focusOn, remoteKey } from '../../src/prototypes/shared-homepages/spatial';
import { GlassLens } from '../../src/ui/vendor/liquid-glass/glass-lens';
import { GlassButton, GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger, GlassFinishContext, GlassPopover, GlassPopoverContent, GlassPopoverDescription, GlassPopoverTrigger, GlassToaster, initializeGlassRenderer, toast } from '../../src/ui/liquid-glass';
import { InstantSearch, searchDirection } from './instant-search';
import contract from './contract.json';
import { episodeCaption, episodeLabel, homeFixtures, homeRows, homeViews, mediaFacts, playerEpisode, recommendationsFor, rowFor, viewingFor } from './home-catalogue';
import type { HomeView } from './home-catalogue';
import { curatedShelves } from './curated-shelves';
import { NavigationIcon } from './navigation-icons';
import { ChannelLine, detailLayouts, ProgrammeDetails } from './programme-details';
import type { RecordingState } from './programme-details';
import { geetaCatalogue, geetaPilot, geetaProgrammeSearch, geetaRecordings, geetaResume, geetaSchedule, geetaSource, pilotRequested } from './geeta-catalogue';
import { normalizeSearch, searchIntent } from './search-query';
import { cardFlagsFor, editionCards } from './media-editions';
import { BackfillStatus } from './backfill-status';
import { guidePrototype, guideSample } from './guide-prototypes';
import { TVGuideTrial } from './tv-guide-trial';
import { guideTrial, guideTrialItems } from './tv-guide-trial-data';
import { LoadingContent, LoadingTiles, Skeleton } from './loading-skeleton';
import { MediaStrip } from './media-strip';
import { ConnectedPlayer, PlayerLab } from './player-lab';
import { FullCatalogue } from './full-catalogue';
import { fillScheduleGaps, fullCatalogueTitle, fullChannelSchedule, fullDiscovery, fullEpisodes, fullGuide, fullLineup, fullLiveSource, fullSearch, fullSource, identifyNativeStation, indexAiring, indexedNativeStationName, indexEpisode, indexProgramme, sameLegacyStation, searchReplays, trendingTitles, useWorkDescription } from './full-media';
import type { PlayerRecording } from './player-lab';
import type { Source as FullSource } from './full-media';
import { FullPlayer, fullProgress, fullViewing, fullViewingSnapshot } from './full-player';
import type { SubtitleIdentity } from './player-captions';
import { DeferredShelf, watchVisibility } from './deferred-shelf';
import { cachedHomeFeed, fetchHomeFeed, homeProgrammes, retainHomeFeed } from './home-feed';
import type { HomeFeed } from './home-feed';
import { FrostLab, VersionLab } from './version-lab';
import { WatchGlassLab } from './watch-glass-lab';
import { initGlassFinish, readGlassFinish, setGlassFinish } from './glass-finish';
import { guideRegion, guideRegions, saveGuideRegion, type GuideRegion } from './guide-region';
import { resolutionChanged } from './observed-resolution';
import { useRecentSearches } from './recent-searches';
import { QuickPlay, useVersionChoices } from './version-picker';

const settings: Settings = { nav: 'rail', tile: 'wide', layout: 'split' };
const contentLanguageKey = 'immerse-content-language';
const destinations = [...pages, { value: 'settings', label: 'Settings' }] as const;
type Destination = typeof destinations[number]['value'];
const navigationStop = (page: Destination) => 'nav-' + page;
const pageStops = { home: 'feature-details', search: 'search-field', guide: guideTrial ? 'guide-number' : 'language:0', you: 'your-library:0', settings: 'settings-panes:0' };
const settingsPanes = [
  { value: 'settings', label: 'Settings' }, { value: 'visual', label: 'Visual' }, { value: 'status', label: 'Status' }, { value: 'about', label: 'About' },
] as const;
const glassFinishes = [{ value: 'clear', label: 'Clear glass' }, { value: 'frosted', label: 'Frosted glass' }] as const;
const mediaSources: Readonly<Partial<Record<string, string>>> = contract.media.sources;
const previewMotion = () => matchMedia('(min-width: 761px) and (hover: hover) and (prefers-reduced-motion: no-preference)');
const tvViewport = () => matchMedia('(min-width: 1600px) and (min-height: 850px)');
const forcedTv = new URLSearchParams(location.search).get('device') === 'tv';
const requestedLayout = new URLSearchParams(location.search).get('detailLayout');
const detailLayout = detailLayouts.find((layout) => layout === requestedLayout) ?? 'split';
const storageKey = 'immerse-preview-sound-trial';
const tvStorageKey = 'immerse-tv-mode';
const autoplayStorageKey = 'immerse-detail-autoplay';
const episodeAutoplayStorageKey = 'immerse-episode-autoplay';
const recordingStorageKey = 'immerse-recordings-sample';
type TrackedRecording = { item: Programme; state: RecordingState };

function readRecordings(): Record<string, TrackedRecording> {
  if (pilotRequested) return {};
  try {
    const entries = JSON.parse(localStorage.getItem(recordingStorageKey) ?? '{}');
    return Object.fromEntries(Object.entries(entries ?? {}).filter(([, value]) => {
      const entry = value as Partial<TrackedRecording> | null;
      return entry?.item?.id && ['recording', 'scheduled', 'saved'].includes(entry.state ?? '');
    })) as Record<string, TrackedRecording>;
  } catch { return {}; }
}

const recordingKey = (item: Programme) => geetaSource(item)?.programmeId ?? item.id;
function dateAndTime(date: Date) {
  const locale = document.documentElement.lang === 'en' ? 'en-GB' : document.documentElement.lang;
  const fields = new Intl.DateTimeFormat(locale, { day: 'numeric', weekday: 'short', month: 'short' }).formatToParts(date);
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const part = (type: Intl.DateTimeFormatPartTypes) => fields.find((field) => field.type === type)?.value;
  return `${part('day')} ${part('weekday')} ${part('month')} · ${timeFormat.format(date)}`;
}
function storedContentLanguage(): ContentLanguage {
  try {
    const saved = localStorage.getItem(contentLanguageKey);
    if (saved && Object.hasOwn(contentLanguages, saved)) return saved as ContentLanguage;
  } catch {}
  return 'en';
}
const tvOptions = [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] as const;
const loadingRows = {
  explore: ['live', 'replay', 'resume', 'movies', 'series'], live: ['live'], replay: ['replay'], movies: ['movies'], series: ['series'],
} as const;
const backKeys = { GoHome: 'home', Guide: 'guide', Search: 'search' } as const;
const showPlaybackError = () => toast(ui('Playback couldn’t start'), { description: ui('Try playing this title again.') });
type Route = { page: Destination; view?: HomeView; title?: string; edition?: boolean };
type Source = { key: string; scroll: number; strip?: { row: string; left: number } };
type HistoryEntry = { position: number; target: string; source?: Source; child?: boolean; jellyfin?: string };
type Focused = { key: string; item: Programme };

function pageUrl({ page, view, title, edition }: Route) {
  const source = new URLSearchParams(location.search);
  const params = new URLSearchParams(locationFor(settings, page === 'settings' ? 'home' : page, true));
  params.set('page', page);
  if (view && view !== 'explore') params.set('view', view);
  if (title) params.set('title', title);
  if (title && edition) params.set('edition', '1');
  for (const option of ['data', 'device', 'detailLayout', 'geeta', 'guideLayout', 'guideTrial', 'guideRecipe']) {
    const value = source.get(option);
    if (value) params.set(option, value);
  }
  return '?' + params;
}

function readRoute(): Route {
  const params = new URLSearchParams(location.search);
  const page = destinations.find(({ value }) => value === params.get('page'))?.value ?? 'home';
  const title = params.get('title') || undefined;
  const edition = Boolean(title && params.get('edition') === '1');
  if (page !== 'home') return { page, title, edition };
  const view = homeViews.find(({ value }) => value === (params.get('view') ?? params.get('browse')))?.value ?? 'explore';
  return { page, view, title, edition };
}

function readPreference(key: string) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? undefined : value === 'on';
  } catch { return undefined; }
}

function rememberPreference(key: string, value: boolean) {
  try { localStorage.setItem(key, value ? 'on' : 'off'); } catch {}
}

function routeFocus(route: Route) {
  return route.title ? 'watch' : navigationStop(route.page);
}

function previewSource(item: Programme) {
  if (item.kind === 'replay' && !item.eligible) return undefined;
  if (guideTrial && item.id.startsWith('guide-trial-')) return item.kind === 'live' ? mediaSources.coast : mediaSources.jazz;
  return mediaSources[item.id];
}

function resumeCaptionFor(item: Programme) {
  const source = geetaSource(item);
  if (source?.position) return { title: source.episode?.title ?? item.title, position: 'Resume' };
  const resume = item.kind === 'live' ? undefined : viewingFor(item.id);
  return resume && { title: resume.episode?.title ?? item.title,
    position: `${resume.episode ? episodeLabel(resume.episode) : 'Resume'} · ${resume.position}:00` };
}

const titleFavoriteKey = (item: Programme) => {
  const source = geetaSource(item);
  return item.kind === 'live' && source?.programmeId ? source.programmeId :
    item.kind === 'live' && item.channel && !source?.start && item.title === item.channel ? `channel:${item.channel}` : item.id;
};
const seriesFavoriteKey = (item: Programme) => `series:${geetaSource(item)?.seriesId ?? item.id}`;

function jellyfinLauncher(address: string) {
  if (!address) return undefined;
  try {
    const url = new URL(address);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === location.origin && /\/web\/(?:index\.html)?$/i.test(url.pathname) ? url.href : undefined;
  } catch { return undefined; }
}

function exitPreview(entry: HistoryEntry) {
  try {
    if (window.opener && jellyfinLauncher(window.opener.location.href)) { window.close(); return; }
  } catch {}
  if (entry.jellyfin) {
    if (window === window.top && history.length > entry.position + 1) history.go(-entry.position - 1);
    else location.assign(entry.jellyfin);
    return;
  }
  location.assign(new URL('../index.html', location.href));
}

function Rail({ page, route, close, mobile, tv }: { page: Destination; route: (destination: Destination) => void; close: () => void; mobile: boolean; tv: boolean }) {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    let clock: number;
    const tick = () => {
      setToday(new Date());
      clock = window.setTimeout(tick, 60_000 - Date.now() % 60_000);
    };
    tick();
    return () => window.clearTimeout(clock);
  }, []);
  const [pointerOpen, setPointerOpen] = useState(false);
  const [selected, select] = useOptimistic(page);
  const rail = useRef<HTMLDivElement>(null);
  const previous = useRef(selected);
  useLayoutEffect(() => {
    const root = rail.current;
    const from = previous.current;
    previous.current = selected;
    if (!root || hasGlassEngine || from === selected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = root.querySelector<HTMLElement>('[data-stop="' + navigationStop(from) + '"]');
    const mark = root.querySelector<HTMLElement>('.destination-glass');
    const target = mark?.parentElement;
    if (!start || !mark || !target) return;
    const x = start.offsetLeft - target.offsetLeft;
    const y = start.offsetTop - target.offsetTop;
    const slide = mark.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    return () => slide.cancel();
  }, [selected]);
  const wordmark = <><img src="../../brand-first-trial/brand/logo.svg" width="30" height="30" alt="" /><span>immerse</span></>;
  return <><header className="interaction-mast"><div className="interaction-mast-brand">
    <a href={pageUrl({ page: 'home' })} className="interaction-brand" aria-label={ui('Immerse home')} data-stop="brand" onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      route('home');
    }}>{wordmark}</a>
    <time className="interaction-date" dateTime={today.toISOString()}>{dateAndTime(today)}</time>
    </div>
    </header>
    <div className="interaction-rail-shell" data-pointer-open={pointerOpen && !tv && !mobile}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setPointerOpen(false); }}>
    {!mobile && !tv && <GlassButton material="tinted" pull={false} className="rail-handle" data-stop="rail-toggle" aria-label={ui("Show navigation")} aria-controls="immerse-rail"
      aria-expanded={pointerOpen} onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return;
        delete document.documentElement.dataset.remote;
        setPointerOpen(true);
      }} onClick={(event) => {
        if (event.detail === 0 || event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === 'touch') {
          document.documentElement.dataset.remote = 'true';
          focusOn('nav-home', false);
        }
        else setPointerOpen(true);
      }}><NavigationIcon name="menu" /></GlassButton>}
    <nav id="immerse-rail" aria-label={ui("Main")} className="interaction-rail">
      <div ref={rail} role="tablist" aria-label={ui('Destinations')} aria-orientation={mobile ? 'horizontal' : 'vertical'} data-glass-host="">
        <GlassLens value={selected} />
        {destinations.map(({ value, label }) =>
          <button key={value} type="button" role="tab" className="destination-icon" data-stop={navigationStop(value)}
            aria-label={ui(label)} title={ui(label)} aria-controls="main" aria-selected={selected === value}
            tabIndex={selected === value ? 0 : -1} onClick={() => startTransition(() => {
              select(value);
              route(value);
            })}>
            {selected === value && <span aria-hidden="true" data-glass-highlight="" className="destination-glass" />}
            <span className="destination-glyph"><NavigationIcon name={value} /></span>
            <span className="destination-label" aria-hidden="true">{ui(label)}</span>
          </button>)}
      </div>
      {!mobile && <Action id="nav-close" name="Close Immerse" className="destination-close" run={close}><NavigationIcon name="close" /></Action>}
    </nav>
    </div>
  </>;
}

function Metadata({ item, pills = false }: { item: Programme; pills?: boolean }) {
  const flags = pills ? cardFlagsFor(item) : titleFlags(item);
  return flags.length ? <span className={pills ? 'tile-pills' : 'programme-metadata'} aria-label={flags.map(({ name }) => name).join(', ')}>
    {flags.map(({ code, name, label }) => <span key={code} title={name}>{label ?? (name.startsWith('Audio in ') ? item.language : code)}</span>)}
  </span> : null;
}

function Clip({ file, sound, className, controls = false }: { file: string; sound: boolean; className: string; controls?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let active = true;
    element.src = 'media/' + file + '.webm';
    element.muted = !sound;
    void element.play().catch(() => {
      if (!active || element.muted) return;
      element.muted = true;
      return element.play().catch(() => {});
    });
    return () => {
      active = false;
      element.pause();
      element.removeAttribute('src');
      element.load();
    };
  }, [file, sound]);
  return <video ref={video} playsInline loop preload="none" controls={controls} aria-hidden={controls ? undefined : true} className={className}
    data-playing={playing} onPlaying={() => setPlaying(true)} onError={() => setPlaying(false)} />;
}

function DetailsPreview({ item, pilot }: { item: Programme; pilot: NonNullable<ReturnType<typeof geetaPilot>> }) {
  const element = useRef<HTMLSpanElement>(null);
  const id = geetaSource(item)?.channelId ?? item.id;
  useEffect(() => {
    const slot = element.current;
    if (!slot || !pilot.preview) return;
    let request: AbortController | undefined;
    let visible = false;
    const update = () => {
      if (visible && !document.hidden) {
        if (request) return;
        request = new AbortController();
        void pilot.preview?.(id, item.kind, slot, request.signal).catch(() => {});
      } else {
        request?.abort();
        request = undefined;
      }
    };
    const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }, { threshold: .25 });
    visibility.observe(slot);
    document.addEventListener('visibilitychange', update);
    return () => { visibility.disconnect(); document.removeEventListener('visibilitychange', update); request?.abort(); };
  }, [id, item.kind, pilot]);
  return <span ref={element} className="picture programme-page-art details-preview-frame"><Picture item={item} /></span>;
}

type CardActions = { saved: boolean; play: (version: Programme, resume?: boolean) => void; favorite: () => void; resume: boolean;
  resumeVersion: (versions: Programme[]) => Programme | undefined; inventory: Programme[] };
const pinnedTvCards = new WeakMap<HTMLElement, HTMLElement>();
const glidingTvStrips = new WeakMap<HTMLElement, number>();

function tvStrip(strip: Element | null | undefined): strip is HTMLElement {
  return strip instanceof HTMLElement && strip.matches('[data-media-strip]') &&
    Boolean(strip.closest('[data-tv=true]')) && matchMedia('(min-width: 761px)').matches;
}

function tvCardOffset(strip: HTMLElement, card: HTMLElement) {
  const style = getComputedStyle(strip);
  const lane = strip.getBoundingClientRect();
  const tile = card.getBoundingClientRect();
  const leading = Number.parseFloat(style.paddingInlineStart);
  return style.direction === 'rtl' ? tile.right - lane.right + leading : tile.left - lane.left - leading;
}

function pinTvCard(card: HTMLElement) {
  const strip = card.parentElement;
  if (!tvStrip(strip)) return false;
  strip.scrollLeft += tvCardOffset(strip, card);
  return true;
}

function pinnedTvCard(strip: HTMLElement) {
  const card = pinnedTvCards.get(strip);
  return card?.parentElement === strip ? card : undefined;
}

function glideTvCard(strip: HTMLElement, card: HTMLElement) {
  pinnedTvCards.set(strip, card);
  const previous = glidingTvStrips.get(strip);
  if (previous) cancelAnimationFrame(previous);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    glidingTvStrips.delete(strip);
    strip.removeAttribute('data-gliding');
    pinTvCard(card);
    return;
  }
  strip.setAttribute('data-gliding', '');
  const start = performance.now();
  const from = strip.scrollLeft;
  const move = (now: number) => {
    if (!tvStrip(strip) || card.parentElement !== strip) {
      glidingTvStrips.delete(strip);
      strip.removeAttribute('data-gliding');
      return;
    }
    const fraction = Math.min(1, (now - start) / 184);
    const to = strip.scrollLeft + tvCardOffset(strip, card);
    strip.scrollLeft = from + (to - from) * (1 - (1 - fraction) ** 3);
    if (fraction < 1) glidingTvStrips.set(strip, requestAnimationFrame(move));
    else {
      glidingTvStrips.delete(strip);
      strip.removeAttribute('data-gliding');
      pinTvCard(card);
    }
  };
  glidingTvStrips.set(strip, requestAnimationFrame(move));
}

function TileActions({ item, id, actions, keepOpen }: { item: Programme; id: string; actions: CardActions; keepOpen: (opened: boolean) => void }) {
  const disabled = Boolean(item.channelUnavailable || item.kind === 'replay' && !item.eligible);
  return <div className="tile-actions">
    <QuickPlay item={item} inventory={actions.inventory} id={id} resume={actions.resume} resumeVersion={actions.resumeVersion}
      disabled={disabled} play={actions.play} keepOpen={keepOpen} />
    <GlassButton size="sm" pull={false} data-tile-favorite="" data-stop={'favorite-' + id} aria-label={uiMessage(actions.saved ? 'Remove from favorites: {title}' : 'Add to favorites: {title}', { title: item.title })}
      aria-pressed={actions.saved} onClick={(event) => {
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          event.currentTarget.animate([{ scale: 1 }, { scale: actions.saved ? .88 : 1.18 }, { scale: 1 }], { duration: 270 });
        }
        actions.favorite();
      }}><NavigationIcon name="heart" /></GlassButton>
  </div>;
}

function ShelfTile({ item, id, row, open, active, canPreview, hover, focus, sound, actions, popout, hoverPreview, prepared, defer, prewarm }: {
  item: Programme; id: string; row?: string; open: () => void; active: boolean; canPreview: boolean;
  hover: (entered: boolean) => void; focus: (entered: boolean) => void; sound: boolean; actions?: CardActions; popout: boolean; hoverPreview: boolean; prepared: boolean; defer: boolean; prewarm: boolean;
}) {
  const tile = useRef<HTMLDivElement>(null);
  const holdingPopover = useRef(false);
  const keepOpen = (opened: boolean) => { holdingPopover.current = opened; };
  const [inView, setInView] = useState(false);
  const hasContent = !defer || inView || active || popout;
  useEffect(() => {
    if (prepared && !hasContent && tile.current) return watchVisibility(tile.current, () => setInView(true), tile.current.closest('[data-media-strip]'));
  }, [prepared, hasContent]);
  const [ready, setReady] = useState(false);
  const [popup, setPopup] = useState<{ style: CSSProperties; host: Element }>();
  const file = previewSource(item);
  useLayoutEffect(() => {
    if (!popout || !tile.current) { setPopup(undefined); return; }
    const card = tile.current;
    const strip = card.closest('[data-media-strip], [data-media-grid]');
    const host = card.closest('.interaction-preview');
    if (!strip || !host) return;
    const frame = strip.getBoundingClientRect();
    const anchor = card.getBoundingClientRect();
    const previousWidth = Math.min(400, Math.max(290, anchor.width * 1.5), frame.width - 110);
    const previousHeight = (previousWidth - 2) * 8.6 / 16 + 104;
    const width = Math.min(previousWidth * 1.5, frame.width - 118);
    const height = Math.min(previousHeight * 1.2 + 36, window.innerHeight - 20);
    const left = Math.max(frame.left + 59, Math.min(anchor.left + (anchor.width - width) / 2, frame.right - width - 59));
    const top = Math.max(10, Math.min(anchor.top + (anchor.height - height) / 2, window.innerHeight - height - 10));
    setPopup({ host, style: { width, height, left, top } });
    const dismiss = () => { if (!holdingPopover.current) hover(false); };
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => { window.removeEventListener('scroll', dismiss, true); window.removeEventListener('resize', dismiss); };
  }, [popout]);
  useEffect(() => {
    if (!canPreview || !file) return;
    const timer = window.setTimeout(() => setReady(true), contract.cards.previewDelayMs);
    return () => { clearTimeout(timer); setReady(false); };
  }, [canPreview, file]);
  const preview = canPreview && ready && file;
  const { progress, detail, episode, mode } = mediaFacts(item, row === 'resume' ? 'resume' : 'shelf');
  const tileName = item.channelUnavailable ? ui('Channel unavailable') : item.kind === 'live' && item.channel === item.title && !geetaSource(item)?.start
    ? ui('No programme information available') : item.title;
  const translatedSummary = useWorkDescription(popout && !episode ? item : undefined);
  const popoutSummary = episode?.summary || translatedSummary || item.summary;
  const overlay = popout && popup;
  const inOverlay = (target: EventTarget | null) => target instanceof Element &&
    (target.closest('.tile-popout')?.getAttribute('data-owner') === id || target.closest('[data-quick-version-owner]')?.getAttribute('data-quick-version-owner') === id);
  const pendingHover = useRef<number>();
  useEffect(() => () => window.clearTimeout(pendingHover.current), []);
  const queueHover = (event: React.PointerEvent) => {
    if (holdingPopover.current || pendingHover.current !== undefined || event.pointerType !== 'mouse' || inOverlay(event.target)) return;
    pendingHover.current = window.setTimeout(() => { if (!holdingPopover.current) hover(true); }, 150);
  };
  return <div ref={tile} className="interaction-tile" data-active={active} data-preview-active={canPreview}
    data-kind={item.kind} data-programme={item.id} data-hover-preview={hoverPreview || undefined}
    onPointerMove={queueHover} onPointerEnter={queueHover}
    onPointerLeave={(event) => {
      window.clearTimeout(pendingHover.current);
      pendingHover.current = undefined;
      if (!holdingPopover.current && !inOverlay(event.relatedTarget) && !(event.relatedTarget instanceof Node && tile.current?.contains(event.relatedTarget))) hover(false);
    }}
    onFocus={(event) => {
      if (inOverlay(event.target)) return;
      focus(true);
      const card = event.currentTarget;
      if (tvStrip(card.parentElement)) {
        pinnedTvCards.set(card.parentElement, card);
        if (!glidingTvStrips.has(card.parentElement)) pinTvCard(card);
      }
    }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) focus(false); }}
    onTransitionEnd={(event) => {
      const strip = event.currentTarget.parentElement;
      if (event.propertyName !== 'flex-basis') return;
      if (tvStrip(strip)) {
        const pinned = pinnedTvCard(strip);
        if (pinned && !glidingTvStrips.has(strip)) pinTvCard(pinned);
        return;
      }
      if (!active || !strip?.matches('[data-media-strip]') ||
        !event.currentTarget.contains(document.activeElement)) return;
      const card = event.currentTarget.getBoundingClientRect();
      const lane = strip.getBoundingClientRect();
      strip.scrollLeft += Math.max(0, card.right - lane.right + 6) + Math.min(0, card.left - lane.left - 6);
    }}>
    <div className="trial-surface interaction-tile-surface">
      <button type="button" data-stop={id} className="interaction-tile-action" aria-label={item.title} onClick={open}>
        {hasContent && <span className="interaction-tile-inner">
          <span className="interaction-tile-copy">
            {episode && <ScrollingText className="tile-episode" label={episodeCaption(episode)}>
              {episodeCaption(episode, ' · ', true)}</ScrollingText>}
            <ChannelLine item={item} />
            <strong className="tile-title">{item.kind === 'movies' ? <span className="tile-clapperboard" data-icon="clapperboard" aria-hidden="true" /> : <NavigationIcon name="guide" />}
              <span className="sr-only">{ui(labels[item.kind])} </span><ScrollingText className="tile-name">{tileName}</ScrollingText></strong>
            {(!episode || progress !== undefined) && <small>{ui(detail)}</small>}
          </span>
        </span>}
      </button>
      {hasContent && <>
        <span className="interaction-art" aria-hidden="true"><Picture item={item} eager={prewarm} />{!overlay && preview && <Clip key={item.id} file={file} sound={sound} className="shelf-preview" />}</span>
        {actions && !overlay && (!hoverPreview || active || !prewarm || holdingPopover.current) && <TileActions item={item} id={id} actions={actions} keepOpen={keepOpen} />}
        <Metadata item={item} pills />
        {progress !== undefined && <progress className="tile-progress" value={progress} max={100} aria-label={`${ui(mode)} · ${item.title}`} />}
      </>}
    </div>
    {hasContent && overlay && createPortal(<div className="tile-popout" data-owner={id} style={overlay.style}
      onPointerLeave={(event) => { if (!holdingPopover.current && !inOverlay(event.relatedTarget) && !(event.relatedTarget instanceof Node && tile.current?.contains(event.relatedTarget))) hover(false); }}>
      <Surface className="tile-popout-surface">
        <button className="tile-popout-open" type="button" onClick={open} aria-label={`Details for ${item.title}`}>
          <span className="tile-popout-art"><Picture item={item} />{preview && <Clip key={item.id} file={file} sound={sound} className="shelf-preview" />}</span>
          <span className="tile-popout-copy"><ChannelLine item={item} /><strong>{tileName}</strong>
            {(episode || detail) && <small>{episode ? episodeCaption(episode, ' – ') : ui(detail)}</small>}
            {popoutSummary && <span>{popoutSummary}</span>}
          </span>
        </button>
        <Metadata item={item} pills />
        {actions && <TileActions item={item} id={id} actions={actions} keepOpen={keepOpen} />}
        {progress !== undefined && <progress className="tile-progress" value={progress} max={100} aria-label={`${ui(mode)} · ${item.title}`} />}
      </Surface>
    </div>, overlay.host)}
  </div>;
}

function Featured({ picks, loading, tileActive, sound, blocked, show, play }: {
  picks: Programme[]; loading: boolean; tileActive: boolean; sound: boolean; blocked: boolean;
  show: (item: Programme) => void; play: (item: Programme, caption?: ReturnType<typeof resumeCaptionFor>) => void;
}) {
  const stage = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const [overControls, setOverControls] = useState(false);
  const [inView, setInView] = useState(false);
  const [background, setBackground] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ready, setReady] = useState(false);
  const item = picks[index] ?? picks[0];
  const resume = item && resumeCaptionFor(item);
  const summary = useWorkDescription(item).trim();
  const file = item && previewSource(item);
  const canPreview = Boolean(file && inView && !background && !reduced && !blocked && !tileActive);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.25), { threshold: 0.25 });
    if (stage.current) observer.observe(stage.current);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReduced(motion.matches);
    const updateVisibility = () => setBackground(document.hidden);
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => { observer.disconnect(); motion.removeEventListener('change', updateMotion); document.removeEventListener('visibilitychange', updateVisibility); };
  }, []);
  useEffect(() => {
    if (background || blocked || interacting || overControls || reduced || picks.length < 2) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % picks.length), contract.home.carouselIntervalMs);
    return () => clearInterval(timer);
  }, [background, blocked, interacting, overControls, reduced, picks.length, index]);
  useEffect(() => {
    if (!canPreview) return;
    const timer = window.setTimeout(() => setReady(true), contract.cards.previewDelayMs);
    return () => { clearTimeout(timer); setReady(false); };
  }, [canPreview, item?.id]);
  if (!item) return loading ? <section ref={stage} className="feature-carousel feature-loading" aria-label={ui('Loading recommendations')} aria-busy="true">
    <Skeleton className="feature-placeholder" />
    <div className="feature-carousel-copy feature-loading-copy" aria-hidden="true"><Skeleton /><Skeleton /><Skeleton /></div>
  </section> : null;

  return <section ref={stage} className="feature-carousel" aria-label={ui('Recommendations')} aria-roledescription="carousel"
    onFocus={(event) => setInteracting(event.target.matches(':focus-visible'))} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setInteracting(false);
    }} onPointerOver={(event) => {
      if (event.pointerType === 'mouse' && event.target instanceof Element) setOverControls(Boolean(event.target.closest('.feature-actions')));
    }} onPointerLeave={() => setOverControls(false)}>
    <div className="feature-artwork"><Picture key={item.id} className="feature-picture" item={item} />
      {canPreview && ready && file && <Clip key={item.id} file={file} sound={sound} className="hero-preview" />}
    </div>
    <div className="feature-carousel-copy">
      <div className="feature-context"><ChannelLine item={item} /></div>
      <div className="feature-title-slot"><h1 id="feature-title" data-long={item.title.length > 25 || undefined} title={item.title}>{item.title}</h1></div>
      {summary && <p dir="auto">{summary}</p>}
      <div className="feature-actions">
        <Action id="feature-watch" primary disabled={item.kind === 'replay' && !item.eligible} run={() => play(item, resume)}>{resume ? 'Resume' : 'Watch'}</Action>
        <Action id="feature-details" className="hero-details" run={() => show(item)}>{ui("Details")}</Action>
      </div>
    </div>
  </section>;
}

function moveRecommendationFocus(key: string, active: HTMLElement, closeSearch?: () => boolean) {
  if (searchDirection(key, active, closeSearch)) return true;
  const rtl = document.documentElement.dir === 'rtl';
  const previousKey = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === previousKey && active.dataset.stop === 'brand' && matchMedia('(min-width: 761px)').matches) return focusOn('nav-home', false);
  const rail = active.closest('.interaction-rail');
  if (rail && matchMedia('(min-width: 761px)').matches && (key === 'ArrowUp' || key === 'ArrowDown')) {
    const stops = [...rail.querySelectorAll<HTMLElement>('[data-stop]:not(:disabled)')];
    const next = stops[stops.indexOf(active) + (key === 'ArrowDown' ? 1 : -1)];
    if (next) focusOn(focusKey(next), false);
    return true;
  }
  const details = active.closest('.programme-page');
  if (details) {
    const stop = active.dataset.stop;
    const season = details.querySelector('[data-stop="detail-season"]');
    const schedule = details.querySelector('[data-stop="detail-schedule"]');
    if (key === previousKey && (active === season || active === schedule) && matchMedia('(min-width: 761px)').matches)
      return focusOn('nav-home', false);
    if (key === 'ArrowDown') {
      if ((stop === 'watch' || stop === 'programme-more') && (season || schedule)) return focusOn(focusKey(season ?? schedule));
      if (active === season) return focusOn(focusKey(details.querySelector('[data-stop^="episode-"]')));
      if (active === schedule) return focusOn(focusKey(details.querySelector('[data-guide-anchor] button') ?? details.querySelector('.details-schedule button')));
    }
    if (key === 'ArrowUp' && (active === season || active === schedule)) return focusOn('watch') || focusOn('programme-more');
    const listing = active.closest<HTMLLIElement>('.details-schedule > li');
    if (listing && (key === 'ArrowUp' || key === 'ArrowDown')) {
      const next = key === 'ArrowUp' ? listing.previousElementSibling : listing.nextElementSibling;
      return next ? focusOn(focusKey(next.querySelector('button'))) :
        key === 'ArrowUp' ? focusOn(focusKey(schedule)) : true;
    }
    return false;
  }
  const shelf = active.closest('.shelf');
  const picker = document.querySelector('[data-segments="home-views"]');
  const selectFocus = (group: Element | null) => focusOn(focusKey(group?.querySelector('[aria-checked="true"]') ?? null));
  const tiles = (row: Element | null) => [...(row?.querySelectorAll<HTMLElement>('[data-stop^="tile-"]') ?? [])];
  const firstVisible = (row: Element | null) => {
    const candidates = tiles(row);
    const strip = row?.querySelector('[data-media-strip]');
    if (!tvStrip(strip)) return candidates[0];
    const pinned = pinnedTvCard(strip);
    if (pinned && glidingTvStrips.has(strip)) return pinned.querySelector<HTMLElement>('[data-stop]') ?? candidates[0];
    if (pinned && strip.getAnimations({ subtree: true }).some((animation) =>
      animation instanceof CSSTransition && animation.transitionProperty === 'flex-basis')) pinTvCard(pinned);
    const { left, right } = strip.getBoundingClientRect();
    return candidates.find((tile) => {
      const rect = tile.getBoundingClientRect();
      return rtl ? rect.left < right - 2 : rect.right > left + 2;
    }) ?? candidates[0];
  };
  if (shelf) {
    const candidates = tiles(shelf);
    const card = active.closest('.interaction-tile')?.querySelector<HTMLElement>('[data-stop^="tile-"]');
    const index = candidates.indexOf(card ?? active);
    if (index >= 0 && active === card && (key === 'ArrowRight' || key === 'ArrowLeft')) {
      const neighbor = candidates[index + (key === previousKey ? -1 : 1)];
      const lane = shelf.querySelector('[data-media-strip]');
      const target = neighbor?.closest<HTMLElement>('.interaction-tile');
      if (neighbor && target && tvStrip(lane)) {
        glideTvCard(lane, target);
        return focusOn(focusKey(neighbor), false);
      }
      if (neighbor) return focusOn(focusKey(neighbor));
      if (key === previousKey) return matchMedia('(min-width: 761px)').matches ? focusOn('nav-home', false) : true;
      return true;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (index < 0 && key === 'ArrowDown') return focusOn(focusKey(candidates[0]));
      const target = key === 'ArrowDown' ? shelf.nextElementSibling : shelf.previousElementSibling;
      const siblings = target?.matches('.shelf') ? tiles(target) : [];
      if (!siblings.length) return key === 'ArrowUp' && selectFocus(picker);
      return focusOn(focusKey(firstVisible(target)));
    }
  }
  if (active.closest('.feature-carousel')) {
    if (key === 'ArrowDown') return selectFocus(picker);
  }
  if (picker?.contains(active)) {
    if (key === 'ArrowUp') return focusOn('feature-details');
    if (key === 'ArrowDown') return focusOn(focusKey(firstVisible(document.querySelector('.home-view-content .shelf'))));
  }
  return false;
}

function App() {
  const [pilot] = useState(geetaPilot);
  let profile: string | undefined;
  try { profile = pilot?.profile?.(); } catch {}
  const [recordingAllowed, setRecordingAllowed] = useState<boolean | 'unavailable'>();
  const [connected, setConnected] = useState<Programme[]>([]);
  const fullEnabled = pilotRequested && ['http://127.0.0.1:4175', 'http://localhost:4175'].includes(location.origin);
  const [fullTitles, setFullTitles] = useState<Programme[]>([]);
  useEffect(() => {
    const update = () => setFullTitles(titles => [...titles]);
    window.addEventListener(resolutionChanged, update);
    return () => window.removeEventListener(resolutionChanged, update);
  }, []);
  const [lineup, setLineup] = useState<Programme[]>([]);
  const [region, setRegion] = useState(guideRegion);
  const [lineupMore, setLineupMore] = useState(false);
  const [lineupLoading, setLineupLoading] = useState(false);
  const [trending, setTrending] = useState<Programme[]>([]);
  const [viewingRevision, setViewingRevision] = useState(0);
  const [fullAirings, setFullAirings] = useState<Programme[]>([]);
  const [searchText, setSearchText] = useState('');
  const searchDraft = useRef('');
  const searchEditedAt = useRef(-Infinity);
  const publishCatalogue = useCallback((update: () => void, active: () => boolean) => {
    const run = () => {
      if (!active()) return;
      const wait = readRoute().page === 'search' ? 180 - (performance.now() - searchEditedAt.current) : 0;
      if (wait > 0) window.setTimeout(run, wait);
      else startTransition(update);
    };
    run();
  }, []);
  const searchBack = useRef<(() => boolean) | null>(null);
  const [programmeMatches, setProgrammeMatches] = useState<{ query: string; items: Programme[] }>();
  const [remoteMatches, setRemoteMatches] = useState<{ query: string; items: Programme[] }>();
  const [searchPending, setSearchPending] = useState(false);
  const [fullLoading, setFullLoading] = useState(fullEnabled);
  const [fullPlaying, setFullPlaying] = useState<{ source: FullSource; title: string; episode?: string; subtitleIdentity?: SubtitleIdentity; resume: boolean; recording?: PlayerRecording; autoCaptionLanguage?: string; nextEpisode?: (signal: AbortSignal) => Promise<((language?: string) => void) | undefined> }>();
  const playbackScroll = useRef(0);
  const playbackAttempt = useRef(0);
  const [relatedEpisodes, setRelatedEpisodes] = useState<{ target: string; items: Programme[] }>();
  const [contentLanguage, setContentLanguage] = useState(storedContentLanguage);
  const [scheduleItems, setScheduleItems] = useState<Programme[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(pilotRequested && Boolean(pilot));
  const dvrChannel = useCallback((item: Programme) => {
    const source = geetaSource(item);
    const full = source?.full;
    if (source?.channelId) return source.channelId;
    if (!full || full.kind !== 'live' && full.kind !== 'archive') return;
    const exact = lineup.find(channel => fullSource(channel)?.id === full.id);
    const key = source.stationKey ?? (exact && geetaSource(exact)?.stationKey);
    if (key && /^station-[a-f0-9]{24}$/.test(key)) {
      const matches = new Set(connected.flatMap(channel => {
        const feed = geetaSource(channel);
        return channel.kind === 'live' && channel.channel?.startsWith('Immerse DVR ') &&
          channel.channel.endsWith(' ' + key) && feed?.channelId ? [feed.channelId] : [];
      }));
      if (matches.size === 1) return matches.values().next().value;
    }
    const exactChannel = exact && geetaSource(exact)?.channelId;
    if (exactChannel) return exactChannel;
    const group = source?.stationEditionGroup;
    if (!group) return;
    const channels = new Set(lineup.flatMap(channel => {
      const feed = geetaSource(channel);
      return feed?.stationEditionGroup === group && feed.channelId ? [feed.channelId] : [];
    }));
    if (channels.size === 1) return channels.values().next().value;
  }, [lineup, connected]);
  const [current, setCurrent] = useState(readRoute);
  const { page, title, view = 'explore' } = current;
  useEffect(() => {
    if (page !== 'settings' || !pilot?.recordingAllowed) return;
    let active = true;
    setRecordingAllowed(undefined);
    void pilot.recordingAllowed().then(allowed => { if (active) setRecordingAllowed(allowed); }).catch(() => {
      if (active) setRecordingAllowed('unavailable');
    });
    return () => { active = false; };
  }, [page, pilot, profile]);
  const numbered = useMemo(() => {
    const programmes = new Map(fullAirings.filter(item => item.kind === 'live').map(item => [fullSource(item)?.id, item]));
    const legacy = new Map(connected.filter(item => item.kind === 'live').map(item => [geetaSource(item)?.stationNumber, item]));
    return lineup.map(item => {
      const full = fullSource(item);
      if (!full) return item;
      const airing = programmes.get(full.id);
      const local = legacy.get(item.stationNumber);
      const current = airing ?? (local?.channel && sameLegacyStation(local.channel, item.title) ? local : undefined);
      const source = current && geetaSource(current);
      return current && source ? { ...current, id: item.id, channel: item.channel, stationNumber: item.stationNumber,
        source: { ...geetaSource(item), ...source, full, stationEditionGroup: geetaSource(item)?.stationEditionGroup ?? source.stationEditionGroup,
          hasGuide: true, archiveDays: full.archiveDays ?? source.archiveDays } } : item;
    });
  }, [lineup, fullAirings, connected]);
  const fullSelected = title ? scheduleItems.find(item => item.id === title) ?? fullTitles.find(item => item.id === title) ??
    numbered.find(item => item.id === title) ?? fullAirings.find(item => item.id === title) ??
    remoteMatches?.items.find(item => item.id === title) ?? programmeMatches?.items.find(item => item.id === title) ??
    connected.find(item => item.id === title) : undefined;
  const versionInventory = useMemo(() => [...fullTitles, ...numbered], [fullTitles, numbered]);
  const { editions: detailEditions, loading: findingEditions } = useVersionChoices(fullSelected, versionInventory, Boolean(fullSelected));
  const preferredDetail = current.edition ? fullSelected : detailEditions[0] ?? fullSelected;
  const loadSchedule = useCallback(async (item: Programme) => {
    const full = fullSource(item);
    const source = geetaSource(item);
    const native = !full && indexedNativeStationName(item);
    const groups = native ? new Set(detailEditions.flatMap(version => geetaSource(version)?.stationEditionGroup ?? [])) : undefined;
    const group = source?.stationEditionGroup ?? (groups?.size === 1 ? groups.values().next().value : undefined);
    const donors = new Map<string, Programme>();
    if (group) for (const version of detailEditions) {
      const facts = geetaSource(version);
      if (facts?.stationEditionGroup === group && facts.hasGuide && facts.full?.kind === 'live' && facts.full.id !== full?.id) {
        donors.set(facts.full.id, version);
      }
    }
    const donorLists = Promise.all([...donors].map(async ([id, channel]) => ({
      channel, rows: await fullChannelSchedule(id, false, true).catch(() => []),
    }))).then(lists => lists.sort((a, b) => b.rows.length - a.rows.length));
    if (full) {
      const channelId = dvrChannel(item);
      const [primary, secondary, local] = await Promise.all([
        fullChannelSchedule(full.id, Boolean(full.archiveDays || source?.archiveDays)).catch(() => []),
        donorLists,
        pilot && source && channelId ? geetaSchedule(pilot, { ...item, source: { ...source, channelId } } as Programme, contentLanguage).catch(() => []) : [],
      ]);
      const airings = fillScheduleGaps(primary, secondary.map(({ rows }) => rows));
      const shows = airings.map(airing => {
        const card = indexAiring(item, airing);
        const matches = local.filter(entry => entry.title.trim().toLocaleLowerCase() === card.title.trim().toLocaleLowerCase() &&
          Math.abs((geetaSource(entry)?.start ?? 0) - airing.start * 1000) < 300_000);
        const programmeId = matches.length === 1 ? geetaSource(matches[0])?.programmeId : undefined;
        return programmeId && channelId ? { ...card, source: { ...card.source, channelId, programmeId } } : card;
      });
      for (const entry of local) {
        const facts = geetaSource(entry);
        const start = facts?.start;
        const end = facts?.end;
        if (!facts || !start || !end || airings.some(row => row.start * 1000 < end && start < row.end * 1000)) continue;
        shows.push({ ...entry, stationNumber: item.stationNumber, eligible: false,
          source: { ...facts, full: entry.kind === 'live' ? full : undefined, stationEditionGroup: group } });
      }
      return shows.sort((a, b) => (a.source.start ?? 0) - (b.source.start ?? 0));
    }
    if (!pilot) return [];
    const archive = new Set(connected.filter((title) => title.kind === 'replay' && title.eligible).map(({ id }) => id));
    const [local, secondary] = await Promise.all([geetaSchedule(pilot, item, contentLanguage).catch(() => []), donorLists]);
    const result = local.map(title => archive.has(title.id) ? { ...title, eligible: true } : title);
    for (const { channel, rows } of secondary) for (const row of rows) {
      if (row.start >= row.end || result.some(saved => {
        const target = geetaSource(saved);
        return target?.start && target.end && row.start * 1000 < target.end && target.start < row.end * 1000;
      })) continue;
      const card = indexAiring(channel, { ...row, archive: false });
      result.push({ ...card, source: { ...card.source, channelId: undefined, programmeId: undefined } } as GeetaProgramme);
    }
    return result.sort((a, b) => (geetaSource(a)?.start ?? 0) - (geetaSource(b)?.start ?? 0));
  }, [pilot, connected, contentLanguage, dvrChannel, detailEditions]);
  const detailLoading = Boolean(title && (fullLoading && !fullSelected && title.startsWith('xc-') || findingEditions && !current.edition));
  const episodeLookup = !detailLoading && preferredDetail && fullSource(preferredDetail)?.kind === 'series' ? preferredDetail : undefined;
  const [sound, setSound] = useState(() => readPreference(storageKey) ?? false);
  const [detailsAutoplay, setDetailsAutoplay] = useState(() => readPreference(autoplayStorageKey) ?? false);
  const [episodeAutoplay, setEpisodeAutoplay] = useState(() => readPreference(episodeAutoplayStorageKey) ?? false);
  const [settingsPane, setSettingsPane] = useState<typeof settingsPanes[number]['value']>('settings');
  const [finish, setFinish] = useState(readGlassFinish);
  const [hovered, setHovered] = useState<Focused>();
  const [focused, setFocused] = useState<Focused>();
  const [playing, setPlaying] = useState(false);
  const [tvPreference, setTvPreference] = useState(() => readPreference(tvStorageKey));
  const [tvDisplay, setTvDisplay] = useState(() => forcedTv || tvViewport().matches);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 760px)').matches);
  const tvEnabled = tvPreference ?? tvDisplay;
  const [pointerInput, setPointerInput] = useState(false);
  const inputSurface = useRef<HTMLDivElement>(null);
  const tv = tvEnabled && !pointerInput;
  const [previewsAllowed, setPreviewsAllowed] = useState(() => previewMotion().matches);
  const [library, setLibrary] = useState(readLibrary);
  const [recordings, setRecordings] = useState(readRecordings);
  const [completedRecordings, setCompletedRecordings] = useState<Programme[]>();
  const [collection, setCollection] = useState<YouCollection>('favorites');
  const entry = useRef<HistoryEntry>(history.state?.immerse ?? { position: 0, target: routeFocus(current), jellyfin: jellyfinLauncher(document.referrer) });
  const pendingFocus = useRef<Source | undefined>(title ? { key: routeFocus(current), scroll: 0 } : undefined);
  const lastContentFocus = useRef<string>();
  const active = hovered ?? focused;

  useEffect(() => {
    if (!tvEnabled || mobile) { setPointerInput(false); return; }
    const surface = inputSurface.current;
    if (!surface) return;
    let usingPointer = false;
    let position: [number, number] | undefined;
    const usePointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Node) || !surface.contains(event.target)) return;
      const next: [number, number] = [event.clientX, event.clientY];
      if (event.type === 'pointermove' && position?.[0] === next[0] && position[1] === next[1]) return;
      position = next;
      if (usingPointer) return;
      usingPointer = true;
      delete document.documentElement.dataset.remote;
      const card = event.target instanceof Element ? event.target.closest('.interaction-tile') : null;
      const strip = card?.closest<HTMLElement>('[data-media-strip]');
      const left = card?.getBoundingClientRect().left;
      strip?.setAttribute('data-pointer-switch', '');
      flushSync(() => {
        setFocused(undefined);
        setPointerInput(true);
      });
      if (card && strip && left !== undefined) {
        strip.scrollLeft += card.getBoundingClientRect().left - left;
        strip.removeAttribute('data-pointer-switch');
      }
    };
    const useDirections = (event: KeyboardEvent) => {
      if (!usingPointer || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(remoteKey(event))) return;
      const owner = document.activeElement?.closest<HTMLElement>('.tile-popout')?.dataset.owner;
      if (owner) focusOn(owner, false);
      usingPointer = false;
      surface.dataset.tv = 'true';
      setHovered(undefined);
      setPointerInput(false);
    };
    window.addEventListener('pointermove', usePointer, true);
    window.addEventListener('keydown', useDirections, true);
    return () => {
      window.removeEventListener('pointermove', usePointer, true);
      window.removeEventListener('keydown', useDirections, true);
    };
  }, [tvEnabled, mobile]);

  useEffect(() => {
    if (!pilot) return;
    let active = true;
    const restore = () => focusOn(lastContentFocus.current ?? 'feature-watch', false);
    const refresh = () => {
      void geetaCatalogue(pilot, contentLanguage).then(items => {
        publishCatalogue(() => { setConnected(items); setCatalogueLoading(false); }, () => active);
      }).catch(() => publishCatalogue(() => setCatalogueLoading(false), () => active));
    };
    refresh();
    const clock = window.setInterval(refresh, 180_000);
    window.addEventListener('immerse-pilot-return', restore);
    return () => { active = false; window.clearInterval(clock); window.removeEventListener('immerse-pilot-return', restore); };
  }, [pilot, contentLanguage, publishCatalogue]);

  useEffect(() => {
    if (!fullEnabled) return;
    const abort = new AbortController();
    let published = 0;
    let usingSnapshot = false;
    let refreshing = false;
    const useFeed = (feed: HomeFeed) => {
      if (abort.signal.aborted || feed.generatedAt <= published && (usingSnapshot || feed.fallback)) return false;
      published = feed.generatedAt;
      usingSnapshot = !feed.fallback;
      publishCatalogue(() => {
        const { titles, airings } = homeProgrammes(feed, contentLanguage);
        setFullTitles(titles);
        setFullAirings(airings);
        setFullLoading(false);
      }, () => !abort.signal.aborted && published === feed.generatedAt);
      return true;
    };
    const restored = cachedHomeFeed().then(feed => { if (feed) useFeed(feed); });
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const feed = await fetchHomeFeed(abort.signal);
        if (abort.signal.aborted) return;
        if (feed) { if (useFeed(feed)) retainHomeFeed(feed); return; }
        await restored;
        if (abort.signal.aborted || usingSnapshot && Date.now() - published < 30 * 60_000) return;
        const candidates = await fullDiscovery(abort.signal);
        if (abort.signal.aborted || published && !candidates.length) return;
        const fallback: HomeFeed = { schema: 1, generatedAt: Date.now(), titles: candidates, airings: {}, fallback: true };
        if (!published) useFeed(fallback);
        const candidatesByGroup = new Map<string, typeof candidates[number]>();
        for (const item of candidates) {
          if (item.kind === 'live' && (item.guideId || item.publicGuide) && item.category && !candidatesByGroup.has(item.category)) candidatesByGroup.set(item.category, item);
        }
        const channels = [...candidatesByGroup.values()].slice(0, 28);
        for (let index = 0; index < channels.length && !abort.signal.aborted; index += 4) {
          await Promise.allSettled(channels.slice(index, index + 4).map(async (channel) => {
            fallback.airings[channel.id] = await fullGuide(channel.id.split(':')[1], abort.signal, false, Boolean(channel.archiveDays));
          }));
        }
        if (abort.signal.aborted) return;
        fallback.generatedAt = Math.max(Date.now(), published + 1);
        useFeed(fallback);
        retainHomeFeed(fallback);
      } catch { if (!abort.signal.aborted) setFullLoading(false); }
      finally { refreshing = false; }
    }
    const firstRefresh = refresh();
    const refreshLineup = () => void fullLineup(contentLanguage, abort.signal).then(items => {
      publishCatalogue(() => {
        setLineup(current => current.length > items.length ? [...items, ...current.slice(items.length)] : items);
        setLineupMore(current => lineup.length > items.length ? current : items.length === 120);
      }, () => !abort.signal.aborted);
    }).catch(() => {});
    refreshLineup();
    const refreshTrending = () => void trendingTitles(contentLanguage, abort.signal).then(items => {
      publishCatalogue(() => setTrending(items.map(item => indexProgramme(item, contentLanguage))), () => !abort.signal.aborted);
    }).catch(() => { if (!abort.signal.aborted) setTrending([]); });
    const firstContent = Promise.race([firstRefresh, restored.then(async () => { if (!published) await firstRefresh; })]);
    void firstContent.then(() => { if (!abort.signal.aborted) refreshTrending(); });
    const timer = setInterval(() => void refresh(), 180_000);
    const lineupTimer = setInterval(refreshLineup, 180_000);
    const trendsTimer = setInterval(refreshTrending, 30 * 60_000);
    return () => { clearInterval(timer); clearInterval(lineupTimer); clearInterval(trendsTimer); abort.abort(); };
  }, [fullEnabled, contentLanguage, publishCatalogue, region]);

  useEffect(() => {
    const intent = searchIntent(searchText);
    if (page !== 'search' || !fullEnabled && !pilot?.searchProgrammes || intent.raw.length < 2 && !intent.stationNumber) {
      setSearchPending(false);
      return;
    }
    const abort = new AbortController();
    let publishTimer: number | undefined;
    let nextTitles: (() => Programme[]) | undefined;
    let nextProgrammes: Programme[] | undefined;
    let liveProgrammes: Programme[] = [];
    let replays: Programme[] = [];
    let complete = false;
    const publish = () => {
      if (abort.signal.aborted || publishTimer !== undefined) return;
      publishTimer = window.setTimeout(() => {
        publishTimer = undefined;
        if (searchDraft.current !== searchText) {
          publish();
          return;
        }
        const titles = nextTitles?.();
        const programmes = nextProgrammes;
        nextTitles = undefined;
        nextProgrammes = undefined;
        startTransition(() => {
          if (titles) setRemoteMatches({ query: searchText, items: titles });
          if (programmes) setProgrammeMatches({ query: searchText, items: programmes });
          if (complete) setSearchPending(false);
        });
      }, 16);
    };
    setSearchPending(true);
    const timer = setTimeout(() => {
      const titles = fullEnabled && intent.stationNumber ? fullLineup(contentLanguage, abort.signal, intent.stationNumber).then(items => {
        nextTitles = () => items;
        publish();
      }).catch(() => {}) :
        fullEnabled && !intent.when ? fullSearch(intent.text, abort.signal, contentLanguage, intent.broader, items => {
          nextTitles = () => items.map(item => indexProgramme(item, contentLanguage));
          publish();
        }) : Promise.resolve();
      const programmes = pilot?.searchProgrammes && !intent.stationNumber ?
        geetaProgrammeSearch(pilot, intent.guideText, abort.signal, contentLanguage).catch(() => []) : Promise.resolve([]);
      const past = fullEnabled && !intent.stationNumber && !intent.when ?
        searchReplays(intent.text, abort.signal, contentLanguage).catch(() => []) : Promise.resolve([]);
      void programmes.then(items => { liveProgrammes = items; nextProgrammes = [...liveProgrammes, ...replays]; publish(); });
      void past.then(items => { replays = items; nextProgrammes = [...liveProgrammes, ...replays]; publish(); });
      void Promise.all([titles, programmes, past]).then(() => { complete = true; publish(); });
    }, 20);
    return () => { clearTimeout(timer); window.clearTimeout(publishTimer); abort.abort(); };
  }, [page, fullEnabled, pilot, searchText, contentLanguage, region]);

  useEffect(() => {
    if (!episodeLookup) return;
    const abort = new AbortController();
    const series = episodeLookup;
    const publish = (episodes: Awaited<ReturnType<typeof fullEpisodes>>) => {
      if (abort.signal.aborted) return;
      const items = episodes.map(episode => indexEpisode(series, episode));
      setRelatedEpisodes(previous => !items.length && previous?.target === series.id ? previous : { target: series.id, items });
    };
    void fullEpisodes(fullSource(series)!.id, abort.signal, contentLanguage, publish).then(publish).catch(() => publish([]));
    return () => abort.abort();
  }, [episodeLookup, contentLanguage]);

  function clearActive() { setHovered(undefined); setFocused(undefined); }

  useEffect(() => {
    history.scrollRestoration = 'manual';
    if (!history.state?.immerse) history.replaceState({ immerse: entry.current }, '');
    const read = () => {
      const next = readRoute();
      const previous = entry.current;
      const landed = history.state?.immerse ?? { position: 0, target: routeFocus(next) };
      clearActive();
      pendingFocus.current = landed.position < previous.position && previous.source ? previous.source : { key: landed.target, scroll: 0 };
      entry.current = landed;
      setCurrent(next);
    };
    const query = previewMotion();
    const display = tvViewport();
    const phone = matchMedia('(max-width: 760px)');
    const measure = () => setPreviewsAllowed(query.matches);
    const resize = () => setTvDisplay(forcedTv || display.matches);
    const resizePhone = () => setMobile(phone.matches);
    const hide = () => { if (document.hidden) clearActive(); };
    addEventListener('popstate', read);
    document.addEventListener('visibilitychange', hide);
    query.addEventListener('change', measure);
    display.addEventListener('change', resize);
    phone.addEventListener('change', resizePhone);
    return () => {
      removeEventListener('popstate', read);
      document.removeEventListener('visibilitychange', hide);
      query.removeEventListener('change', measure);
      display.removeEventListener('change', resize);
      phone.removeEventListener('change', resizePhone);
    };
  }, []);
  useLayoutEffect(() => {
    lastContentFocus.current = undefined;
    const target = pendingFocus.current;
    if (!target || detailLoading) return;
    pendingFocus.current = undefined;
    window.scrollTo(0, target.scroll);
    if (!focusOn(target.key, false) && !(title && focusOn('programme-more', false))) focusOn(navigationStop(page), false);
    if (target.strip) {
      const strip = document.querySelector<HTMLElement>(`.shelf[data-section="${CSS.escape(target.strip.row)}"] [data-media-strip]`);
      if (strip) strip.scrollLeft = target.strip.left;
    }
  }, [current, page, detailLoading]);
  useEffect(() => rememberLibrary(library), [library]);
  useEffect(() => {
    if (!pilotRequested) try { localStorage.setItem(recordingStorageKey, JSON.stringify(recordings)); } catch {}
  }, [recordings]);

  const updateRecording = useCallback((item: Programme, state?: RecordingState) => {
    const key = recordingKey(item);
    setRecordings((previous) => {
      if (previous[key]?.state === state) return previous;
      const next = { ...previous };
      if (state) next[key] = { item, state };
      else delete next[key];
      return next;
    });
  }, []);
  useEffect(() => {
    const request = pilot?.record;
    if (!request || page !== 'you' || title || collection !== 'recordings') return;
    let active = true;
    const refresh = () => Object.values(recordings).filter(({ state }) => state !== 'saved').forEach(({ item }) => {
      const key = geetaSource(item)?.programmeId;
      if (!key) return;
      void request(key, 'status').then(({ state }) => {
        if (active && state !== 'unavailable') updateRecording(item, state === 'idle' ? undefined : state);
      }).catch(() => {});
    });
    refresh();
    const timer = window.setInterval(refresh, 6000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pilot, page, title, collection, recordings, updateRecording]);
  useEffect(() => {
    if (!pilot || page !== 'you' || title || collection !== 'recordings') return;
    let active = true;
    const refresh = () => void geetaRecordings(pilot).then((items) => {
      if (active) setCompletedRecordings(items);
    }).catch(() => { if (active) setCompletedRecordings((current) => current ?? []); });
    refresh();
    const timer = window.setInterval(refresh, 6000);
    return () => { active = false; window.clearInterval(timer); };
  }, [pilot, page, title, collection]);

  function visit(next: Route, target = routeFocus(next), child = false, source = focusKey() || pageStops[page], scroll = 0) {
    const row = document.querySelector(`[data-stop="${CSS.escape(source)}"]`)?.closest<HTMLElement>('.shelf[data-section]');
    const strip = row?.querySelector('[data-media-strip]');
    const state: HistoryEntry = { position: entry.current.position + 1, target, child, jellyfin: entry.current.jellyfin,
      source: { key: source, scroll: window.scrollY, strip: row?.dataset.section && strip ? { row: row.dataset.section, left: strip.scrollLeft } : undefined } };
    history.pushState({ immerse: state }, '', pageUrl(next));
    entry.current = state;
    pendingFocus.current = { key: target, scroll };
    clearActive();
    setCurrent(next);
  }
  function route(destination: Destination) {
    if (destination === page && !title && view === 'explore' && readRoute().page === destination) return;
    visit({ page: destination });
  }
  function open(item: Programme, origin?: string, edition = false) {
    if (page === 'search' && !title && searchDraft.current.trim()) recent.remember(item);
    const source = geetaSource(item);
    if ((source?.channelId || source?.full) && !connected.some(({ id }) => id === item.id)) {
      setScheduleItems((items) => [...items.filter(({ id }) => id !== item.id), item]);
      if (item.kind === 'replay' && !item.eligible && source.end && source.end <= Date.now() && pilot?.canReplay) {
        void pilot.canReplay(item.id).then((allowed) => {
          if (allowed) setScheduleItems((items) => items.map((entry) => entry.id === item.id ? { ...entry, eligible: true } : entry));
        }).catch(() => {});
      }
    }
    visit({ ...current, title: item.id, edition }, item.kind === 'replay' && !item.eligible ? 'programme-more' : 'watch', true, origin);
  }
  function back() {
    if (page === 'search' && !title && searchBack.current?.()) return true;
    if (title || (page === 'home' && view !== 'explore')) {
      if (entry.current.child) { history.back(); return true; }
      const next: Route = title ? { page, view } : { page };
      const target = pageStops[page];
      entry.current = { position: entry.current.position, target, jellyfin: entry.current.jellyfin };
      history.replaceState({ immerse: entry.current }, '', pageUrl(next));
      pendingFocus.current = { key: target, scroll: 0 };
      clearActive();
      setCurrent(next);
      return true;
    }
    if (page === 'home') return false;
    route('home');
    return true;
  }

  function tile(item: Programme, play: (item: Programme, caption?: { title: string; position: string }) => void, row?: string, prepared = true, defer = false) {
    const key = 'tile-' + (!row || row === item.kind ? item.id : row + '-' + item.id);
    const resumeCaption = resumeCaptionFor(item);
    const hoverPreview = !title && !playing && !tv && !mobile;
    const popout = hoverPreview && hovered?.key === key;
    return <ShelfTile key={key} id={key} row={row} item={item} open={() => open(item, key)} active={!title && !popout && active?.key === key} popout={popout}
      hoverPreview={hoverPreview} prepared={prepared} defer={defer} prewarm={page === 'home' && pilotRequested}
      actions={tv && !mobile ? undefined : { inventory: titles, resume: Boolean(resumeCaption), saved: library.favorites.includes(titleFavoriteKey(item)),
        resumeVersion: versions => versions.map(version => {
          const source = fullSource(version);
          const saved = source && fullViewing(source, profile);
          const metadata = geetaSource(version);
          const position = saved?.position ?? (source ? fullProgress(source, profile) : 0);
          const duration = saved?.duration || source?.runtime || 0;
          const unfinished = position > 0 && (!duration || position < duration * .95);
          return { version, rank: unfinished ? saved?.watchedAt || 1 : resumeCaptionFor(version) ? metadata?.lastPlayed || 1 : 0 };
        }).filter(({ rank }) => rank > 0).sort((left, right) => right.rank - left.rank)[0]?.version,
        play: (version, resume) => {
          if (page === 'search' && searchDraft.current.trim()) recent.remember(item);
          const caption = version.id === item.id ? resumeCaption : resumeCaptionFor(version);
          play(version, resume ? caption ?? { title: version.title, position: '' } :
            version.id === item.id || caption ? caption : { title: version.title, position: '', fromBeginning: true });
        }, favorite: () => favorite(titleFavoriteKey(item), geetaSource(item)?.episode?.title ?? item.title) }}
      canPreview={!title && !playing && !tv && previewsAllowed && active?.key === key} sound={sound}
      hover={(entered) => setHovered((previous) => entered ? { key, item } : previous?.key === key ? undefined : previous)}
      focus={(entered) => {
        setFocused((previous) => entered ? { key, item } : previous?.key === key ? undefined : previous);
        if (entered) setHovered(undefined);
      }} />;
  }

  function renderShelf(id: string, label: string, items: Programme[], loading: boolean, play: Parameters<typeof tile>[1], defer = false, consolidated = false) {
    return <DeferredShelf key={id} id={id} label={label} defer={defer}>{prepared =>
      !prepared ? <div aria-hidden="true" style={{ height: 'var(--tile-height)' }} /> : loading ? <LoadingTiles label={`${ui('Loading')} ${label}`} /> :
        <MediaStrip id={`strip-${id}`} label={label} prepared={prepared}>{(consolidated ? items : consolidateCards(items)).map((item, index) =>
          tile(item, play, id, prepared, pilotRequested && (page === 'home' || page === 'search') && (!prepared || index >= 8)))}</MediaStrip>
    }</DeferredShelf>;
  }

  const viewStop = (kind: HomeView) => 'home-views:' + homeViews.findIndex(({ value }) => value === kind);
  function toggle(list: Collection, id: string) {
    setLibrary((current) => {
      const values = current[list];
      return { ...current, [list]: values.includes(id) ? values.filter((entry) => entry !== id) : [...values, id] };
    });
  }

  function favorite(id: string, label: string) {
    const saved = library.favorites.includes(id);
    const save = (next: boolean) => setLibrary(current => ({ ...current, favorites: next ?
      current.favorites.includes(id) ? current.favorites : [...current.favorites, id] : current.favorites.filter(value => value !== id) }));
    save(!saved);
    toast(ui(saved ? 'Removed from favorites' : 'Added to favorites'), {
      id: `favorite-${id}`,
      description: label,
      action: tv ? undefined : { label: ui('Undo'), onAction: () => save(saved) },
    });
  }

  function recordingFor(item: Programme): PlayerRecording | undefined {
    const source = geetaSource(item);
    const request = pilot?.record;
    const channel = dvrChannel(item);
    if (recordingAllowed === false || item.kind !== 'live' || !source || !channel || !request) return;
    return { channel, request, saved(status) {
      if (!status.programme || status.state === 'unavailable') return;
      const recorded = { ...item, source: { ...source, programmeId: status.programme } };
      updateRecording(recorded, status.state === 'idle' ? undefined : status.state);
    } };
  }

  function playConnected(item: Programme, resume: boolean, autoCaptionLanguage?: string) {
    if (item.channelUnavailable) return;
    playbackScroll.current = window.scrollY;
    const attempt = ++playbackAttempt.current;
    const address = location.href;
    const full = fullSource(item);
    const episode = geetaSource(item)?.episode;
    if (full?.kind === 'series') {
      void fullEpisodes(full.id, undefined, contentLanguage).then((episodes) => {
        if (attempt !== playbackAttempt.current || address !== location.href) return;
        const viewed = resume ? fullViewing(full, profile) : undefined;
        const first = episodes.find(episode => episode.id === viewed?.episode) ?? episodes.find(({ season }) => season > 0) ?? episodes[0];
        if (!first) throw new Error('No playable episodes');
        playConnected(indexEpisode(item, first), resume);
      }).catch(showPlaybackError);
    } else if (full) {
      const metadata = geetaSource(item);
      const subtitleIdentity = full.kind === 'movies' || full.kind === 'episodes' && episode ? {
        title: episode?.seriesTitle || item.title, imdb: metadata?.imdb, tmdb: metadata?.tmdb, year: metadata?.year,
        season: episode?.season, episode: episode?.number,
      } : undefined;
      const recording = recordingFor(item);
      const series = full.kind === 'episodes' ? full.series : undefined;
      const nextEpisode = episodeAutoplay && series && episode && metadata ? async (signal: AbortSignal) => {
        const episodes = await fullEpisodes(series, signal, contentLanguage);
        const next = episodes.filter(entry => entry.season > 0 && (entry.season > episode.season ||
          entry.season === episode.season && entry.episode > episode.number))
          .sort((left, right) => left.season - right.season || left.episode - right.episode)[0];
        if (!next) return;
        const show: GeetaProgramme = { ...item, title: episode.seriesTitle || item.title,
          source: { ...metadata, full: { kind: 'series', id: series } } };
        return (language?: string) => {
          if (attempt === playbackAttempt.current && address === location.href) playConnected(indexEpisode(show, next), false, language);
        };
      } : undefined;
      setFullPlaying({ source: full, title: episode?.seriesTitle || item.title, episode: episode && playerEpisode(episode), subtitleIdentity, resume, recording, nextEpisode, autoCaptionLanguage });
      const station = item.channel || item.title;
      const legacy = full.kind === 'live' ? connected.find((entry) => entry.kind === 'live' && entry.channel && sameLegacyStation(entry.channel, station)) : undefined;
      if (!recording && legacy?.channel) {
        void fullLiveSource(legacy.channel).then((match) => {
          if (match?.id !== full.id || attempt !== playbackAttempt.current) return;
          setFullPlaying((current) => current?.source === full ? { ...current, recording: recordingFor(legacy) } : current);
        }).catch(() => {});
      }
    }
    else if (pilot) {
      const legacyPlay = () => pilot.play(item.kind === 'live' ? geetaSource(item)?.channelId ?? item.id : item.id, item.kind, resume, item.title,
        episode && playerEpisode(episode));
      if (fullEnabled && item.kind === 'live') {
        void fullLiveSource(item.channel || item.title).catch(() => undefined).then((source) => {
          if (attempt !== playbackAttempt.current || address !== location.href) return;
          if (source) setFullPlaying({ source, title: item.title, resume, recording: recordingFor(item) });
          else return legacyPlay();
        }).catch(showPlaybackError);
      } else void legacyPlay().catch(showPlaybackError);
    }
  }

  const fullEpisodeItems = episodeLookup && relatedEpisodes?.target === episodeLookup.id ? relatedEpisodes.items : [];
  const viewing = useMemo(() => fullViewingSnapshot(profile), [profile, viewingRevision, fullTitles]);
  const [viewedTitles, setViewedTitles] = useState<{ key: string; items: Map<string, Programme> }>();
  const [jellyfinResume, setJellyfinResume] = useState<{ key: string; items: Programme[] }>();
  const viewingKey = `${profile ?? ''}:${contentLanguage}`;
  const recentIds = useMemo(() => new Set(viewing.recent.map(({ id }) => id)), [viewing]);
  const resumeLookup = useRef(viewedTitles);
  resumeLookup.current = viewedTitles;
  useEffect(() => {
    if (!pilot || !profile || page !== 'home') return;
    let active = true;
    void geetaResume(pilot, contentLanguage).then(items => {
      if (active) startTransition(() => setJellyfinResume({ key: viewingKey, items }));
    }).catch(() => {});
    return () => { active = false; };
  }, [pilot, profile, page, viewingKey, viewingRevision, contentLanguage]);
  useEffect(() => {
    if (!fullEnabled || page !== 'home' || !profile) return;
    const abort = new AbortController();
    const available = new Map((resumeLookup.current?.key === viewingKey ? [...resumeLookup.current.items] : [])
      .filter(([id]) => recentIds.has(id)));
    for (const item of fullTitles) {
      const source = fullSource(item);
      const id = source && `${source.kind}:${source.id}`;
      if (id && recentIds.has(id)) available.set(id, item);
    }
    const missing = [...recentIds].filter(id => !available.has(id));
    setViewedTitles({ key: viewingKey, items: new Map(available) });
    void (async () => {
      for (let start = 0; start < missing.length && !abort.signal.aborted; start += 4) {
        const batch = await Promise.allSettled(missing.slice(start, start + 4).map(async id => {
          const item = await fullCatalogueTitle(id, contentLanguage, abort.signal);
          return [id, item] as const;
        }));
        for (const outcome of batch) if (outcome.status === 'fulfilled') available.set(...outcome.value);
        if (!abort.signal.aborted) {
          const items = new Map(available);
          startTransition(() => setViewedTitles({ key: viewingKey, items }));
        }
      }
    })();
    return () => abort.abort();
  }, [fullEnabled, page, profile, fullTitles, recentIds, viewingKey, contentLanguage]);
  const recent = useRecentSearches(profile);
  const programmeResults = page === 'search' && programmeMatches?.query === searchText ? programmeMatches.items : undefined;
  const remoteResults = page === 'search' && remoteMatches &&
    normalizeSearch(searchText.trim()).startsWith(normalizeSearch(remoteMatches.query.trim())) ? remoteMatches.items : undefined;
  const titles = useMemo(() => {
    const resumed = viewedTitles?.key === viewingKey ? [...viewedTitles.items.values()] : [];
    const nativeResume = jellyfinResume?.key === viewingKey ? jellyfinResume.items : [];
    const indexed = [...(remoteResults ?? []), ...fullTitles, ...trending, ...resumed];
    const channelWithAiring = new Set(fullAirings.filter(item => item.kind === 'live').map(item => fullSource(item)?.id));
    const exactNames = new Set(indexed.map(item => `${item.kind}:${item.title.toLocaleLowerCase()}`));
    const mappedLegacy = new Set(numbered.filter(item => fullSource(item)).map(item => item.channel ?? item.title));
    const legacy = connected.filter(item => item.id === title || !['movies', 'series'].includes(item.kind) ||
      !exactNames.has(`${item.kind}:${item.title.toLocaleLowerCase()}`)).filter(item => item.id === title || item.kind !== 'live' ||
        ![...mappedLegacy].some(name => item.channel && sameLegacyStation(item.channel, name)));
    const guideChannels = page === 'guide' || page === 'search' ? numbered : [];
    const stations = [...numbered, ...indexed.filter(item => item.kind === 'live')];
    return [...new Map([...legacy, ...indexed.filter(item => item.kind !== 'live' || !channelWithAiring.has(fullSource(item)?.id)), ...fullAirings, ...(programmeResults ?? []), ...guideChannels, ...nativeResume]
      .map(item => [item.id, identifyNativeStation(item, stations)])).values()].map(item => {
      const indexedSource = fullSource(item);
      const source = geetaSource(item);
      const activity = indexedSource && viewing.lookup(indexedSource);
      if (!source || !activity) return item;
      const duration = activity.duration || (item.kind === 'movies' ? indexedSource.runtime : 0);
      return { ...item, source: { ...source, lastPlayed: activity.watchedAt, position: activity.position / 60,
        remainingSeconds: duration ? duration - activity.position : undefined,
        played: Boolean(duration && activity.position >= duration * .95) } };
    });
  }, [connected, fullTitles, fullAirings, remoteResults, trending, numbered, page, title, viewing, viewingKey, viewedTitles, jellyfinResume, programmeResults]);
  const waiting = catalogueLoading || fullLoading;
  const consolidateCards = useMemo(() => {
    let grouped: ReturnType<typeof editionCards> | undefined;
    return (items: Programme[]) => items.length ? (grouped ??= editionCards(titles, contentLanguage))(items) : items;
  }, [titles, contentLanguage]);
  const discovery = useMemo(() => page === 'home' && pilotRequested && titles.length ? curatedShelves(view, titles) : [], [page, view, titles]);
  const featuredTitles = useMemo(() => {
    if (page !== 'home' || !pilotRequested) return [];
    const groups = [titles.filter(item => item.kind === 'live'), titles.filter(item => item.kind === 'movies'), rowFor('series', titles).items];
    return Array.from({ length: 3 }, (_, index) => groups.flatMap(group => group.slice(index, index + 1))).flat().slice(0, contract.home.items);
  }, [page, pilotRequested, titles]);
  const homeWaiting = waiting && !discovery.length;
  useEffect(() => {
    if (!discovery.length || homeStartupReported) return;
    homeStartupReported = true;
    requestAnimationFrame(() => reportStartup?.('first Home title'));
  }, [discovery.length]);

  return <GlassFinishContext.Provider value={finish}><NeutralGlass.Provider value={true}><div ref={inputSurface} className="premiere-comparison revised-premiere interaction-preview" data-nav="rail" data-tile="wide" data-composition="split" data-page={page} data-tv={tv} data-pointer-input={pointerInput || undefined} data-home-hero={page === 'home' && !title}
    style={{ '--tile-focus-scale': contract.cards.focusScale, '--tile-rest': contract.cards.restScale, '--tile-max-width': `${contract.cards.maxRestingWidthPx}px` } as CSSProperties} onFocusCapture={(event) => {
      if (event.target.closest('main')) lastContentFocus.current = focusKey(event.target) || undefined;
    }}>
    {fullPlaying && <FullPlayer key={`${fullPlaying.source.kind}-${fullPlaying.source.id}`} {...fullPlaying} profile={profile} exit={() => {
      playbackAttempt.current++;
      setFullPlaying(undefined);
      setViewingRevision((revision) => revision + 1);
      requestAnimationFrame(() => {
        window.scrollTo({ top: playbackScroll.current, behavior: 'instant' });
        focusOn(lastContentFocus.current ?? 'watch', false);
      });
    }} />}
    <div inert={Boolean(fullPlaying)} hidden={Boolean(fullPlaying)} className="interaction-under-player">
    <Premiere extension={{
      catalogue: pilotRequested ? titles : undefined,
      launchPlayback: pilotRequested ? playConnected : undefined,
      header: <Rail page={page} route={route} close={() => pilot ? pilot.close() : exitPreview(entry.current)} mobile={mobile} tv={tv} />,
      page: ({ items, show, play }) => {
        const available = pilotRequested ? items : [...items, ...homeFixtures];
        if (catalogueLoading && title) return <LoadingContent label="Loading title details" variant="details" />;
        if (catalogueLoading && page === 'guide') return <LoadingContent label="Loading TV guide" />;
        if (page === 'home') {
          const shelves = pilotRequested && !homeWaiting ? discovery :
            (pilotRequested ? loadingRows : homeRows)[view].map((id) => ({ id, ...rowFor(id, available) }));
          return <div className="premiere-home-content">
            <Featured picks={pilotRequested ? featuredTitles : recommendationsFor(available)}
              loading={waiting && !available.length} tileActive={Boolean(active)} blocked={Boolean(title || playing || fullPlaying)} sound={sound} show={show} play={play} />
            <div className="home-shelf-picker">
              <div className="home-tab-control" style={{ '--active-tab': homeViews.findIndex(({ value }) => value === view) } as CSSProperties}>
                <span className="home-tab-indicator" aria-hidden="true" onTransitionStart={(event) => {
                  if (event.propertyName === 'translate') event.currentTarget.animate([
                    { scale: '1 1' }, { scale: '1.10 1', offset: .42 }, { scale: '1 1' },
                  ], { duration: 420, easing: 'cubic-bezier(.2,.78,.3,1)' });
                }} />
                <Tabs id="home-views" title={ui("Home views")} options={homeViews} value={view} pick={(next) => {
                  if (next !== view) visit({ page: 'home', view: next }, viewStop(next), true, viewStop(view), window.scrollY);
                }} />
              </div>
            </div>
            <div className="home-view-content" data-home-view={view}>
              {shelves.map(({ id, label, items }, index) => renderShelf(id, ui(label), items, homeWaiting, play, index > 1 && !pendingFocus.current?.key.startsWith('tile-')))}
              {pilotRequested && !homeWaiting && !shelves.length && <EmptyState />}
            </div>
          </div>;
        }
        const stationNumber = page === 'search' ? searchIntent(searchText).stationNumber : undefined;
        const exactChannels = stationNumber ? numbered.filter(item => item.stationNumber === stationNumber) : [];
        if (page === 'search') return <InstantSearch items={exactChannels.length ? exactChannels : available} open={open} query={searchText}
          initialQuery={searchDraft.current} rememberDraft={value => { searchDraft.current = value; searchEditedAt.current = performance.now(); }} change={setSearchText}
          remote={fullEnabled || Boolean(pilot?.searchProgrammes)}
          tv={tvEnabled && !mobile} pending={waiting && !available.length || searchPending}
          backAction={searchBack}
          verifiedProgrammes={programmeResults} consolidate={consolidateCards}
          renderShelf={(id, label, items, loading = false) => renderShelf(id, label, items, loading, play, false, true)}
          renderRecent={items => <section className="shelf" data-section="search-recent" aria-labelledby="search-recent-heading">
            <div className="shelf-heading"><h2 id="search-recent-heading">{ui('Recent searches')}</h2></div>
            <div className="shelf-grid" data-media-grid="" data-search-recent-grid="" data-centered-media-grid="">
              {consolidateCards(items).map((item, index) => tile(item, play, 'search-recent', true, index >= 12))}
            </div>
          </section>}
          recent={recent.items.map(saved => available.find(({ id }) => id === saved.id) ?? saved)} />;
        if (page === 'guide') {
          if (guideTrial) return <TVGuideTrial direction={guideTrial} tv={tvEnabled && !mobile} show={show} play={play} />;
          const listedStreams = new Set(numbered.flatMap(item => fullSource(item)?.id ?? []));
          const listedNumbers = new Set(numbered.map(item => item.stationNumber));
          const listedNames = new Set(numbered.map(item => (item.channel ?? item.title).toLocaleLowerCase()));
          const additions = items.filter(item => !listedStreams.has(fullSource(item)?.id ?? '') &&
            !listedNumbers.has(item.stationNumber ?? geetaSource(item)?.stationNumber ?? '') &&
            (item.stationNumber || !listedNames.has((item.channel ?? item.title).toLocaleLowerCase())));
          return <>
            <Guide items={numbered.some(item => item.id.startsWith('lineup-station-')) ? numbered : [...numbered, ...additions]} show={show} connected={pilotRequested} />
            {lineupMore && <Action id="guide-more-channels" disabled={lineupLoading} run={() => {
              const controller = new AbortController();
              setLineupLoading(true);
              void fullLineup(contentLanguage, controller.signal, undefined, lineup.length).then(items => {
                if (region !== guideRegion()) return;
                setLineup(current => [...current, ...items.filter(item => !current.some(saved => saved.id === item.id))]);
                setLineupMore(items.length === 120);
              }).catch(() => {}).finally(() => setLineupLoading(false));
            }}>{ui('More channels')}</Action>}
          </>;
        }
        if (page === 'you') {
          const selected = new Set(library.favorites);
          const grouped = new Set<string>();
          const episodes = library.favorites.filter((id) => id.startsWith('episode:')).map((id) => id.split(':')[1]);
          const displayedLibrary = { ...library, favorites: available.filter((item) => {
            if (selected.has(titleFavoriteKey(item)) || selected.has(item.id) || episodes.includes(item.id) ||
              item.kind === 'live' && selected.has(`channel:${item.channel}`)) return true;
            const series = seriesFavoriteKey(item);
            if (item.kind !== 'series' || !selected.has(series) || grouped.has(series)) return false;
            grouped.add(series);
            return true;
          }).map(({ id }) => id) };
          const recordingItems = Object.values(recordings).filter(({ state }) => !pilotRequested || state !== 'saved')
            .map(({ item }) => ({ ...item, id: pilot ? recordingKey(item) : item.id }));
          return <You items={available} show={show} library={displayedLibrary} collection={collection} pick={setCollection}
            recordings={[...recordingItems, ...(completedRecordings ?? [])]} search={() => route('search')}
            loading={catalogueLoading || pilot && collection === 'recordings' && !completedRecordings ?
              <LoadingTiles label={collection === 'recordings' ? 'Loading recordings' : 'Loading your library'} layout="centered" /> : undefined}
            renderCard={(item) => tile(item, play)} />;
        }
        return <section className="interaction-settings">
          <h1>{ui("Settings")}</h1>
          <Tabs id="settings-panes" title="Settings sections" options={settingsPanes} value={settingsPane} pick={setSettingsPane} />
          {settingsPane === 'settings' && <section className="settings-pane" aria-label={ui('Settings')}>
          <div className="interaction-setting">
            <div><h2>{ui("TV mode")}</h2><p>{ui("Hide card actions and shelf scrollbars for TV viewing.")}</p></div>
            <Tabs id="tv-mode" title={ui("TV mode")} options={tvOptions} value={tvEnabled ? 'on' : 'off'} pick={(mode) => {
              if ((mode === 'on') !== tvEnabled) setPointerInput(false);
              setTvPreference(mode === 'on');
              rememberPreference(tvStorageKey, mode === 'on');
            }} />
          </div>
          <div className="interaction-setting">
            <div><h2>{ui("Preview sound")}</h2><p>{ui("Play previews with sound on supported devices.")}</p></div>
            <Tabs id="preview-audio" title={ui("Preview sound")} options={tvOptions} value={sound ? 'on' : 'off'} pick={(mode) => {
              setSound(mode === 'on');
              rememberPreference(storageKey, mode === 'on');
            }} />
          </div>
          <div className="interaction-setting">
            <div><h2>{ui("Autoplay from details")}</h2><p>{ui("Play available trailers and live previews in the details window.")}</p></div>
            <Tabs id="details-autoplay" title={ui("Autoplay from details")} options={tvOptions} value={detailsAutoplay ? 'on' : 'off'} pick={(mode) => {
              setDetailsAutoplay(mode === 'on');
              rememberPreference(autoplayStorageKey, mode === 'on');
            }} />
          </div>
          <div className="interaction-setting">
            <div><h2>{ui('Autoplay next episode')}</h2><p>{ui('Start the next episode when the current one ends.')}</p></div>
            <Tabs id="episode-autoplay" title={ui('Autoplay next episode')} options={tvOptions} value={episodeAutoplay ? 'on' : 'off'} pick={(mode) => {
              setEpisodeAutoplay(mode === 'on');
              rememberPreference(episodeAutoplayStorageKey, mode === 'on');
            }} />
          </div>
          {pilot?.recordingAllowed && <div className="interaction-setting">
            <div><h2>{ui('Recording')}</h2></div>
            {recordingAllowed === true ? <GlassButton asChild pull={false} className="trial-action recording-control">
              <span role="status">{ui('Enabled')}</span>
            </GlassButton> : recordingAllowed === false ? <GlassPopover>
              <GlassPopoverTrigger data-stop="recording-disabled" className="trial-action recording-control">{ui('Disabled')}</GlassPopoverTrigger>
              <GlassPopoverContent className="record-confirm recording-permission-popover" over="center" align={mobile ? 'start' : 'end'} aria-label={ui('Recording')}>
                <GlassPopoverDescription>{ui('Your Jellyfin account cannot manage Live TV recordings.')}</GlassPopoverDescription>
              </GlassPopoverContent>
            </GlassPopover> : <span role="status">{ui(recordingAllowed === 'unavailable' ? 'Unavailable' : 'Checking permissions…')}</span>}
          </div>}
          <div className="interaction-setting">
            <div><h2>{ui('App language')}</h2><p>{ui("Show titles and descriptions in this language when available.")}</p></div>
            <GlassDropdownMenu>
              <GlassDropdownMenuTrigger data-stop="content-language" className="trial-action detail-dropdown-trigger"
                aria-label={`${ui('App language')}, ${contentLanguages[contentLanguage]}`}>{contentLanguages[contentLanguage]}</GlassDropdownMenuTrigger>
              <GlassDropdownMenuContent aria-label={ui('App language')}>
                {Object.entries(contentLanguages).map(([code, label]) => <GlassDropdownMenuItem key={code} lang={code}
                  aria-current={code === contentLanguage || undefined} onSelect={() => {
                    applyUiLanguage(code);
                    setContentLanguage(code as ContentLanguage);
                    try { localStorage.setItem(contentLanguageKey, code); } catch {}
                  }}>{label}</GlassDropdownMenuItem>)}
              </GlassDropdownMenuContent>
            </GlassDropdownMenu>
          </div>
          {fullEnabled && <div className="interaction-setting">
            <div><h2>{ui('Guide location')}</h2><p>{ui('Choose the channel numbering used in the TV guide.')}</p></div>
            <GlassDropdownMenu>
              <GlassDropdownMenuTrigger data-stop="guide-region" className="trial-action detail-dropdown-trigger"
                aria-label={`${ui('Guide location')}, ${ui(guideRegions[region])}`}>{ui(guideRegions[region])}</GlassDropdownMenuTrigger>
              <GlassDropdownMenuContent aria-label={ui('Guide location')}>
                {Object.entries(guideRegions).map(([code, label]) => <GlassDropdownMenuItem key={code} aria-current={code === region || undefined}
                  onSelect={() => {
                    saveGuideRegion(code as GuideRegion);
                    setLineup([]);
                    setLineupMore(false);
                    setRegion(code as GuideRegion);
                  }}>{ui(label)}</GlassDropdownMenuItem>)}
              </GlassDropdownMenuContent>
            </GlassDropdownMenu>
          </div>}
          </section>}
          {settingsPane === 'visual' && <section className="settings-pane" aria-label={ui('Visual')}>
            <div className="interaction-setting">
              <div><h2>{ui('Glass style')}</h2><p>{ui('Choose the finish for Liquid Glass controls and surfaces.')}</p></div>
              <Tabs id="glass-finish" title={ui('Glass style')} options={glassFinishes} value={finish} pick={next => {
                setGlassFinish(next);
                setFinish(next);
              }} />
            </div>
          </section>}
          {settingsPane === 'status' && <section className="settings-pane" aria-label={ui('Status')}><BackfillStatus connected={fullEnabled} /></section>}
          {settingsPane === 'about' && <section className="settings-pane" aria-label={ui('About')}><div className="interaction-setting"><div>
            <h2>IntroDB</h2><p>Contains data from <a href="https://introdb.app/">IntroDB</a>, available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>
            <h2>TMDB</h2><p>{ui('This product uses the TMDB API but is not endorsed or certified by TMDB.')}</p>
            <p><a href="https://www.themoviedb.org/" data-stop="tmdb-site" target="_blank" rel="noreferrer">The Movie Database</a>{' · '}
              <a href="https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg" data-stop="tmdb-logo-license" target="_blank" rel="noreferrer">TMDb logo by Travis Bell, CC BY-SA 4.0</a></p></div></div></section>}
        </section>;
      },
      metadata: (item) => <Metadata item={item} />,
      programme: { id: preferredDetail?.id ?? title, extra: pilotRequested ? [...(preferredDetail ? [preferredDetail] : []), ...scheduleItems.filter(item => item.id !== preferredDetail?.id), ...fullEpisodeItems, ...(completedRecordings ?? [])] : guideTrial ? [...homeFixtures, ...guideTrialItems] : guidePrototype ? [...homeFixtures, ...guideSample] : homeFixtures,
        show: open, render: ({ item, items, watch, restart }) => {
        if (detailLoading) return <LoadingContent label="Loading title details" variant="details" />;
        const file = detailsAutoplay && !playing && previewSource(item);
        const download = !pilot && canDownload(item) && previewSource(item);
        const completed = completedRecordings?.some(entry => entry.id === item.id);
        return <ProgrammeDetails key={item.id} item={item} items={items} editions={detailEditions} watch={watch} restart={restart} frosted={finish === 'frosted'}
          show={related => open(related, undefined, related.kind === 'live' || related.kind === 'replay')}
          selectEdition={version => watch(undefined, version)} layout={detailLayout}
          favorites={library.favorites} favorite={favorite}
          loadSchedule={pilot || fullEnabled ? loadSchedule : undefined}
          playRelated={(entry, fromBeginning) => playConnected(entry, !fromBeginning)}
          relatedLoading={Boolean(episodeLookup && relatedEpisodes?.target !== episodeLookup.id)}
          preview={detailsAutoplay && !playing && !fullPlaying && pilot && !fullSource(item) ? <DetailsPreview item={item} pilot={pilot} /> : file ?
            <span className="picture programme-page-art details-preview-frame"><Picture item={item} />
              <Clip file={file} sound controls className="details-preview-video" /></span> : undefined}
          recording={completed ? 'saved' : recordings[recordingKey(item)]?.state}
          record={(state) => updateRecording(item, state)} onRecordingStatus={updateRecording}
          deleteRecording={pilot?.deleteRecording && (completed || dvrChannel(item)) ? async (id) => {
            await pilot.deleteRecording!(id);
            updateRecording(item, undefined);
            setCompletedRecordings(await geetaRecordings(pilot));
            if (completed) history.back();
          } : undefined}
          recordingEnabled={recordingAllowed !== false} recordingChannel={dvrChannel(item)}
          recordRequest={recordingAllowed !== false && (dvrChannel(item) || !fullSource(item)) ? pilot?.record : undefined}
          recordError={() => toast(ui('Recording couldn’t be updated'))}
          actions={(hasEpisode, displayed) => {
            const channel = displayed.channel && (geetaSource(displayed)?.start || geetaSource(displayed)?.programmeId || displayed.channel !== displayed.title)
              ? `channel:${displayed.channel}` : undefined;
            const saved = channel && library.favorites.includes(channel);
            const saveKey = displayed.kind === 'series' ? seriesFavoriteKey(displayed) : titleFavoriteKey(displayed);
            const savedTitle = library.favorites.includes(saveKey);
            return <>
            <GlassDropdownMenuItem data-stop="save-favorite" onSelect={() => favorite(saveKey, displayed.title)}>{ui(hasEpisode ?
              savedTitle ? 'Remove series from favorites' : 'Add series to favorites' :
              channel ? savedTitle ? 'Remove program from favorites' : 'Add program to favorites' :
                savedTitle ? 'Remove from favorites' : 'Add to favorites')}</GlassDropdownMenuItem>
            {channel && <GlassDropdownMenuItem data-stop="save-channel" onSelect={() => favorite(channel, displayed.channel!)}>{ui(saved ? 'Remove channel from favorites' : 'Add channel to favorites')}</GlassDropdownMenuItem>}
            {download && <GlassDropdownMenuItem data-stop="save-download" onSelect={() => {
              const link = document.createElement('a');
              link.href = `media/${download}.webm`;
              link.download = `${item.title}.webm`;
              link.click();
              if (!library.downloads.includes(item.id)) toggle('downloads', item.id);
            }}>{ui("Download")}</GlassDropdownMenuItem>}</>;
          }} />;
      } },
      moveFocus: (key, active) => moveRecommendationFocus(key, active, searchBack.current ?? undefined),
      leftRailHome: 'nav-home',
      railExitFocus: () => lastContentFocus.current,
      onPlaybackChange: setPlaying,
      inlinePlayback: true,
      playbackArtwork: (item) => {
        const file = previewSource(item);
        return file && <span className="picture playback-fixture-frame">
          <Picture item={item} /><Clip key={item.id} file={file} sound controls className="playback-fixture" />
        </span>;
      },
      remote: (key) => {
        if (page === 'settings' && settingsPane === 'status') {
          const active = document.activeElement;
          if (active instanceof HTMLButtonElement && active.matches('[data-stop^="settings-status-"][aria-expanded="true"]')) {
            if (key === 'ArrowDown') return focusOn('settings-job-report');
            if (key === 'Escape') { active.click(); return true; }
          }
          if (active instanceof HTMLElement && active.dataset.stop === 'settings-job-report') {
            const trigger = document.querySelector<HTMLButtonElement>('[data-stop^="settings-status-"][aria-expanded="true"]');
            if (trigger && key === 'Escape') {
              trigger.focus();
              trigger.click();
              return true;
            }
            if (trigger && key === 'ArrowUp' && active.scrollTop === 0) {
              trigger.focus();
              return true;
            }
            if (key === 'ArrowDown' || key === 'ArrowUp') {
              active.scrollBy(0, key === 'ArrowDown' ? 64 : -64);
              return true;
            }
          }
        }
        const destination = backKeys[key as keyof typeof backKeys];
        if (destination) { route(destination); return true; }
        if (page === 'home' && !title && (key === 'ChannelUp' || key === 'ChannelDown')) {
          const focused = document.activeElement;
          const shelf = focused?.closest('[data-kind="live"]')?.closest('.shelf');
          const cards = [...(shelf ?? document).querySelectorAll('[data-kind="live"] [data-stop^="tile-"]')];
          const index = cards.indexOf(focused!);
          const step = key === 'ChannelUp' ? 1 : -1;
          const next = index < 0 ? cards[0] : cards[(index + step + cards.length) % cards.length];
          return focusOn(focusKey(next));
        }
        if (key === 'Info' && document.activeElement?.matches('[data-stop^="tile-"]')) {
          (document.activeElement as HTMLElement).click();
          return true;
        }
        if (key === 'MediaPlay' || key === 'MediaPlayPause') {
          const target = document.querySelector<HTMLButtonElement>(title ? '[data-stop="watch"]' : '#main [data-stop="feature-watch"]');
          if (target && !target.disabled) { target.click(); return true; }
        }
        return false;
      },
      back,
      initial: navigationStop(page),
      pageFocus: title ? routeFocus(current) : page === 'settings' ? 'settings-panes:' + settingsPanes.findIndex(({ value }) => value === settingsPane) : pageStops[page],
      sideNavigation: true,
    }} /></div>
  </div></NeutralGlass.Provider></GlassFinishContext.Provider>;
}

applyUiLanguage(storedContentLanguage());
initGlassFinish();
const playerParams = new URLSearchParams(location.search);
const playerLab = playerParams.get('playerLab');
const versionLab = playerParams.get('versionsLab');
const previewHome = location.pathname + '?page=home&nav=rail&tile=wide&layout=split&preview=1';
const connectedPlayer = playerParams.has('immersePlayer') ? geetaPilot()?.player?.() : undefined;
if (connectedPlayer) document.documentElement.classList.add('immerse-playing');
const hasGlassEngine = initializeGlassRenderer();
const reportStartup = (() => {
  try {
    return (window.parent as Window & { immerseStartupTrace?: (phase: string) => void }).immerseStartupTrace;
  } catch {}
})();
let homeStartupReported = false;
if (reportStartup) {
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  const styles = resources.filter(item => new URL(item.name).pathname.endsWith('.css'));
  reportStartup(`app script ready, ${styles.length} styles, last style at ${Math.round(Math.max(0, ...styles.map(item => item.responseEnd)))} ms`);
}
createRoot(document.getElementById('app')!).render(<>
  <GlassToaster />
  {connectedPlayer ? <ConnectedPlayer player={connectedPlayer} /> :
    playerLab ? <PlayerLab initial={playerLab} /> :
      versionLab ? <VersionLab initial={versionLab} home={previewHome} /> :
        playerParams.has('watchGlassLab') ? <WatchGlassLab home={previewHome} /> :
          playerParams.has('frostLab') ? <FrostLab home={previewHome} /> :
            playerParams.has('fullCatalogue') ? <FullCatalogue /> :
              lineupView && !pilotRequested ? <GlassFinishContext.Provider value={readGlassFinish()}><NeutralGlass.Provider value={true}>
                <LineupLab initial={lineupView} rail={(mobile, tv) => <Rail page="guide" mobile={mobile} tv={tv}
                  route={page => location.assign(pageUrl({ page }))} close={() => location.assign(previewHome)} />} />
              </NeutralGlass.Provider></GlassFinishContext.Provider> : <App />}
</>);
