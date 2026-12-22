import { ui, uiMessage } from '../../src/prototypes/shared-homepages/ui-language';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { TitleArt as Picture } from './title-art';
import { Action, Signal, Tabs } from '../../src/prototypes/shared-homepages/components';
import { ScheduleDayPicker, ScheduleDropdown as Dropdown } from './schedule-day-picker';
import { GlassBadge, GlassDropdownMenuItem, GlassPopover, GlassPopoverClose, GlassPopoverContent, GlassPopoverTitle, GlassPopoverTrigger } from '../../src/ui/liquid-glass';
import { versionOptionLabel } from './version-picker';
import { versionLabels } from './media-editions';
import { heightForSource } from './observed-resolution';
import { NavigationIcon } from './navigation-icons';
import { labels } from '../../src/prototypes/shared-homepages/catalogue';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { episodeLabel, formatDuration, mediaFacts, viewingFor } from './home-catalogue';
import { geetaSource } from './geeta-catalogue';
import type { GeetaProgramme, GeetaRecord, GeetaRecording } from './geeta-catalogue';
import { useRecording } from './recording';
import { cachedFilmCollection, detailRatings, episodeDescriptions, fullFilmCollection } from './full-media';
import type { EpisodeMetadata } from './full-media';
import type { PlaybackCaption } from '../../src/prototypes/premiere/app';
import { ScrollingText } from './scrolling-text';
import { guideClock, guidePrototype, guideSample } from './guide-prototypes';
import { LoadingContent, Skeleton } from './loading-skeleton';
import { brandChannelLogo } from './channel-logo';

type Episode = { season: number; number: number; title: string; runtime: number; synopsis: string; watched?: boolean; item?: Programme };
type Profile = { year: number; age: string; genre: string; rating?: string; cast?: string; episodes?: Episode[] };
const profiles: Readonly<Partial<Record<string, Profile>>> = {
  coast: { year: 2026, age: 'PG', genre: 'Nature documentary', cast: 'Amina Reed, narrator' },
  jazz: { year: 2025, age: 'PG', genre: 'Music documentary', cast: 'The Room Tone Trio', rating: '7.8 / 10' },
  local: { year: 2025, age: '12', genre: 'Drama', cast: 'Maya Ellis, Rowan Shah, Imani Cole', rating: '8.1 / 10' },
  'last-screening': { year: 2026, age: 'PG', genre: 'Drama', cast: 'Maya Ellis, Rowan Shah' },
  'night-ferry': { year: 2026, age: 'PG', genre: 'Documentary', episodes: [
    { season: 1, number: 1, title: 'Last Departure', runtime: 43, synopsis: 'The crew prepares for the winter timetable.', watched: true },
    { season: 1, number: 2, title: 'The Crossing', runtime: 47, synopsis: 'Rising winds change the plan for the overnight crossing.' },
    { season: 1, number: 3, title: 'First Light', runtime: 45, synopsis: 'The first boat of the morning carries supplies to the islands.' },
  ] },
  summit: { year: 2025, age: '12', genre: 'Documentary', cast: 'Ari Sethi, Morgan Price', rating: '8.4 / 10', episodes: [
    { season: 1, number: 1, title: 'The Road Up', runtime: 46, synopsis: 'The crew brings the last supplies up before the access road closes.', watched: true },
    { season: 1, number: 2, title: 'Winter Station', runtime: 49, synopsis: 'A storm cuts the team off from the valley on the first night of winter.' },
    { season: 1, number: 3, title: 'A Clear Night', runtime: 44, synopsis: 'A break in the weather gives the observatory one last chance to collect its readings.' },
    { season: 1, number: 4, title: 'The Way Down', runtime: 47, synopsis: 'The crew tests the access road as the first signs of spring reach the ridge.' },
    { season: 2, number: 1, title: 'Early Snow', runtime: 48, synopsis: 'The team returns with a new instrument and a shorter window to install it.' },
    { season: 2, number: 2, title: 'Across the Ridge', runtime: 45, synopsis: 'A second team sets up on a neighbouring peak before the next front arrives.' },
  ] },
};

export const detailLayouts = ['split', 'cinema', 'watch-next', 'poster', 'editorial', 'tabs'] as const;
export type RecordingState = 'scheduled' | 'starting' | 'recording' | 'finishing' | 'saved';
export const favouriteEpisodeKey = (series: string, season: number, number: number) => `episode:${series}:${season}:${number}`;
type DetailLayout = (typeof detailLayouts)[number];
type DetailPanel = 'episodes' | 'about' | 'schedule';
const dayKey = (timestamp: number) => new Date(timestamp).toDateString();
function precedingDay(timestamp: number) {
  const date = new Date(timestamp);
  return date.setDate(date.getDate() - 1);
}

function ChannelMark({ initials, tone, logos }: { initials: string; tone?: string; logos: (string | undefined)[] }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const image = logos.find(url => url && !failed.includes(url));
  return <span className="channel-mark" aria-hidden="true" data-logo={loaded} style={loaded ? undefined : { backgroundColor: tone }}>
    <span>{initials}</span>
    {image && <img key={image} src={image} width="48" height="48" alt="" onLoad={() => setLoaded(true)}
      onError={() => setFailed(previous => [...previous, image])} />}
  </span>;
}

export function ChannelLine({ item }: { item: Programme }) {
  const { station } = mediaFacts(item);
  if (!item.channel || (item.kind !== 'live' && item.kind !== 'replay')) return null;
  const logo = item.channelLogo ?? station?.logo;
  const logos = [logo, item.channelLogoFallback, brandChannelLogo(item.channel)];
  return <span className="tile-source">
    <ChannelMark key={JSON.stringify(logos)} logos={logos} tone={station?.tone}
      initials={station?.mark ?? item.channel.split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('')} />
    <ScrollingText className="tile-channel">{[item.stationNumber, item.channel].filter(Boolean).join(' · ')}</ScrollingText>
    {item.kind === 'live' && !item.channelUnavailable && <span className="tile-live"><Signal /></span>}
  </span>;
}

function Facts({ heading, entries }: { heading: string; entries: [string, string | undefined][] }) {
  const available = entries.filter(([, value]) => value);
  return available.length > 0 && <section className="details-facts">
    <h2>{ui(heading)}</h2>
    <dl>{available.map(([label, value]) => <div key={label}><dt>{ui(label)}</dt><dd>{value && ui(value)}</dd></div>)}</dl>
  </section>;
}

const ratingBrands: Record<string, { logo: string; name: string }> = {
  IMDb: { logo: 'https://m.media-amazon.com/images/G/01/imdb/images-ANDW73HA/favicon_desktop_32x32._CB1582158068_.png', name: 'IMDb' },
  TMDb: { logo: './tmdb-rating-logo.svg', name: 'The Movie Database' },
  TVmaze: { logo: 'https://static.tvmaze.com/images/tvm-header-logo.png', name: 'TVmaze' },
  'Jellyfin community rating': { logo: 'https://raw.githubusercontent.com/jellyfin/jellyfin-ux/69a2b7b1237732a134dd501ff55b9404cf2d1601/branding/SVG/icon-transparent.svg', name: 'Jellyfin community rating' },
};

function RatingBrand({ provider }: { provider: string }) {
  const [unavailable, setUnavailable] = useState(false);
  const brand = ratingBrands[provider];
  return brand && !unavailable ? <img src={brand.logo} alt={brand.name} referrerPolicy="no-referrer" onError={() => setUnavailable(true)} /> :
    <span>{provider === 'Rotten Tomatoes' ? 'Rotten Tomatoes®' : provider}</span>;
}

function Ratings({ entries }: { entries: [string, string | undefined][] }) {
  const available = entries.filter(([, value]) => value);
  if (!available.length) return null;
  return <section className="details-facts details-ratings"><h2>{ui("Ratings")}</h2><dl>
    {available.map(([provider, value]) => <div key={provider}>
      <dt><RatingBrand provider={provider} /></dt>
      <dd>{value}</dd>
    </div>)}
  </dl></section>;
}

export function ProgrammeDetails({ item, items, editions, watch, restart, show, selectEdition, actions, layout, preview, recording, record, recordRequest, recordingChannel, recordError, deleteRecording, onRecordingStatus, loadSchedule, playRelated, relatedLoading, favorites, favorite, recordingEnabled = true, frosted }: {
  item: Programme; items: Programme[]; editions: Programme[]; watch: (caption?: PlaybackCaption) => void;
  selectEdition: (item: Programme) => void;
  restart: () => void; show: (item: Programme) => void; actions: (hasEpisode: boolean, displayed: Programme) => ReactNode; layout: DetailLayout;
  preview?: ReactNode; recording?: RecordingState; record: (state?: RecordingState) => void;
  recordRequest?: GeetaRecord; recordingChannel?: string; recordError?: () => void;
  recordingEnabled?: boolean; frosted?: boolean;
  deleteRecording?: (id: string) => Promise<void>;
  onRecordingStatus: (item: Programme, state?: RecordingState) => void;
  loadSchedule?: (item: Programme) => Promise<Programme[]>; playRelated: (item: Programme, fromBeginning: boolean) => void;
  relatedLoading?: boolean; favorites: string[]; favorite: (key: string, label: string) => void;
}) {
  const profile = profiles[item.id];
  const source = geetaSource(item);
  const verified = source?.details;
  const [providerDetails, setProviderDetails] = useState<Awaited<ReturnType<typeof detailRatings>>>();
  const selectedSource = source?.full;
  const observedHeight = source?.playbackObserved ? undefined : heightForSource(selectedSource);
  const reportedDimensions = verified?.sourceResolution;
  const sourceDimensions = !observedHeight || reportedDimensions?.endsWith(` × ${observedHeight}`) ? reportedDimensions : undefined;
  const locale = document.documentElement.lang || 'en';
  const [loadedCollection, setCollection] = useState<{ id: string; locale: string; entries: Programme[] }>();
  const movieId = selectedSource?.kind === 'movies' ? selectedSource.id : undefined;
  const collection = movieId === undefined ? [] : loadedCollection?.id === movieId && loadedCollection.locale === locale ?
    loadedCollection.entries : cachedFilmCollection(selectedSource!, locale);
  const collectionLoading = collection === undefined && Boolean(source?.collectionId || providerDetails?.collectionId);
  useEffect(() => {
    if (movieId === undefined) return;
    const request = new AbortController();
    void fullFilmCollection({ kind: 'movies', id: movieId }, request.signal, locale).then(entries => {
      if (!request.signal.aborted) setCollection({ id: movieId, locale, entries });
    }).catch(() => {
      if (!request.signal.aborted) setCollection({ id: movieId, locale, entries: [] });
    });
    return () => request.abort();
  }, [movieId, locale]);
  useEffect(() => {
    if (!selectedSource || !['movies', 'series', 'episodes'].includes(selectedSource.kind)) return;
    const request = new AbortController();
    void detailRatings(selectedSource, request.signal, locale).then(details => {
      if (!request.signal.aborted) setProviderDetails(details);
    }).catch(() => {});
    return () => request.abort();
  }, [selectedSource, locale]);
  const displayTitle = selectedSource?.kind === 'episodes' ? item.title : providerDetails?.providerTitle || item.title;
  const ratings = [...new Map([...(verified?.ratings ?? []), ...(providerDetails?.ratings ?? [])]).entries()];
  const isUpcoming = Boolean(source?.start && source.start > Date.now());
  const liveOrUpcoming = item.kind === 'live' || isUpcoming;
  const programme = liveOrUpcoming ? source?.programmeId : undefined;
  const dvr = useRecording(programme, item.kind === 'live' && !isUpcoming && !programme ? recordingChannel ?? source?.channelId : undefined,
    recordRequest, recordError);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const recordingState = recordRequest ? dvr.status?.state ?? recording : recording;
  const hasRecording = recordingEnabled && (recordingState === 'recording' || recordingState === 'scheduled' || recordingState === 'starting' || recordingState === 'finishing');
  const recordingLabel = recordingState === 'recording' ? 'Recording' : recordingState === 'starting' ? 'Starting recording' :
    recordingState === 'finishing' ? 'Finishing recording' : 'Scheduled';
  const startingRecording = recordingState === 'starting' || recordingState === 'idle' && dvr.busy;
  const canCancel = recordRequest ? dvr.status?.canDiscard || dvr.status?.canCancel : hasRecording;
  const canEnd = recordRequest ? dvr.status?.canStop : recordingState === 'recording';
  const canRecord = recordingEnabled && !item.channelUnavailable && (recordRequest ? recordingState === 'idle' : item.kind === 'live' && !hasRecording && !source?.full);
  useEffect(() => {
    const state: GeetaRecording['state'] | undefined = dvr.status?.state;
    if (!state || state === 'unavailable') return;
    const programme = dvr.status?.programme;
    const airing: GeetaProgramme | undefined = programme && source ? { ...item, source: { ...source, programmeId: programme } } : undefined;
    onRecordingStatus(airing ?? item, state === 'idle' ? undefined : state);
  }, [dvr.status?.state, dvr.status?.programme, item, source, onRecordingStatus]);
  const resume = source?.position ? { position: source.position, duration: source.runtime, episode: source.episode } : viewingFor(item.id);
  const facts = mediaFacts(item, 'details');
  const baseEpisodes = profile?.episodes ?? (source?.episode || source?.full?.kind === 'series' ? items.flatMap((entry) => {
    const related = geetaSource(entry);
    if (!related?.episode || (source.seriesId ? related.seriesId !== source.seriesId : entry.id !== item.id)) return [];
    return [{ ...related.episode, runtime: related.runtime, synopsis: related.episode.summary, watched: related.played, item: entry }];
  }).sort((a, b) => a.season - b.season || a.number - b.number) : []);
  const seasons = [...new Set(baseEpisodes.map((episode) => episode.season))];
  const [season, setSeason] = useState(source?.episode?.season ?? resume?.episode?.season ?? seasons[0]);
  const [selected, setSelected] = useState(source?.episode?.number ?? resume?.episode?.number ?? 1);
  const seriesId = selectedSource?.kind === 'series' ? selectedSource.id : selectedSource?.series;
  const seasonKey = `${seriesId}:${season}:${locale}`;
  const [localizedEpisodes, setLocalizedEpisodes] = useState<{ key: string; entries: EpisodeMetadata[] }>();
  useEffect(() => {
    if (!seriesId || season === undefined) return;
    const request = new AbortController();
    void episodeDescriptions(seriesId, season, locale, request.signal).then(entries => {
      if (!request.signal.aborted) setLocalizedEpisodes({ key: seasonKey, entries });
    }).catch(() => {});
    return () => request.abort();
  }, [seriesId, season, locale, seasonKey]);
  const episodeCopy = new Map(localizedEpisodes?.key === seasonKey ? localizedEpisodes.entries.map(entry => [entry.episode, entry]) : []);
  const episodes = baseEpisodes.map(entry => {
    const description = entry.season === season ? episodeCopy.get(entry.number) : undefined;
    return description ? { ...entry, title: description.title || entry.title, synopsis: description.summary || entry.synopsis,
      item: entry.item && description.artwork ? { ...entry.item, imageUrl: description.artwork } : entry.item } : entry;
  });
  const originalEpisode = source?.episode;
  const episodeOverview = originalEpisode && originalEpisode.season === season ? episodeCopy.get(originalEpisode.number)?.summary : undefined;
  const displaySummary = selectedSource?.kind === 'episodes' ? episodeOverview || item.summary : providerDetails?.providerSummary || item.summary;
  const [panel, setPanel] = useState<DetailPanel>('about');
  useEffect(() => {
    if (!episodes.length || season !== undefined) return;
    setSeason(episodes[0].season);
    setSelected(episodes[0].number);
  }, [episodes.length, season]);
  const [day, setDay] = useState<string>();
  const [more, setMore] = useState(false);
  const [remoteSchedule, setRemoteSchedule] = useState<Programme[]>();
  const scheduleView = useRef<HTMLDivElement>(null);
  const canPlay = !item.channelUnavailable && (item.kind !== 'replay' || item.eligible);
  const episode = episodes.find((entry) => entry.season === season && entry.number === selected);
  const currentEpisode = episode ?? resume?.episode;
  const currentEpisodeKey = currentEpisode && (episode?.item?.id ?? favouriteEpisodeKey(item.id, currentEpisode.season, currentEpisode.number));
  const episodeResume = (entry: Episode) => entry.season === resume?.episode?.season && entry.number === resume?.episode?.number ? resume : undefined;
  const isResume = Boolean(resume && (!episode || episodeResume(episode)));
  const { audio, subtitles, captions, quality } = versionLabels(item);
  const isBroadcast = item.kind === 'live' || item.kind === 'replay';
  const [start, end] = item.kind === 'live' ? item.detail.split('–') : [];
  const fixtureSchedule = items.filter((entry) => entry.channel === item.channel && (entry.kind === 'live' || entry.kind === 'replay' && entry.eligible));
  const now = guidePrototype ? guideClock : Date.now();
  const today = dayKey(now);
  const followingDay = new Date(now);
  followingDay.setDate(followingDay.getDate() + 1);
  const tomorrow = dayKey(+followingDay);
  const days = new Map<string, string>();
  const listings = guidePrototype ? guideSample : source ? remoteSchedule ?? [] : fixtureSchedule;
  const hasSchedule = isBroadcast && listings.length > 0;
  const displayed = item.kind === 'live' && (!source?.start || item.title === item.channel) ? listings.find(entry => {
    const airing = geetaSource(entry);
    return airing?.start && airing.end && airing.start <= now && now < airing.end;
  }) ?? item : item;
  const progress = displayed !== item ? mediaFacts(displayed).progress : isResume || item.kind === 'live' ? facts.progress : undefined;
  const yesterday = dayKey(precedingDay(now));
  const scheduleDay = (entry: Programme) => entry.kind === 'live' ? today : yesterday;
  const dayFormat = new Intl.DateTimeFormat(document.documentElement.lang, { weekday: 'short', day: 'numeric', month: 'short' });
  const labelDay = (key: string, timestamp: number) => key === today ? ui('Today') : key === yesterday ? ui('Yesterday') :
    key === tomorrow ? ui('Tomorrow') : dayFormat.format(timestamp);
  for (const entry of listings) {
    const broadcast = geetaSource(entry);
    if (broadcast?.start) {
      for (const timestamp of [broadcast.start, (broadcast.end || broadcast.start + 1) - 1]) {
        const key = dayKey(timestamp);
        days.set(key, labelDay(key, timestamp));
      }
    }
    else if (!source) days.set(scheduleDay(entry), entry.kind === 'live' ? 'Today' : 'Yesterday');
  }
  const orderedDays = [...days].sort(([first], [second]) => Date.parse(first) - Date.parse(second));
  const visibleDay = day && days.has(day) ? day : days.has(today) ? today :
    orderedDays.find(([value]) => value > today)?.[0] ?? orderedDays.at(-1)?.[0];
  const schedule = listings.filter((entry) => {
    const broadcast = geetaSource(entry);
    return broadcast?.start ? dayKey(broadcast.start) === visibleDay ||
      Boolean(broadcast.end && dayKey(broadcast.end - 1) === visibleDay) : scheduleDay(entry) === visibleDay;
  }).sort((first, second) => (geetaSource(first)?.start ?? 0) - (geetaSource(second)?.start ?? 0));
  const anchor = (source || guidePrototype) && visibleDay === today ?
    (schedule.find((entry) => (geetaSource(entry)?.end ?? 0) > now) ?? schedule.at(-1))?.id : undefined;
  useLayoutEffect(() => {
    const viewport = scheduleView.current;
    if (!viewport) return;
    const list = viewport.firstElementChild as HTMLElement | null;
    list?.style.removeProperty('padding-block-end');
    const target = anchor ? viewport.querySelector<HTMLElement>('[data-guide-anchor]') : null;
    if (list && target?.previousElementSibling) {
      const listBottom = list.offsetTop + list.offsetHeight;
      list.style.paddingBlockEnd = `${Math.max(0, target.offsetTop + viewport.clientHeight - listBottom)}px`;
    }
    viewport.scrollTop = target ? target.offsetTop : 0;
  }, [anchor, visibleDay, panel]);
  const panelOptions: { value: DetailPanel; label: string }[] = [{ value: 'about', label: 'Information' }];
  if (episodes.length) panelOptions.push({ value: 'episodes', label: 'Episodes' });
  if (hasSchedule) panelOptions.push({ value: 'schedule', label: 'Channel schedule' });
  const visiblePanel = panelOptions.some(option => option.value === panel) ? panel : 'about';
  const seasonLabel = episodes.length ? `${seasons.length} seasons · ${episodes.length} episodes` : undefined;
  const watchTitle = isResume ? 'Resume' : 'Watch';

  function play(fromBeginning = false) {
    const position = isResume && !fromBeginning ? `${resume?.position}:00` : '00:00';
    if (episode) playEpisode(episode, fromBeginning);
    else if (currentEpisode) watch({ title: currentEpisode.title, position: `${episodeLabel(currentEpisode)} · ${position}`, fromBeginning });
    else if (isResume || fromBeginning) watch({ title: item.title, position: fromBeginning ? '00:00' : `Resume · ${position}`, fromBeginning });
    else watch();
  }

  function playEpisode(entry: Episode, fromBeginning = false) {
    const saved = episodeResume(entry);
    setSelected(entry.number);
    if (entry.item && entry.item.id !== item.id) { playRelated(entry.item, fromBeginning); return; }
    watch({ title: entry.title, position: `${episodeLabel(entry)} · ${saved && !fromBeginning ? saved.position : '00'}:00`, fromBeginning });
  }

  useEffect(() => {
    if (!isBroadcast || !loadSchedule) return;
    let active = true;
    const refresh = () => loadSchedule(item).then((entries) => { if (active) setRemoteSchedule(entries); })
      .catch(() => { if (active) setRemoteSchedule(current => current ?? []); });
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    return () => { active = false; window.clearInterval(interval); };
  }, [isBroadcast, loadSchedule, item]);

  const lead = <div className="details-lead">
      <div className="programme-page-copy">
        {isBroadcast && <ChannelLine item={item} />}
        <div className="programme-heading"><h1 id="programme-title" dir="auto">{displayed === item ? displayTitle : displayed.title}</h1>
        </div>
        {item.original && <p lang={item.lang} className="programme-original">{item.original}</p>}
        <p className="details-summary-line">{[verified?.year ?? profile?.year, verified?.age ?? profile?.age, verified?.genre ?? profile?.genre ?? item.category,
          seasonLabel ?? (isBroadcast ? undefined : item.detail)].filter(Boolean).join(' · ')}</p>
        <p className="details-synopsis" dir="auto">{displayed === item ? displaySummary : displayed.summary}</p>
    {currentEpisode && <p className="details-current-episode">{ui(`Episode ${currentEpisode.number}`)}{currentEpisode.title && ` – ${currentEpisode.title}`}</p>}
        {progress !== undefined && <div className="details-progress">
          <progress value={progress} max={100} aria-label={`${item.kind === 'live' ? 'Broadcast' : 'Watch'} progress for ${displayed.title}`} />
          <span>{displayed === item ? facts.detail : mediaFacts(displayed, 'details').detail}</span>
        </div>}
        {item.kind === 'replay' && <p className="programme-availability">{isUpcoming ? 'Airs ' + item.detail : item.detail}</p>}
        <div className="detail-actions">
          {item.channelUnavailable ? <span role="status">{ui('Channel unavailable')}</span> : !isUpcoming &&
            <Action id="watch" primary disabled={!canPlay} run={() => play()}>{watchTitle}</Action>}
          {liveOrUpcoming && startingRecording && <Action id={isUpcoming ? 'watch' : 'record'} disabled name="Starting recording" run={() => {}}>
            <span className="quick-version-loading" data-glass-spin=""><NavigationIcon name="loading" /></span>
          </Action>}
          {liveOrUpcoming && canRecord && !startingRecording && <Action id={isUpcoming ? 'watch' : 'record'}
            icon={<span className="recording-dot" aria-hidden="true" />}
            run={() => recordRequest ? void dvr.update('record') : record('recording')}>{ui('Record')}</Action>}
          {editions.length > 1 && <Dropdown label="Versions" stop="programme-versions" name="Available versions">
            {editions.map((version, index) => <GlassDropdownMenuItem key={version.id} aria-current={version.id === item.id || undefined}
                onSelect={() => selectEdition(version)}>
                {versionOptionLabel(version, index)}
              </GlassDropdownMenuItem>)}
          </Dropdown>}
          {hasRecording && !startingRecording && (canCancel || canEnd ? <Dropdown label={recordingLabel}
            stop="programme-recording" name="Recording actions" recording={recordingState === 'recording'}>
            {canCancel && <GlassDropdownMenuItem disabled={dvr.busy} data-stop="cancel-recording" destructive onSelect={() => {
              if (recordRequest) void dvr.update(recordingState === 'recording' && dvr.status?.canDiscard ? 'discard' : 'cancel', dvr.status?.programme);
              else record();
            }}>{ui('Cancel recording')}</GlassDropdownMenuItem>}
            {canEnd && <GlassDropdownMenuItem disabled={dvr.busy} data-stop="stop-recording"
              onSelect={() => recordRequest ? void dvr.update('stop', dvr.status?.programme) : record('saved')}>{ui("End recording")}</GlassDropdownMenuItem>}
          </Dropdown> : <Action id="programme-recording" disabled stationary run={() => {}}
            icon={<span className="recording-dot" data-active={recordingState === 'recording'} aria-hidden="true" />}>
            {ui(recordingLabel)}</Action>)}
          {deleteRecording && recordingState === 'saved' && <GlassPopover open={deleteOpen} onOpenChange={setDeleteOpen}>
            <GlassPopoverTrigger className="trial-action" data-stop="programme-recorded">{ui('Recorded')}</GlassPopoverTrigger>
            <GlassPopoverContent className="record-confirm">
              <GlassPopoverTitle>{ui('Delete this recording?')}</GlassPopoverTitle>
              <div className="record-confirm-actions">
                <GlassPopoverClose>{ui('Keep recording')}</GlassPopoverClose>
                <Action id="delete-recording" disabled={deleting} run={async () => {
                  setDeleting(true);
                  try { await deleteRecording(dvr.status?.programme ?? source?.programmeId ?? item.id); setDeleteOpen(false); }
                  catch { recordError?.(); }
                  finally { setDeleting(false); }
                }}>{ui('Delete recording')}</Action>
              </div>
            </GlassPopoverContent>
          </GlassPopover>}
          <Dropdown label="More" stop="programme-more" name="More actions" open={more} change={setMore} frosted={frosted}>
            {item.kind === 'live' && item.eligible && <GlassDropdownMenuItem data-stop="restart" onSelect={() => { played.current = true; restart(); }}>{ui("Start from beginning")}</GlassDropdownMenuItem>}
            {isResume && item.kind !== 'live' && <GlassDropdownMenuItem data-stop="restart-title" onSelect={() => play(true)}>{ui("Start from beginning")}</GlassDropdownMenuItem>}
            {currentEpisode && currentEpisodeKey && <GlassDropdownMenuItem data-stop="save-episode" onSelect={() => favorite(currentEpisodeKey, currentEpisode.title)}>
              {ui(favorites.includes(currentEpisodeKey) ? 'Remove episode from favorites' : 'Add episode to favorites')}
            </GlassDropdownMenuItem>}
            {actions(Boolean(currentEpisodeKey), displayed)}
          </Dropdown>
        </div>
      </div>
      {preview ?? <Picture className="programme-page-art" item={item} />}
    </div>;
  const episodesPanel = relatedLoading ? <LoadingContent label={ui('Loading episodes')} /> : episodes.length > 0 && <section className="details-collection" aria-labelledby="details-episodes">
      <div className="details-collection-heading"><h2 id="details-episodes">{ui("Episodes")}</h2>
        <Dropdown label={`Season ${season}`} stop="detail-season" name="Seasons">
          {seasons.map((entry) => <GlassDropdownMenuItem key={entry} aria-current={entry === season || undefined}
            onSelect={() => { setSeason(entry); setSelected(episodes.find((episode) => episode.season === entry)!.number); }}>{ui(`Season ${entry}`)}</GlassDropdownMenuItem>)}
        </Dropdown></div>
      <ul className="details-episodes">{episodes.filter((entry) => entry.season === season).map((entry) => {
        const saved = episodeResume(entry);
        const label = ui(`Episode ${entry.number}`);
        return <li key={entry.number} className="details-episode-row">
          <Action id={`episode-${entry.season}-${entry.number}`} name={`${label}${entry.title ? `, ${entry.title}` : ''}`} active={entry.number === selected}
            className="details-episode" stationary run={() => playEpisode(entry)}><span className="details-episode-layout">
            <span className="details-episode-art"><Picture className="details-episode-thumb" item={entry.item ?? item} />
              {entry.watched && <GlassBadge className="episode-watched" speed={0}>{ui("Watched")}</GlassBadge>}
            </span>
            <span className="details-episode-main">
              <strong className="details-episode-title">{label}{entry.title && ` – ${entry.title}`}</strong>
              {entry.runtime > 0 && <span className="details-episode-length">{formatDuration(entry.runtime)}</span>}
              {entry.synopsis && <small className="details-episode-description" dir="auto">{entry.synopsis}</small>}
            </span>
          </span></Action>
          {saved && <progress className="details-episode-progress" aria-label={`Progress for ${entry.title}`} value={saved.position} max={saved.duration} />}
        </li>;
      })}</ul>
    </section>;
  const aboutPanel = <div className="details-facts-grid">
      <Facts heading="About this title" entries={[
        ['Genre', providerDetails?.genre ?? verified?.genre ?? profile?.genre ?? item.category], ['Cast', providerDetails?.cast ?? verified?.cast ?? profile?.cast],
        ['Year', (providerDetails?.providerYear ?? verified?.year ?? profile?.year)?.toString()],
        ['Age rating', providerDetails?.certification ?? verified?.age ?? profile?.age ?? (verified ? 'Unknown' : undefined)],
        ['Director', providerDetails?.director ?? verified?.director], ['Studio', providerDetails?.studio ?? verified?.studio],
        ['Country', providerDetails?.providerCountry ?? verified?.country],
        [item.kind === 'series' ? 'Episode runtime' : 'Runtime', source?.runtime ? formatDuration(source.runtime) : providerDetails?.runtime && item.kind === 'movies' ? formatDuration(providerDetails.runtime) : resume && resume.duration > 0 && item.kind !== 'series' ? formatDuration(resume.duration) :
          item.kind === 'movies' ? item.detail : undefined],
        ['Seasons', seasons.length ? String(seasons.length) : undefined], ['Episodes', episodes.length ? String(episodes.length) : item.kind === 'series' ? item.detail : undefined],
      ]} />
      {isBroadcast && <Facts heading="Broadcast information" entries={[
        ['Channel', item.channel], ['Day', item.kind === 'live' ? 'Today' : undefined], ['Starts', start], ['Ends', end],
        ['Catch-up', item.kind === 'replay' ? item.detail : item.eligible ? 'Watch from start available' : undefined],
      ]} />}
      <Facts heading="Video and languages" entries={[
        ['Source quality', quality],
        ['Resolution', sourceDimensions],
        ['Edition', verified?.edition], ['Container', verified?.container?.toUpperCase()], ['Video codec', verified?.videoCodec],
        ['Dynamic range', verified?.dynamicRange], ['Original language', verified?.originalLanguage],
        ['Audio language', source ? audio.join(', ') || 'Unknown' : item.language],
        ['Subtitles', subtitles.length ? subtitles.join(', ') : captions ?
          'Available · language unknown' : verified?.subtitleStatus === 'none' ? 'No selectable tracks found' : undefined],
      ]} />
      <Ratings entries={ratings.length ? ratings : [[ 'Viewer rating', profile?.rating ]]} />
    </div>;
  const schedulePanel = hasSchedule && <section className="details-collection" data-guide-layout={guidePrototype || undefined} aria-labelledby="details-broadcasts">
      <div className="details-collection-heading"><h2 id="details-broadcasts">{uiMessage('{channel} schedule', { channel: item.channel || item.title })}</h2>
        {visibleDay && <ScheduleDayPicker stop="detail-schedule" value={visibleDay}
          days={orderedDays.map(([value, label]) => ({ value, label }))} select={setDay} />}
      </div>
      {schedule.length > 0 && <div className="details-schedule-window" data-current-window={Boolean(anchor && schedule[0]?.id !== anchor) || undefined} ref={scheduleView}>
      <ul className="details-episodes details-schedule">{schedule.map((entry, index) => {
        const broadcast = geetaSource(entry);
        const aired = Boolean(broadcast?.end && broadcast.end <= now);
        const onNow = broadcast?.start ? !aired && broadcast.start <= now : entry.kind === 'live';
        const progress = onNow ?
          guidePrototype && broadcast?.start && broadcast.end ? 100 * (now - broadcast.start) / (broadcast.end - broadcast.start) : mediaFacts(entry).progress : undefined;
        const upNext = guidePrototype === 'now-next' && index > 0 && schedule[index - 1].id === anchor;
        return <li key={entry.id} data-guide-anchor={entry.id === anchor || undefined}
          data-airing={onNow || undefined} data-up-next={upNext || undefined}
          data-aired={aired || undefined}>
          <Action id={`detail-related-${entry.id}`} className="details-episode" stationary active={entry.id === item.id} run={() => { if (entry.id !== item.id) show(entry); }}>
            <span className="details-episode-copy">
              {(broadcast?.start || onNow) && <span className="details-schedule-time">
                <time dateTime={broadcast?.start ? new Date(broadcast.start).toISOString() : undefined}>{entry.detail}</time>
                {onNow && <Signal />}
              </span>}
              <strong>{entry.title}{aired && entry.eligible && <span className="details-replay-icon" role="img"
                aria-label={ui('Catch-up')} title={ui('Catch-up')}><NavigationIcon name="history" /></span>}</strong>
              {entry.summary && <small className="details-listing-summary">{entry.summary}</small>}
              </span>
          {upNext && <span className="details-episode-length">{ui('Up next')}</span>}
        </Action>
          {progress !== undefined && <progress className="details-guide-progress" max={100}
            value={progress} aria-label={`Broadcast progress for ${entry.title}`} />}
        </li>;
      })}</ul></div>}
    </section>;
  const panels = { episodes: episodesPanel, about: aboutPanel, schedule: schedulePanel };

  return <article className="programme-page" data-detail-layout={layout} data-detail-kind={item.kind} aria-labelledby="programme-title">
    <div className="details-layout-main">
      {lead}
      {layout === 'tabs' && panelOptions.length > 1 ? <div className="details-tabbed">
        <Tabs id="detail-panel" title="Details sections" options={panelOptions} value={visiblePanel} pick={setPanel} />
        {panels[visiblePanel]}
      </div> : <>{aboutPanel}{episodesPanel}{schedulePanel}</>}
      {(collectionLoading || Boolean(collection?.length)) && <section className="details-collection" data-film-collection="" aria-labelledby="details-film-series" aria-busy={collectionLoading || undefined}>
        <h2 id="details-film-series">{ui('This collection')}</h2>
        <ul className="details-episodes">{collectionLoading ? [0, 1].map(row => <li className="details-episode-row" data-collection-loading="" aria-hidden="true" key={row}>
          <div className="details-episode">
            <span className="details-episode-layout">
              <Skeleton className="details-episode-thumb" />
              <span className="details-episode-main">
                <Skeleton className="details-episode-title" />
                <Skeleton className="details-episode-length" />
                <Skeleton className="details-episode-description" />
              </span>
            </span>
          </div>
        </li>) : collection?.map(film => <li key={film.id} className="details-episode-row">
          <Action id={`collection-${film.id}`} className="details-episode" stationary run={() => show(film)}>
            <span className="details-episode-layout">
              <span className="details-episode-art"><Picture className="details-episode-thumb" item={film} /></span>
              <span className="details-episode-main">
                <strong className="details-episode-title" dir="auto">{film.title}</strong>
                {film.detail && <span className="details-episode-length">{film.detail}</span>}
                {film.summary && <small className="details-episode-description" dir="auto">{film.summary}</small>}
              </span>
            </span>
          </Action>
        </li>)}</ul>
      </section>}
    </div>
  </article>;
}
