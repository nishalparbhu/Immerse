import { useEffect, useState } from 'react';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { geetaSource, type GeetaProgramme } from './geeta-catalogue';
import { officialChannelLogo } from './channel-logo';
import { formatDuration } from './home-catalogue';
import { liveHistoryLimit } from './player-media-stream';
import { guideRegion } from './guide-region';

export const catalogueBase = 'http://127.0.0.1:19221/catalogue';
const fallbackGateway = 'http://127.0.0.1:19222';
export type MediaSegment = { kind: 'Intro' | 'Recap' | 'Outro' | 'Chapter' | 'PostCredits'; title?: string; provider?: string; start: number; end: number };
export type Source = { kind: 'live' | 'movies' | 'series' | 'episodes' | 'archive'; id: string; series?: string; start?: string; runtime?: number; archiveDays?: number; segments?: MediaSegment[] };
export type IndexEntry = { id: string; kind: 'live' | 'movies' | 'series'; title: string; summary?: string; providerSummary?: string; artwork?: string;
  genre?: string; category?: string; year?: number; quality?: string; language?: string; certification?: string; duration?: number | string;
  archiveDays?: number; guideId?: string; stationNumber?: string; hasGuide?: boolean; dispatcharrLogo?: string; channelLogo?: string; publicGuide?: boolean; tmdbScore?: number; imdbScore?: number; rottenScore?: number; communityScore?: number; added?: number; trendingRank?: number;
  englishName?: string; versionLogo?: string; providerTitle?: string; originalTitle?: string; originalLanguage?: string; providerYear?: number;
  tmdb?: string | number; imdb?: string; stationEditionGroup?: string | string[]; stationKey?: string;
  providerDuration?: number; cast?: string; director?: string; studio?: string; providerCountry?: string;
  versionAudio?: string[]; versionSubtitles?: string[]; captionsAvailable?: boolean; edition?: string; container?: string; videoCodec?: string; dynamicRange?: string;
  cardVersions?: (EditionFacts & { id?: string })[];
  sourceWidth?: number; sourceHeight?: number; playbackObserved?: boolean; streamInspection?: 'source' | 'playback'; subtitleTrackCount?: number;
  segments?: MediaSegment[]; collectionId?: number };
export type Airing = { id: string; start: number; end: number; title: string; summary: string; archive: boolean; channelId?: string };
export type EpisodeMetadata = { season: number; episode: number; title: string; summary: string; artwork?: string };
type EditionFacts = Pick<IndexEntry, 'quality' | 'language' | 'versionAudio' | 'versionSubtitles' | 'captionsAvailable' |
  'container' | 'videoCodec' | 'sourceWidth' | 'sourceHeight' | 'playbackObserved' | 'streamInspection' | 'subtitleTrackCount' | 'segments'>;
export type FullEpisode = EpisodeMetadata & EditionFacts & { id: string; duration: number; attribution?: string };
export type Ticket = { token: string; duration: number; height: number; base: string; selectableTracks: boolean; absoluteVodSeek?: boolean; liveArchiveCurrent?: boolean };
export type FullTrack = { Index: number; Language?: string; Codec?: string };

let routeCheck: { until: number; result: Promise<{ base: string; tracks: boolean; absoluteVodSeek?: boolean; liveArchiveCurrent?: boolean }> } | undefined;
function gateway() {
  const now = Date.now();
  if (routeCheck && routeCheck.until > now) return routeCheck.result;
  const read = async (port: number) => {
    const base = `http://127.0.0.1:${port}`;
    const response = await fetch(`${base}/health`, { credentials: 'omit', signal: AbortSignal.timeout(1300) });
    if (!response.ok) throw new Error('Geeta gateway unavailable');
    const health = await response.json();
    if (!health.transcoder) throw new Error('Geeta transcoder unavailable');
    return { base, tracks: health.tracks === true, absoluteVodSeek: health.absoluteVodSeek === true, liveArchiveCurrent: health.liveArchiveCurrent === true };
  };
  const backup = read(19223).catch(() => ({ base: fallbackGateway, tracks: false }));
  const result = read(19224).catch(() => backup);
  routeCheck = { until: now + 30_000, result };
  return result;
}

export class GeetaResponseError extends Error {
  constructor(readonly status: number) { super('Geeta service unavailable'); }
}

async function json<T>(url: string, signal?: AbortSignal, body?: object) {
  const deadline = AbortSignal.timeout(18_000);
  const response = await fetch(url, { credentials: 'omit', signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    ...(body && { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }) });
  if (!response.ok) throw new GeetaResponseError(response.status);
  return response.json() as Promise<T>;
}

export const fullSource = (item?: Programme) => (item as Partial<GeetaProgramme> | undefined)?.source?.full;
export async function fullGuide(id: string, signal?: AbortSignal, providerOnly = false, catchup = false) {
  const query = new URLSearchParams({ id });
  const now = Date.now() / 1000;
  const isCurrent = (row: Airing) => row.start <= now && row.end > now;
  const cachedProviderGuide = (identity: string) =>
    json<Airing[]>(`${catalogueBase}/provider-guide?${new URLSearchParams({ id: identity })}`, signal).catch(() => []);
  const dispatcharr = providerOnly ? [] :
    await json<Airing[]>(`${catalogueBase}/dispatcharr-guide?${query}`, signal).catch(() => []);
  function withReplayListings(provider: Airing[]) {
    const replays = provider.filter(row => row.archive && row.end <= now);
    const overlaps = (row: Airing, others: Airing[]) => others.some(other => row.start < other.end && other.start < row.end);
    const preferred = [...replays, ...dispatcharr.filter(row => !overlaps(row, replays))];
    return [...preferred, ...provider.filter(row => !overlaps(row, preferred))].sort((a, b) => a.start - b.start);
  }
  if (dispatcharr.some(isCurrent)) {
    if (!catchup) return dispatcharr;
    const cached = await cachedProviderGuide(id);
    if (cached.some(row => row.archive && row.end <= now)) return withReplayListings(cached);
  }
  const loadPublicGuide = () => json<Airing[]>(`${catalogueBase}/guide?${query}`, signal).catch(() => []);
  const publicFirst = !providerOnly && !catchup ? await loadPublicGuide() : [];
  if (publicFirst.some(isCurrent)) return withReplayListings(publicFirst);
  const { base } = await gateway();
  const load = async (identity: string) => {
    const live = await json<Airing[]>(`${base}/guide/${encodeURIComponent(identity)}`, signal).catch(() => []);
    return live.length || signal?.aborted ? live : cachedProviderGuide(identity);
  };
  const primary = await load(id);
  if (dispatcharr.some(isCurrent)) return withReplayListings(primary);
  if (providerOnly) return primary;
  if (primary.some(isCurrent)) return withReplayListings(primary);
  const publicGuide = catchup ? await loadPublicGuide() : publicFirst;
  let secondary = publicGuide;
  if (!publicGuide.some(isCurrent) && !signal?.aborted) {
    const aliases = await json<string[]>(`${catalogueBase}/guide-aliases?${query}`, signal).catch(() => []);
    const candidates = await Promise.all(aliases.map(load));
    secondary = candidates.find(rows => rows.some(isCurrent)) ?? publicGuide;
  }
  return withReplayListings([...primary, ...secondary.filter(row => !primary.some(source => row.start < source.end && source.start < row.end))
    .map(row => ({ ...row, archive: false }))]
    .sort((a, b) => a.start - b.start));
}

export function fillScheduleGaps(primary: Airing[], donors: Airing[][]) {
  const list = [...primary];
  for (const rows of donors) {
    for (const row of rows) {
      if (row.start < row.end && !list.some(saved => row.start < saved.end && saved.start < row.end)) {
        list.push({ ...row, archive: false });
      }
    }
  }
  return list.sort((a, b) => a.start - b.start);
}

export async function fullChannelSchedule(id: string, hasArchive: boolean, cachedOnly = false) {
  const query = new URLSearchParams({ id });
  const read = (path: string) => json<Airing[]>(`${catalogueBase}/${path}?${query}`).catch(() => []);
  const [dispatcharr, publicGuide, cached] = await Promise.all([
    read('dispatcharr-guide'), read('guide'), read('provider-guide'),
  ]);
  const now = Date.now() / 1000;
  const recentPast = (row: Airing) => row.end <= now && row.end > now - (hasArchive ? liveHistoryLimit : 86_400);
  const hasPast = [...dispatcharr, ...publicGuide, ...cached].some(recentPast);
  const remote = cachedOnly || hasPast && (!hasArchive || cached.some(row => row.archive && recentPast(row))) ? [] :
    await json<Airing[]>(`${(await gateway()).base}/guide/${encodeURIComponent(id)}`).catch(() => []);
  const provider = [...remote, ...cached];
  const sorted = (rows: Airing[]) => [...rows].sort((first, second) => first.start - second.start);
  const list: Airing[] = [];
  for (const group of [provider.filter(row => row.archive && row.end <= now), dispatcharr, publicGuide, provider]) {
    for (const row of sorted(group)) {
      if (!list.some(saved => row.start < saved.end && saved.start < row.end)) list.push(row);
    }
  }
  return sorted(list);
}

export async function fullRewindGuide(id: string, allowCurrent: boolean, signal: AbortSignal) {
  const now = Date.now() / 1000;
  const first = now - liveHistoryLimit;
  const load = async (channelId: string) => {
    const rows = await fullGuide(channelId, signal, true);
    const archived = rows.filter(row => row.archive && row.end > first && row.end <= now);
    if (allowCurrent && archived.length) {
      const current = rows.find(row => row.start + 60 <= now && row.end > now);
      if (current) archived.push(current);
    }
    return archived.map(row => ({ ...row, channelId }));
  };
  const primary = await load(id);
  let through = first;
  for (const row of primary) {
    if (row.start > through + 2) break;
    through = Math.max(through, row.end);
  }
  if (through >= now - 2 || signal.aborted) return primary;
  const aliases = await json<string[]>(`${catalogueBase}/archive-aliases?${new URLSearchParams({ id })}`, signal).catch(() => []);
  const alternate = await Promise.all(aliases.filter(alias => alias !== id && /^\d+$/.test(alias)).slice(0, 2).map(load));
  return [...primary, ...alternate.flat()];
}
export const fullEpisodeEditions = (id: string, signal?: AbortSignal, locale = 'en') =>
  json<FullEpisode[]>(`${catalogueBase}/episode-editions?${new URLSearchParams({ series: `series:${id}`, language: locale })}`, signal);
export async function fullEpisodes(id: string, signal?: AbortSignal, locale = 'en', indexed?: (rows: FullEpisode[]) => void) {
  const fetchEpisodes = gateway().then(({ base }) => json<FullEpisode[]>(`${base}/series/${encodeURIComponent(id)}`, signal)).catch(() => undefined);
  const query = new URLSearchParams({ series: `series:${id}`, language: locale });
  const [episodes, inspected, verified] = await Promise.all([fetchEpisodes,
    fullEpisodeEditions(id, signal, locale).then(rows => {
      const playable = rows.filter(row => row.id && row.season >= 0 && row.episode > 0);
      if (playable.length && !signal?.aborted) indexed?.(playable);
      return rows;
    }).catch(() => []),
    locale === 'en' ? json<FullEpisode[]>(`${catalogueBase}/episode-meta?${query}`, signal).catch(() => []) : []]);
  const byEdition = new Map(inspected.map(episode => [episode.id, episode]));
  const byEpisode = new Map(verified.map(episode => [`${episode.season}:${episode.episode}`, episode]));
  signal?.throwIfAborted();
  return (episodes?.length ? episodes : inspected.filter(row => row.id && row.season >= 0 && row.episode > 0)).map(episode => {
    const source = byEdition.get(episode.id);
    const marker = new RegExp(`\\bS0*${episode.season}\\s*E0*${episode.episode}\\b`, 'i');
    const sourceTitle = episode.title.replace(new RegExp(`^.*?${marker.source}\\s*[-–—:|]*\\s*`, 'i'), '');
    const edition = source ? { ...episode, ...source, summary: source.summary || episode.summary, artwork: source.artwork || episode.artwork } :
      { ...episode, title: sourceTitle };
    const official = byEpisode.get(`${episode.season}:${episode.episode}`);
    return official ? { ...edition, title: edition.title || official.title, summary: edition.summary || official.summary,
      artwork: edition.artwork || official.artwork, attribution: official.attribution } : edition;
  });
}
export const episodeDescriptions = (series: string, season: number, locale: string, signal: AbortSignal) =>
  json<EpisodeMetadata[]>(`${catalogueBase}/episode-meta?${new URLSearchParams({ series: `series:${series}`, season: String(season), language: locale })}`, signal);
export async function fullTicket(source: Source, height: number, audio: number, subtitles: number, signal?: AbortSignal): Promise<Ticket> {
  const { base, tracks, absoluteVodSeek, liveArchiveCurrent } = await gateway();
  const { kind, id, series, start } = source;
  return { ...await json<Omit<Ticket, 'base' | 'selectableTracks'>>(`${base}/tickets`, signal, { kind, id, series, start, height, audio, subtitles }),
    base, selectableTracks: tracks, absoluteVodSeek, liveArchiveCurrent };
}
export async function catalogueMarkers(source: Source, duration: number, signal: AbortSignal) {
  const id = source.kind === 'episodes' ? `episodes:series:${source.series}:${source.id}` : `movies:${source.id}`;
  const rows = await json<MediaSegment[]>(`${catalogueBase}/markers?${new URLSearchParams({ id, duration: String(duration) })}`, signal);
  return rows.filter(row => row.start >= 0 && row.start < row.end && row.end <= duration + 1);
}
export const fullTracks = (ticket: Ticket, signal?: AbortSignal) => json<{ audio: FullTrack[]; subtitles: FullTrack[]; sourceHeight?: number }>(`${ticket.base}/tracks/${ticket.token}`, signal);
export const fullDiscovery = (signal?: AbortSignal) => json<IndexEntry[]>(`${catalogueBase}/discovery`, signal);
export const fullCatalogueTitle = (id: string, locale: string, signal: AbortSignal) =>
  json<IndexEntry>(`${catalogueBase}/title?${new URLSearchParams({ id })}`, signal).then(item => indexProgramme(item, locale));
export async function searchReplays(query: string, signal: AbortSignal, locale: string) {
  const rows = await json<{ channel: IndexEntry; airing: Airing }[]>(
    `${catalogueBase}/replay-search?${new URLSearchParams({ q: query, limit: '40', region: guideRegion() })}`, signal);
  return rows.map(({ channel, airing }) => indexAiring(indexProgramme(channel, locale), airing));
}
export async function fullLineup(locale: string, signal: AbortSignal, stationNumber?: string, offset = 0): Promise<Programme[]> {
  const query = new URLSearchParams(stationNumber ? { number: stationNumber, region: guideRegion() } :
    { region: guideRegion(), limit: '120', offset: String(offset) });
  const rows = await json<{ id: string; number: string; title: string; stream: IndexEntry | null; dvr?: string }[]>(`${catalogueBase}/lineup?${query}`, signal);
  return rows.filter(row => !stationNumber || row.number === stationNumber).map(({ id, number, title, stream, dvr }) => {
    const item = stream ? indexProgramme(stream, locale) : undefined;
    const channelId = (dvr ?? id).replaceAll('-', '');
    return { kind: 'live', artwork: '', language: 'English', detail: '', summary: '', ...item,
      ...(item && /^[a-f\d]{32}$/i.test(channelId) ? { source: { ...item.source, channelId } } : {}),
      id: `lineup-${id}`, title, channel: title, stationNumber: number, channelUnavailable: !stream,
      channelLogo: officialChannelLogo(title) ?? item?.channelLogo };
  });
}
export const trendingTitles = (locale: string, signal: AbortSignal) => json<IndexEntry[]>(`${catalogueBase}/trending?${new URLSearchParams({ language: locale })}`, signal);

function providerId(source: Source) {
  return source.kind === 'episodes' ? `series:${source.series}` : `${source.kind}:${source.id}`;
}

export async function detailRatings(source: Source, signal: AbortSignal, locale: string) {
  const details = await json<Partial<IndexEntry>>(`${catalogueBase}/ratings?${new URLSearchParams({ id: providerId(source), language: locale })}`, signal);
  return { ...details, ratings: ratingEntries(details), runtime: minutes(details.duration) || minutes(details.providerDuration) };
}

const filmCollections = new Map<string, { expires: number; items: Programme[] }>();
const collectionKey = (source: Source, locale: string) => `${locale}:${providerId(source)}`;

export function cachedFilmCollection(source: Source, locale: string) {
  const cached = filmCollections.get(collectionKey(source, locale));
  if (cached && cached.expires > Date.now()) return cached.items;
}

export async function fullFilmCollection(source: Source, signal: AbortSignal, locale: string) {
  const cached = cachedFilmCollection(source, locale);
  if (cached) return cached;
  const rows = await json<IndexEntry[]>(`${catalogueBase}/collection?${new URLSearchParams({ id: providerId(source), language: locale })}`, signal);
  const items = rows.map(item => indexProgramme(item, locale));
  filmCollections.set(collectionKey(source, locale), { expires: Date.now() + 30 * 60_000, items });
  if (filmCollections.size > 128) filmCollections.delete(filmCollections.keys().next().value!);
  return items;
}

export function useWorkDescription(item?: Programme) {
  const locale = document.documentElement.lang || 'en';
  const source = fullSource(item);
  const id = source && (source.kind === 'movies' || source.kind === 'series') ? providerId(source) : undefined;
  const key = `${locale}:${id}`;
  const [localized, setLocalized] = useState<{ key: string; providerSummary?: string }>();
  useEffect(() => {
    if (!id) return;
    const request = new AbortController();
    void json<Pick<IndexEntry, 'providerSummary'>>(`${catalogueBase}/description?${new URLSearchParams({ id, language: locale })}`, request.signal)
      .then(details => { if (!request.signal.aborted) setLocalized({ key, ...details }); }).catch(() => {});
    return () => request.abort();
  }, [id, locale, key]);
  return localized?.key === key && localized.providerSummary || item?.summary || '';
}

export async function fullMovieRuntime(source: Source, signal: AbortSignal) {
  const id = `movies:${source.id}`;
  const stored = await json<{ duration?: number | string }>(`${catalogueBase}/title?${new URLSearchParams({ id })}`, signal).catch(() => undefined);
  const length = mediaSeconds(stored?.duration);
  if (length > 600) return length;
  const verified = await json<{ duration?: number | string; providerDuration?: number }>(`${catalogueBase}/ratings?${new URLSearchParams({ id })}`, signal);
  return mediaSeconds(verified.duration) || mediaSeconds(verified.providerDuration);
}

export function mediaSeconds(value?: number | string) {
  if (!value) return 0;
  const parts = String(value).split(':').map(Number);
  if (!parts.every((part) => Number.isFinite(part) && part >= 0)) return 0;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

export function stableVodRuntime(reported: number, expected: number) {
  if (!reported) return expected;
  return expected >= 600 && reported > 0 && Math.abs(reported * 60 - expected) <= 120 ? expected : reported;
}
const legacyUkStations: Record<string, string> = {
  'bbc one northern ireland': 'BBC One NI', 'bbc one london': 'BBC One London', 'bbc two': 'BBC Two',
  'bbc four': 'BBC Four', 'bbc news': 'BBC News', 'bbc alba': 'BBC Alba', 'bbc scotland': 'BBC Scotland',
  'itv1': 'ITV1', 'itv2': 'ITV2', 'itv3': 'ITV3', 'itv4': 'ITV4', 'channel 4': 'Channel 4', '5': 'Channel 5',
  'e4': 'E4', '4seven': '4seven', 'food network': 'Food Network', 'hgtv': 'HGTV', 'u&dave': 'Dave',
  'quest': 'Quest', 'sky sports main event': 'Sky Sports Main Event',
};
const stationKey = (title: string) => title.normalize('NFKC').toLowerCase().replace(/[◉●]/gu, '')
  .replace(/(?:\s+(?:raw|fhd|uhd|hd|sd|[248]k|\d{3,4}p))+\s*$/i, '').trim();

const guideStationName = (title: string) => title.normalize('NFKC').trim()
  .replace(/^(?:(?:NOW|VIP)\s*:\s*)+/i, '')
  .replace(/(?:\s+(?:\(BK\d+\)|RAW|HEVC|FHD|UHD|HD|SD|[248]K|\d{3,4}p|&))+\s*$/i, '')
  .replace(/^(Sky Sports Main Event)s$/i, '$1')
  .trim();

function guideEditionGroup(entry: IndexEntry) {
  const guide = entry.guideId?.trim().toLowerCase();
  const name = guideStationName(entry.title).toLowerCase().replace(/\s+/g, ' ');
  if (entry.kind === 'live' && name === 'sky sports main event' && (!guide || guide === 'skysportsmainevent.uk')) {
    return `guide:${JSON.stringify(['skysportsmainevent.uk', name])}`;
  }
  if (entry.kind === 'live' && guide && name && !/^(?:none|null|dummy|unknown|0)$/i.test(guide)) {
    return `guide:${JSON.stringify([guide, name])}`;
  }
}

export function sameLegacyStation(legacy: string, indexed: string) {
  const name = legacyUkStations[stationKey(legacy)];
  return typeof name === 'string' && stationKey(name) === stationKey(guideStationName(indexed));
}

export function identifyNativeStation(item: Programme, lineup: Programme[]): Programme {
  const source = geetaSource(item);
  if (item.kind !== 'live' || !source?.channelId || source.full || !item.channel) return item;
  const canonicalName = legacyUkStations[stationKey(item.channel)];
  if (!canonicalName) return item;
  const name = stationKey(canonicalName);
  const matches = new Map<string, Programme>();
  for (const station of lineup) {
    const group = geetaSource(station)?.stationEditionGroup;
    if (station.kind === 'live' && group && station.stationNumber && Number(station.stationNumber) < 1000 &&
        stationKey(guideStationName(station.channel ?? station.title)) === name) matches.set(group, station);
  }
  if (matches.size !== 1) return item;
  const [stationEditionGroup, station] = matches.entries().next().value!;
  return { ...item, stationNumber: station.stationNumber,
    source: { ...source, stationNumber: station.stationNumber, stationEditionGroup, hasGuide: Boolean(source.start) || source.hasGuide } } as GeetaProgramme;
}

export function indexedNativeStationName(item: Programme) {
  const source = geetaSource(item);
  return item.kind === 'live' && source?.channelId && !source.full && item.channel ? legacyUkStations[stationKey(item.channel)] : undefined;
}

export async function catalogueStation(name: string, signal: AbortSignal, locale: string) {
  const query = new URLSearchParams({ kind: 'live', q: name, limit: '80', region: 'england' });
  const { items } = await json<{ items: IndexEntry[] }>(`${catalogueBase}?${query}`, signal);
  const matches = new Map<string, IndexEntry>();
  for (const entry of items) {
    if (!entry.stationEditionGroup || !entry.stationNumber || Number(entry.stationNumber) >= 1000 ||
        !/^live:\d+$/.test(entry.id) || stationKey(guideStationName(entry.title)) !== stationKey(name)) continue;
    const group = typeof entry.stationEditionGroup === 'string' ? entry.stationEditionGroup : JSON.stringify(entry.stationEditionGroup);
    const previous = matches.get(group);
    if (!previous || entry.hasGuide && !previous.hasGuide) matches.set(group, entry);
  }
  if (matches.size !== 1) return;
  return indexProgramme(matches.values().next().value!, locale);
}

export async function fullLiveSource(channel: string): Promise<Source | undefined> {
  const key = stationKey(channel);
  if (!Object.hasOwn(legacyUkStations, key)) return;
  const name = legacyUkStations[key];
  const query = new URLSearchParams({ kind: 'live', q: name, limit: '120' });
  const result = await json<{ items: IndexEntry[] }>(`${catalogueBase}?${query}`, AbortSignal.timeout(3000));
  const found = result.items.filter((entry) => /^live:\d+$/.test(entry.id) && /^UK\s*\|/i.test(entry.category ?? '') &&
    stationKey(entry.title) === stationKey(name));
  const selected = found.find((entry) => /\| GENERAL\b/.test(entry.category ?? '')) ?? found[0];
  if (selected) return { kind: 'live', id: selected.id.slice(5) };
}

export function preferLanguage<T extends { language?: string }>(items: T[], locale = 'en') {
  const weight = (item: T) => item.language === locale ? 0 : item.language ? 2 : 1;
  return [...items].sort((a, b) => weight(a) - weight(b));
}

const recentQueries = new Map<string, { until: number; items: IndexEntry[] }>();

export async function fullSearch(query: string, signal: AbortSignal, locale: string, broader: string | undefined,
    update: (items: IndexEntry[]) => void) {
  const categories = ['live', 'movies', 'series'];
  const results = new Map<string, IndexEntry[]>();
  await Promise.all(categories.map(async kind => {
    async function lookup(q: string) {
      const region = guideRegion();
      const key = `${region}:${kind}:${q.toLocaleLowerCase()}`;
      const cached = recentQueries.get(key);
      if (cached && cached.until > Date.now()) return cached.items;
      const { items } = await json<{ items: IndexEntry[] }>(`${catalogueBase}?${new URLSearchParams({ kind, q, limit: '40', region })}`, signal);
      if (!Array.isArray(items)) return [];
      if (recentQueries.size >= 36) recentQueries.delete(recentQueries.keys().next().value!);
      recentQueries.set(key, { until: Date.now() + 30_000, items });
      return items;
    }
    let items = await lookup(query).catch(() => []);
    if (!items.length && broader && !signal.aborted) items = await lookup(broader).catch(() => []);
    if (signal.aborted) return;
    results.set(kind, items);
    update(preferLanguage(categories.flatMap(category => results.get(category) ?? []), locale));
  }));
}

function minutes(value?: number | string) {
  if (typeof value === 'number') return Math.round(value / 60);
  if (!value) return 0;
  const parts = value.split(':').map(Number);
  if (parts.some(part => !Number.isFinite(part))) return 0;
  return parts.length === 1 ? parts[0] : Math.round(parts.reduce((total, part) => total * 60 + part, 0) / 60);
}

function ratingEntries(entry: Partial<IndexEntry>) {
  const ratings: [string, string][] = [];
  for (const [label, score, scale] of [['IMDb', entry.imdbScore, 10], ['TMDb', entry.tmdbScore, 10],
    ['Rotten Tomatoes', entry.rottenScore, 100], ['Community rating', entry.communityScore, 10]] as const) {
    if (score != null && score >= (scale === 100 ? 0 : 0.1) && score <= scale) ratings.push([label, scale === 100 ? `${score}%` : `${score} / 10`]);
  }
  return ratings;
}

const displayLanguages = new Map<string, Intl.DisplayNames>();

function languageNames(codes: string[], locale: string) {
  if (!codes.length) return [];
  let names = displayLanguages.get(locale);
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' });
    displayLanguages.set(locale, names);
  }
  return codes.filter(code => /^[a-z]{2,3}$/i.test(code) && !/^(und|unk|mul|zxx)$/i.test(code)).flatMap(code => names.of(code) || []);
}

export function editionFlags(entry: EditionFacts, locale: string): NonNullable<Programme['mediaFlags']> {
  const flags: NonNullable<Programme['mediaFlags']> = [];
  const names = (codes: string[]) => languageNames(codes, locale);
  const tagged = entry.streamInspection === 'source' ? entry.versionAudio ?? [] :
    entry.versionAudio?.length ? entry.versionAudio : entry.language ? [entry.language] : [];
  const audio = names(tagged);
  const subtitles = names(entry.versionSubtitles ?? []);
  const quality = entry.sourceHeight ? entry.sourceHeight >= 4320 ? '8K' : entry.sourceHeight >= 2160 ? '4K' : `${entry.sourceHeight}p` : entry.quality;
  if (quality) flags.push({ code: quality, name: `Video quality ${quality}` });
  if (entry.captionsAvailable || subtitles.length) flags.push({ code: 'CC', name: 'Closed captions', languages: subtitles });
  if (audio.length) flags.push({ code: entry.versionAudio?.[0]?.toUpperCase() || entry.language?.toUpperCase() || 'AUDIO', name: `Audio in ${audio.join(', ')}`, label: audio[0], languages: audio });
  return flags;
}

function editionDetails(entry: EditionFacts) {
  const sourceResolution = entry.sourceWidth && entry.sourceHeight ? `${entry.sourceWidth} × ${entry.sourceHeight}` : undefined;
  const subtitleStatus = entry.streamInspection === 'source' && entry.subtitleTrackCount === 0 ? 'none' as const : undefined;
  return { container: entry.container, videoCodec: entry.videoCodec, sourceResolution, subtitleStatus };
}

export function indexProgramme(entry: IndexEntry, locale = 'en'): GeetaProgramme {
  const key = entry.id.split(':')[1];
  const runtime = minutes(entry.duration) || minutes(entry.providerDuration);
  const guideGroup = guideEditionGroup(entry);
  const title = entry.kind === 'live' ? locale === 'en' && entry.englishName ||
    (guideGroup ? guideStationName(entry.title) : entry.title) : entry.providerTitle || entry.title;
  const listedLogo = entry.kind === 'live' ? officialChannelLogo(title) : undefined;
  return { id: `xc-${entry.kind}-${key}`, kind: entry.kind, title, channel: entry.kind === 'live' ? title : undefined, stationNumber: entry.stationNumber,
    channelLogo: entry.dispatcharrLogo || listedLogo || entry.channelLogo,
    channelLogoFallback: (entry.dispatcharrLogo ? listedLogo : undefined) || listedLogo && entry.channelLogo || entry.versionLogo, artwork: '', imageUrl: entry.artwork,
    language: 'English', lang: entry.versionAudio?.[0] || entry.language, summary: entry.providerSummary || entry.summary || '', detail: runtime ? formatDuration(runtime) : '', mediaFlags: editionFlags(entry, locale),
    otherEditions: entry.cardVersions?.map(version => ({ id: version.id, flags: editionFlags(version, locale), playbackObserved: version.playbackObserved,
      sourceHeight: version.sourceHeight, audio: version.versionAudio, details: editionDetails(version) })),
    source: { full: { kind: entry.kind, id: key, runtime: mediaSeconds(entry.duration) || mediaSeconds(entry.providerDuration) || undefined,
      archiveDays: entry.archiveDays, segments: entry.segments },
      runtime, position: 0, year: entry.year || entry.providerYear, added: entry.added, trendingRank: entry.trendingRank,
      tmdb: /^[1-9]\d*$/.test(String(entry.tmdb ?? '')) ? String(entry.tmdb) : undefined,
      collectionId: entry.collectionId,
      imdb: /^tt\d{5,12}$/.test(entry.imdb ?? '') ? entry.imdb : undefined,
      stationKey: entry.stationKey,
      stationEditionGroup: Array.isArray(entry.stationEditionGroup) ? JSON.stringify(entry.stationEditionGroup) : entry.stationEditionGroup || guideGroup,
      hasGuide: entry.hasGuide || entry.publicGuide || undefined,
      audioLanguages: entry.versionAudio, videoHeight: entry.sourceHeight, playbackObserved: entry.playbackObserved, verifiedEdition: entry.streamInspection === 'source',
      seriesId: entry.kind === 'series' ? `xc-series-${key}` : undefined, archiveDays: entry.archiveDays,
      genres: [entry.genre, entry.category].filter((part): part is string => Boolean(part)), locale,
      details: { genre: entry.genre, cast: entry.cast, director: entry.director, studio: entry.studio, country: entry.providerCountry,
        originalLanguage: entry.originalLanguage ? languageNames([entry.originalLanguage], locale)[0] : undefined,
        ...editionDetails(entry), edition: entry.edition, dynamicRange: entry.dynamicRange,
        year: entry.year || entry.providerYear ? String(entry.year || entry.providerYear) : undefined, age: entry.certification, ratings: ratingEntries(entry) } } };
}

const recentVersions = new Map<string, { until: number; entries: IndexEntry[] }>();

export async function fullVersions(source: Source, signal: AbortSignal, locale: string, stationGroup?: string) {
  if (!['live', 'movies', 'series'].includes(source.kind)) return [];
  const id = `${source.kind}:${source.id}`;
  const region = guideRegion();
  const key = JSON.stringify([id, region, stationGroup]);
  const cached = recentVersions.get(key);
  if (cached && cached.until > Date.now()) return cached.entries.map(entry => indexProgramme(entry, locale));
  const readVersions = json<IndexEntry[]>(`${catalogueBase}/versions?${new URLSearchParams({ id, region })}`, signal);
  const readGuideCopies = source.kind === 'live' && stationGroup?.startsWith('guide:') ? (() => {
    const [, name] = JSON.parse(stationGroup.slice(6)) as [string, string];
    const query = new URLSearchParams({ kind: 'live', q: name, limit: '120' });
    return json<{ items: IndexEntry[] }>(`${catalogueBase}?${query}`, signal)
      .then(({ items }) => items.filter(entry => guideEditionGroup(entry) === stationGroup)).catch(() => []);
  })() : Promise.resolve([]);
  const [verified, guide] = await Promise.all([readVersions.catch(error => {
    if (source.kind !== 'live' || !stationGroup?.startsWith('guide:')) throw error;
    return [] as IndexEntry[];
  }), readGuideCopies]);
  const entries = [...new Map([...guide, ...verified].map(entry => [entry.id, entry])).values()];
  if (recentVersions.size >= 48) recentVersions.delete(recentVersions.keys().next().value!);
  recentVersions.set(key, { until: Date.now() + 30_000, entries });
  return entries.map(entry => indexProgramme(entry, locale));
}

export function indexEpisode(show: Programme, episode: FullEpisode): GeetaProgramme {
  const root = (show as GeetaProgramme).source;
  const title = episode.title;
  const runtime = minutes(episode.duration);
  return { ...show, id: `xc-episodes-${root.full!.id}-${episode.id}`, summary: episode.summary || show.summary,
    mediaFlags: editionFlags(episode, root.locale ?? 'en'),
    detail: runtime ? formatDuration(runtime) : show.detail, imageUrl: episode.artwork || show.imageUrl,
    source: { ...root, runtime, attribution: episode.attribution, videoHeight: episode.sourceHeight, playbackObserved: episode.playbackObserved,
      full: { kind: 'episodes', id: episode.id, series: root.full!.id, runtime: episode.duration, segments: episode.segments },
      details: { ...root.details, ...editionDetails(episode), edition: undefined, dynamicRange: undefined, ratings: root.details?.ratings ?? [] },
      episode: { season: episode.season, number: episode.episode, title, summary: episode.summary, seriesTitle: show.title } } };
}

export function indexAiring(channel: Programme, airing: Airing, now = Date.now()): GeetaProgramme {
  const root = (channel as GeetaProgramme).source;
  const start = airing.start * 1000;
  const end = airing.end * 1000;
  const format = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  const archive = end <= now;
  return { ...channel, id: `xc-airing-${root.full!.id}-${airing.id}`, kind: archive ? 'replay' : 'live', eligible: archive && airing.archive,
    title: airing.title || channel.title, summary: airing.summary, detail: `${format.format(start)}–${format.format(end)}`,
    source: { ...root, programmeId: undefined, start, end, runtime: Math.round((end - start) / 60_000), full: archive ?
      { kind: 'archive', id: root.full!.id, start: airing.id, runtime: (end - start) / 1000 } : root.full } };
}
