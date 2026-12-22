import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { formatDuration } from './home-catalogue';
import type { PlayerBinding } from './player-lab';
import { genreLabel, localizedNumber } from './metadata-locale';
import { officialChannelLogo } from './channel-logo';
import type { Source as FullSource } from './full-media';

type MediaStream = { Type?: string; Width?: number; Height?: number; Language?: string; IsDefault?: boolean; IsHearingImpaired?: boolean; IsClosedCaption?: boolean };
type GuideFeed = { id: string; name: string; language?: string; quality?: string; subtitles?: boolean; logo?: boolean;
  number?: string; country?: string; broadcaster?: string; category?: string; sports?: string[] };
type Facts = { language?: string; quality?: string; subtitles?: boolean };
type MediaItem = {
  Id: string; Name: string; Type?: string; Overview?: string; SeriesName?: string; SeriesId?: string; ParentIndexNumber?: number;
  IndexNumber?: number; RunTimeTicks?: number; StartDate?: string; EndDate?: string; CurrentProgram?: MediaItem; ChannelId?: string;
  MediaStreams?: MediaStream[]; MediaSources?: { MediaStreams?: MediaStream[] }[];
  VerifiedMedia?: { ObservedAt: string; MediaStreams: MediaStream[] };
  Language?: string; facts?: Facts; Replay?: boolean; BackdropImageTags?: string[];
  ImageTags?: { Primary?: string; Thumb?: string }; UserData?: { PlaybackPositionTicks?: number; Played?: boolean; LastPlayedDate?: string; PlayCount?: number };
  SeriesMetadata?: MediaItem;
  Tags?: string[];
  Genres?: string[]; OfficialRating?: string; ProductionYear?: number; CommunityRating?: number; CriticRating?: number; DateCreated?: string;
  People?: { Name: string; Type: string }[];
};
export type GeetaProgramme = Programme & {
  otherEditions?: { id?: string; flags: NonNullable<Programme['mediaFlags']>; playbackObserved?: boolean; sourceHeight?: number;
    audio?: string[]; details?: { subtitleStatus?: 'none' } }[];
  cardMediaFlags?: NonNullable<Programme['mediaFlags']>;
  source: { stationKey?: string; channelId?: string; programmeId?: string; seriesId?: string; start?: number; end?: number; runtime: number; position: number;
    episode?: { title: string; season: number; number: number; summary: string; seriesTitle?: string }; played?: boolean; remainingSeconds?: number; locale?: string;
    genres?: string[]; year?: number; added?: number; lastPlayed?: number; playCount?: number; trendingRank?: number; full?: FullSource; archiveDays?: number; attribution?: string;
    stationNumber?: string; searchTerms?: string[];
    tmdb?: string; imdb?: string; collectionId?: number; stationEditionGroup?: string; hasGuide?: boolean; audioLanguages?: string[]; videoHeight?: number; verifiedEdition?: boolean; playbackObserved?: boolean;
    details?: { genre?: string; cast?: string; year?: string; age?: string; subtitleStatus?: 'none'; ratings: [string, string][];
      director?: string; studio?: string; country?: string; originalLanguage?: string; edition?: string; container?: string;
      videoCodec?: string; dynamicRange?: string; sourceResolution?: string } };
};
export type GeetaRecordingAction = 'status' | 'record' | 'cancel' | 'stop' | 'discard';
export type GeetaRecording = {
  state: 'idle' | 'scheduled' | 'starting' | 'recording' | 'finishing' | 'saved' | 'unavailable';
  reason?: 'permission';
  programme?: string;
  canCancel?: boolean; canStop?: boolean; canDiscard?: boolean;
};
export type GeetaRecord = (programme: string | undefined, action: GeetaRecordingAction, channel?: string) => Promise<GeetaRecording>;
type Pilot = {
  profile?: () => string;
  catalogue: () => Promise<{ live?: MediaItem[]; movies?: MediaItem[]; episodes?: MediaItem[]; liveProgrammes?: MediaItem[]; guideFeeds?: GuideFeed[]; catchup?: MediaItem[] }>;
  resumeItems?: () => Promise<MediaItem[]>;
  searchProgrammes?: (query: string, signal: AbortSignal) => Promise<{ items: MediaItem[]; channels: MediaItem[]; feeds: GuideFeed[] }>;
  schedule: (id: string) => Promise<MediaItem[]>;
  recordings?: () => Promise<MediaItem[]>;
  deleteRecording?: (id: string) => Promise<void>;
  canReplay?: (id: string) => Promise<boolean>;
  record?: GeetaRecord;
  recordingAllowed?: () => Promise<boolean>;
  preview?: (id: string, kind: string, slot: HTMLElement, signal: AbortSignal) => Promise<void>;
  play: (id: string, kind: string, resume: boolean, title?: string, episode?: string) => Promise<void>;
  player?: () => PlayerBinding | undefined;
  close: () => void;
};

const idPattern = /^[a-f\d]{32}$/i;
const valid = (id?: string) => Boolean(id && idPattern.test(id));
const minutes = (ticks = 0) => Math.round(ticks / 600_000_000);
const time = (timestamp: number) => new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(timestamp);
const interval = (start?: number, end?: number) => start && end ? `${time(start)}–${time(end)}` : '';
function image(item: MediaItem) {
  if (!valid(item.Id)) return undefined;
  const type = item.BackdropImageTags?.length ? 'Backdrop' : item.ImageTags?.Thumb ? 'Thumb' : item.ImageTags?.Primary ? 'Primary' : '';
  return type ? `/Items/${item.Id}/Images/${type}?maxWidth=800&quality=85` : undefined;
}
const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
const languageLabel = (language?: string) => language && !/^(und|unk|unknown|mul|zxx)$/i.test(language) ?
  /^[a-z]{2,3}(?:-[\da-z]{2,8})*$/i.test(language) ? languageNames.of(language) : language : undefined;
const metadataHint = (items: MediaItem[], fact: string) => items.flatMap((item) => item.Tags ?? [])
  .find((tag) => tag.startsWith(`iptv-${fact}:`))?.slice(fact.length + 6);

type LocalizedMetadata = { title?: string; plot?: string; genre?: string; cast?: string };

function localized(item: MediaItem, locale: string): LocalizedMetadata {
  const prefix = `iptv-text-${locale}:`;
  let best: LocalizedMetadata = {};
  let coverage = 0;
  for (const tag of item.Tags ?? []) {
    if (!tag.startsWith(prefix)) continue;
    try {
      const value = tag.slice(prefix.length);
      const next = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')),
        (character) => character.charCodeAt(0)))) as LocalizedMetadata;
      const score = Number(Boolean(next.title)) + Number(Boolean(next.plot)) + Number(Boolean(next.genre)) + Number(Boolean(next.cast));
      if (score > coverage) { best = next; coverage = score; }
    } catch {}
  }
  return best;
}

function mediaFlags(items: MediaItem[], feed?: GuideFeed, locale = 'en') {
  const sets = items.flatMap((item) => [item.MediaStreams ?? [], ...(item.MediaSources ?? []).map((source) => source.MediaStreams ?? [])]);
  const verified = items.find((item) => item.VerifiedMedia)?.VerifiedMedia;
  const streams = [...sets.flat(), ...(verified?.MediaStreams ?? [])];
  const video = streams.filter((stream) => stream.Type === 'Video');
  const height = Math.max(0, ...video.map((stream) => stream.Height ?? 0), Number(metadataHint(items, 'height')) || 0);
  const width = Math.max(0, ...video.map((stream) => stream.Width ?? 0));
  const guideQuality = items.find((item) => item.facts?.quality)?.facts?.quality ?? feed?.quality;
  const stationQuality = feed?.name.match(/\b(UHD|FHD|HD|SD|4K)\s*$/i)?.[1]?.toUpperCase();
  const quality = width >= 7600 || height >= 4200 ? '8K' : width >= 3800 || height >= 2100 ? '4K' :
    width >= 2500 || height >= 1400 ? '1440p' : width >= 1900 || height >= 1060 ? '1080p' : width >= 1250 || height >= 700 ? '720p'
      : height ? `${height}p` : guideQuality || stationQuality || metadataHint(items, 'quality');
  const audio = streams.filter((stream) => stream.Type === 'Audio' && stream.Language && stream.Language !== 'und');
  const guideLanguage = items.find((item) => item.facts?.language || item.Language);
  const language = (audio.find((stream) => stream.IsDefault) ?? audio[0])?.Language ?? guideLanguage?.facts?.language ?? guideLanguage?.Language ??
    feed?.language ?? metadataHint(items, 'audio') ?? metadataHint(items, 'language');
  const displayNames = locale === 'en' ? languageNames : new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' });
  const display = (code?: string) => code && code.match(/^[a-z]{2,3}(?:-[\da-z]{2,8})*$/i) ?
    (languageLabel(code) ? displayNames.of(code) ?? languageLabel(code) : undefined) : languageLabel(code);
  const label = display(language);
  const subtitleStreams = streams.filter((stream) => stream.Type === 'Subtitle' || stream.IsClosedCaption);
  const subtitleLanguages = metadataHint(items, 'subtitle_languages')?.split(',') ?? [];
  const languages = [...new Set([...subtitleStreams.map((stream) => stream.Language), ...subtitleLanguages]
    .map(display).filter((name): name is string => Boolean(name)))];
  const flags: NonNullable<Programme['mediaFlags']> = [];
  if (quality) flags.push({ code: quality, name: `Video quality ${quality}${verified ? ' · Dispatcharr source inspected' : ''}` });
  if (metadataHint(items, 'captions') === 'yes' || subtitleStreams.some((stream) => stream.IsClosedCaption || stream.IsHearingImpaired))
    flags.push({ code: 'CC', name: 'Closed captions available', languages });
  else if (subtitleStreams.length || metadataHint(items, 'subtitles') === 'yes' || items.some((item) => item.facts?.subtitles) || feed?.subtitles)
    flags.push({ code: 'CC', name: 'Subtitles available', languages });
  if (language && label) {
    const audioLanguages = [...new Set([label, ...audio.map((stream) => display(stream.Language)),
      ...(metadataHint(items, 'audio_languages')?.split(',').map(display) ?? [])])].filter((name): name is string => Boolean(name));
    flags.push({ code: language.toUpperCase(), name: `Audio in ${label}`, label, languages: audioLanguages });
  }
  return flags;
}

export const pilotRequested = new URLSearchParams(location.search).get('geeta') === '1';
export function geetaPilot() {
  if (!pilotRequested || window.parent === window) return undefined;
  try { return (window.parent as Window & { immerseGeetaPilot?: Pilot }).immerseGeetaPilot; }
  catch { return undefined; }
}

export const geetaSource = (item: Programme) => (item as Partial<GeetaProgramme>).source;

function broadcast(item: MediaItem, channel: MediaItem, now = Date.now(), feed?: GuideFeed, locale = 'en'): GeetaProgramme {
  const start = Date.parse(item.StartDate || '');
  const end = Date.parse(item.EndDate || '');
  const live = item.Id === channel.Id || start <= now && now < end;
  const translation = localized(item, locale);
  const channelName = feed?.name || channel.Name;
  const fallbackLogo = image(channel);
  const stationNumber = feed?.number == null ? undefined : String(feed.number);
  return { id: item.Id, kind: live ? 'live' : 'replay', title: translation.title || item.Name || channel.Name, artwork: '',
    category: genreLabel(translation.genre ?? item.Genres, locale),
    summary: translation.plot || item.Overview || '', detail: interval(start, end), channel: channelName,
    channelLogo: officialChannelLogo(channelName) ?? officialChannelLogo(channel.Name) ?? fallbackLogo,
    channelLogoFallback: fallbackLogo,
    imageUrl: item.Id === channel.Id || item.ImageTags?.Primary && item.ImageTags.Primary === channel.ImageTags?.Primary ? undefined : image(item),
    language: 'English', stationNumber, eligible: Boolean(item.Replay), mediaFlags: mediaFlags([item, channel], feed, locale),
    source: { channelId: channel.Id, programmeId: item.Id !== channel.Id ? item.Id : undefined, start, end, genres: item.Genres,
      stationNumber,
      searchTerms: [feed?.language, feed?.country, feed?.broadcaster, feed?.category, ...(feed?.sports ?? [])]
        .filter((value): value is string => Boolean(value)),
      runtime: start && end ? Math.round((end - start) / 60_000) : 0, position: 0 } };
}

export async function geetaProgrammeSearch(pilot: Pilot, query: string, signal: AbortSignal, locale: string) {
  const response = await pilot.searchProgrammes?.(query, signal);
  if (!response) return [];
  const key = (value?: string) => value?.replaceAll('-', '').toLowerCase() ?? '';
  const channels = new Map(response.channels.filter(item => valid(item.Id)).map(item => [key(item.Id), item]));
  const feeds = new Map(response.feeds.map(feed => [key(feed.id), feed]));
  const now = Date.now();
  return response.items.flatMap(item => {
    const channel = channels.get(key(item.ChannelId));
    if (!channel || !valid(item.Id) || !(Date.parse(item.EndDate || '') > now)) return [];
    const current = Date.parse(item.StartDate || '') <= now;
    const entry = broadcast(current ? { ...item, Id: channel.Id } : item, channel, now, feeds.get(key(channel.Id)), locale);
    return [{ ...entry, imageUrl: image(item) || entry.imageUrl, source: { ...entry.source, programmeId: item.Id } }];
  });
}

function vod(item: MediaItem, kind: 'movies' | 'series', locale = 'en'): GeetaProgramme {
  const duration = Number(metadataHint([item], 'duration'));
  const runtimeTicks = item.RunTimeTicks || (duration > 0 && duration <= 86400 ? duration * 10_000_000 : 0);
  const positionTicks = item.UserData?.PlaybackPositionTicks ?? 0;
  const runtime = minutes(runtimeTicks);
  const position = Math.min(runtime, minutes(positionTicks));
  const series = item.SeriesMetadata;
  const titleItem = series ?? item;
  const translated = localized(titleItem, locale);
  const episodeText = localized(item, locale);
  const named = metadataHint([item], 'episode-title') !== 'unnamed';
  const episode = kind === 'series' && item.ParentIndexNumber != null && item.IndexNumber != null ?
    { title: episodeText.title || (named ? item.Name : ''), season: item.ParentIndexNumber, number: item.IndexNumber,
      summary: episodeText.plot || item.Overview || '' } : undefined;
  const people = titleItem.People?.filter((person) => person.Type === 'Actor').slice(0, 8).map((person) => person.Name);
  const ratings: [string, string][] = [];
  for (const [label, key, max] of [['TMDb', 'tmdb', 10], ['IMDb', 'imdb', 10], ['Rotten Tomatoes', 'rt', 100], ['TVmaze', 'tvmaze', 10]] as const) {
    const hint = metadataHint([titleItem], key);
    const score = Number(hint);
    if (hint && score >= (max === 100 ? 0 : 0.1) && score <= max) ratings.push([label, max === 100 ?
      new Intl.NumberFormat(locale, { style: 'percent' }).format(score / 100) :
      `${localizedNumber(score, locale)} / ${localizedNumber(10, locale)}`]);
  }
  if (titleItem.CommunityRating) ratings.push(['Jellyfin community rating', `${titleItem.CommunityRating} / 10`]);
  return { id: item.Id, kind, title: translated.title || series?.Name || item.SeriesName || item.Name, artwork: '',
    imageUrl: image(item) || (series && image(series)), summary: translated.plot || series?.Overview || item.Overview || '',
    detail: runtime ? formatDuration(runtime) : '', language: 'English', mediaFlags: mediaFlags([item], undefined, locale),
    source: { runtime, position, episode, seriesId: item.SeriesId, played: item.UserData?.Played, locale, genres: titleItem.Genres,
      remainingSeconds: (runtimeTicks - positionTicks) / 10_000_000,
      year: titleItem.ProductionYear, added: Date.parse(item.DateCreated || ''),
      lastPlayed: Date.parse(item.UserData?.LastPlayedDate || ''), playCount: item.UserData?.PlayCount,
      details: { genre: genreLabel(translated.genre ?? titleItem.Genres, locale), cast: translated.cast || people?.join(', '),
        year: localizedNumber(titleItem.ProductionYear, locale), age: titleItem.OfficialRating,
        subtitleStatus: metadataHint([item], 'subtitles') === 'none' ? 'none' : undefined, ratings } } };
}

export async function geetaResume(pilot: Pilot, locale: string) {
  const items = await pilot.resumeItems?.() ?? [];
  return items.filter(item => valid(item.Id) && ['Movie', 'Episode'].includes(item.Type ?? ''))
    .map(item => vod(item, item.Type === 'Episode' ? 'series' : 'movies', locale));
}

export async function geetaCatalogue(pilot: Pilot, locale = 'en') {
  const { live = [], movies = [], episodes = [], liveProgrammes = [], guideFeeds = [], catchup = [] } = await pilot.catalogue();
  const now = Date.now();
  const isCurrent = (item?: MediaItem) => !!item && Date.parse(item.StartDate || '') <= now && now < Date.parse(item.EndDate || '');
  const channels = new Map(live.filter((entry) => valid(entry.Id)).map((item) => [item.Id.toLowerCase(), item]));
  const feeds = new Map(guideFeeds.map((feed) => [feed.id.toLowerCase(), feed]));
  const schedules = new Map<string, MediaItem[]>();
  for (const item of liveProgrammes) {
    const channel = item.ChannelId?.replaceAll('-', '').toLowerCase();
    if (!channel || !channels.has(channel)) continue;
    const programmes = schedules.get(channel) ?? [];
    programmes.push(item);
    schedules.set(channel, programmes);
  }
  return [...[...channels].map(([id, channel]) => {
    const schedule = schedules.get(id) ?? [];
    const programme = schedule.find(isCurrent) ?? (isCurrent(channel.CurrentProgram) ? channel.CurrentProgram : undefined);
    const withArtwork = programme && [...schedule, channel.CurrentProgram].find((entry) => entry &&
      entry.StartDate && Date.parse(entry.StartDate) === Date.parse(programme.StartDate || '') &&
      entry.Name.toLowerCase() === programme.Name.toLowerCase() && image(entry));
    const next = schedule.sort((a, b) => Date.parse(a.StartDate || '') - Date.parse(b.StartDate || ''))
      .find((entry) => Date.parse(entry.StartDate || '') > now);
    const feed = feeds.get(id);
    const item = broadcast({ ...programme, Id: channel.Id, Name: programme?.Name || feed?.name || channel.Name }, channel, now, feed, locale);
    return { ...item, source: { ...item.source, programmeId: programme?.Id },
      imageUrl: (programme && image(programme)) || (withArtwork && image(withArtwork)),
      guideNext: next?.StartDate ? { title: next.Name, starts: time(Date.parse(next.StartDate)) } : undefined };
  }),
  ...catchup.flatMap((item) => {
    const id = item.ChannelId?.replaceAll('-', '').toLowerCase() ?? '';
    const channel = channels.get(id);
    return channel && valid(item.Id) && item.Replay ? [broadcast(item, channel, now, feeds.get(id), locale)] : [];
  }),
  ...movies.filter((entry) => valid(entry.Id)).map((entry) => vod(entry, 'movies', locale)),
  ...episodes.filter((entry) => valid(entry.Id)).map((entry) => vod(entry, 'series', locale))];
}

export async function geetaRecordings(pilot: Pilot) {
  const recordings = await pilot.recordings?.() ?? [];
  return recordings.filter((item) => valid(item.Id)).map((item) => vod(item, 'movies'));
}

export async function geetaSchedule(pilot: Pilot, channel: Programme, locale = 'en'): Promise<Programme[]> {
  const id = geetaSource(channel)?.channelId;
  if (!id || !valid(id)) return [];
  const results = await pilot.schedule(id);
  return (results ?? []).filter((entry) => valid(entry.Id)).map((entry) => ({ ...broadcast(entry, { Id: id, Name: channel.channel || channel.title }, Date.now(), undefined, locale),
    channelLogo: channel.channelLogo, channelLogoFallback: channel.channelLogoFallback }));
}
