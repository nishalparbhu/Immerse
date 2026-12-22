import { byId, labels } from '../../src/prototypes/shared-homepages/catalogue';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import type { GeetaProgramme } from './geeta-catalogue';
import contract from './contract.json';
import { isEpisodePlaceholder } from './metadata-locale';

export const homeViews = [
  { value: 'explore', label: 'Explore' }, { value: 'live', label: labels.live }, { value: 'replay', label: labels.replay },
  { value: 'movies', label: labels.movies }, { value: 'series', label: labels.series },
] as const;
export type HomeView = typeof homeViews[number]['value'];

const rows = {
  live: { label: 'Live TV', kind: 'live', ids: ['coast', 'bulletin', 'derby', 'street', 'cliff', 'open-water', 'market-live'] },
  replay: { label: 'Catch-up', kind: 'replay', ids: ['jazz', 'crossing', 'market-replay', 'earlier-news', 'morning-replay'] },
  movies: { label: 'Movies', kind: 'movies', ids: ['local', 'last-screening', 'harbour', 'lanterns', 'winter-train', 'tideline', 'market-movie'] },
  series: { label: 'Series', kind: 'series', ids: ['summit', 'night-ferry', 'vendors', 'signal-series', 'night-line', 'coastal-series', 'floodlights'] },
  resume: { label: 'Continue watching', kind: null, ids: ['jazz', 'local', 'summit', 'vendors', 'harbour', 'morning-replay'] },
  coastal: { label: 'Stories from the coast', kind: null, ids: ['cliff', 'tideline', 'crossing', 'coastal-series', 'harbour', 'open-water'] },
  stations: { label: 'Coastal channels', kind: 'live', ids: ['cliff', 'open-water', 'coast', 'derby'] },
  recent: { label: 'Recently aired', kind: 'replay', ids: ['earlier-news', 'morning-replay', 'market-replay', 'jazz'] },
  features: { label: 'Independent films', kind: 'movies', ids: ['winter-train', 'lanterns', 'harbour', 'tideline'] },
  episodes: { label: 'Next episodes', kind: 'series', ids: ['summit', 'vendors', 'signal-series', 'night-line'] },
  discovery: { label: 'Recommended titles', kind: null, ids: ['local', 'bulletin', 'jazz', 'summit'] },
} as const;
export type RowId = keyof typeof rows;
export const homeRows: Record<HomeView, readonly RowId[]> = {
  explore: ['live', 'replay', 'resume', 'coastal', 'movies', 'series'],
  live: ['live', 'stations'], replay: ['replay', 'recent'], movies: ['movies', 'features'], series: ['series', 'episodes'],
};

export function rowFor(id: RowId, items: Programme[]) {
  const { label, kind, ids } = rows[id];
  const first = selectItems(ids, items);
  const seen = new Set(first.map((item) => item.id));
  const more = items.filter((item) => !seen.has(item.id) && (kind ? item.kind === kind :
    id === 'resume' ? Boolean(viewing[item.id] || (item as Partial<GeetaProgramme>).source?.position) : id === 'coastal' ? ['tide', 'signal'].includes(item.artwork) : true));
  const shelf = [...first, ...more];
  if (id !== 'series') return { label, items: shelf };
  const shows = new Map<string, Programme>();
  for (const item of shelf) {
    const source = (item as Partial<GeetaProgramme>).source;
    const key = source?.seriesId ?? item.id;
    const current = shows.get(key) as Partial<GeetaProgramme> | undefined;
    if (!current || (source && !current.source?.position && (source.position || precedes(source.episode, current.source?.episode)))) {
      shows.set(key, item);
    }
  }
  return { label, items: [...shows.values()] };
}

function precedes(episode?: EpisodeNumber, current?: EpisodeNumber) {
  return Boolean(episode && current &&
    (episode.season < current.season || episode.season === current.season && episode.number < current.number));
}
export function recommendationsFor(items: Programme[]) {
  const picks = ['coast', 'local', 'jazz', 'summit', 'bulletin', 'lanterns', 'morning-replay', 'signal-series'];
  return selectItems(picks, items).filter((item) => item.kind !== 'replay' || item.eligible).slice(0, contract.home.items);
}

function selectItems(ids: readonly string[], items: Programme[]) {
  return ids.flatMap((id) => {
    const item = items.find((entry) => entry.id === id);
    return item ? [item] : [];
  });
}

export const homeFixtures: Programme[] = [
  byId('earlier-news'),
  { id: 'open-water', kind: 'live', title: 'Open Water', artwork: 'tide', summary: 'A winter patrol follows the current beyond the harbour.', detail: '19:20–20:10', channel: 'Coastline One', language: 'English', eligible: true },
  { id: 'market-live', kind: 'live', title: 'The Evening Market', artwork: 'market', summary: 'A live tour of the stalls and kitchens by the water.', detail: '19:15–20:00', channel: 'Raasta', language: 'Hindi', eligible: true },
  { id: 'morning-replay', kind: 'replay', title: 'First Coffee', artwork: 'market', summary: 'Before opening time, a harbour café fills with regulars.', detail: 'Available for 3 days', channel: 'Room Tone', language: 'English', eligible: true },
  { id: 'lanterns', kind: 'movies', title: 'Paper Lanterns', artwork: 'market', summary: 'A street photographer returns to the neighbourhood where she grew up.', detail: '1 h 42 min', language: 'Hindi' },
  { id: 'winter-train', kind: 'movies', title: 'The Winter Line', artwork: 'train', summary: 'A railway crew races a snowstorm to bring a stranded village home.', detail: '1 h 51 min', language: 'English' },
  { id: 'tideline', kind: 'movies', title: 'Tideline', artwork: 'tide', summary: 'A diver rebuilds a boat with the help of a reluctant neighbour.', detail: '1 h 36 min', language: 'English' },
  { id: 'market-movie', kind: 'movies', title: 'After the Last Stall', artwork: 'market', summary: 'Two traders take very different paths after their final market day.', detail: '1 h 48 min', language: 'Hindi' },
  { id: 'last-screening', kind: 'movies', title: 'The Last Screening', artwork: 'jazz', summary: 'A projectionist uncovers an unfinished film on the eve of the cinema’s final show.', detail: '1 h 47 min', language: 'English' },
  { id: 'night-ferry', kind: 'series', title: 'The Night Ferry', artwork: 'tide', summary: 'A ferry crew connects a string of islands through the long winter nights.', detail: 'Season 1 · 3 episodes', language: 'English' },
  { id: 'signal-series', kind: 'series', title: 'The Signal Keepers', artwork: 'signal', summary: 'A small radio team follows messages carried across the coast.', detail: 'Season 1 · 5 episodes', language: 'Welsh' },
  { id: 'night-line', kind: 'series', title: 'Night Line', artwork: 'train', summary: 'Follow the railway workers who keep the region moving after midnight.', detail: 'Season 1 · 6 episodes', language: 'English' },
  { id: 'coastal-series', kind: 'series', title: 'Living on the Edge', artwork: 'tide', summary: 'Stories of people making a life on the coast.', detail: 'Season 1 · 4 episodes', language: 'English' },
  { id: 'floodlights', kind: 'series', title: 'Beyond the Floodlights', artwork: 'derby', summary: 'Behind the scenes with a grassroots football club.', detail: 'Season 1 · 5 episodes', language: 'English' },
  ...fixtureGroup('live', [
    ['weather-watch', 'Weather Watch', 'bulletin', 'A live look at the changing forecast.', '19:30–20:00', 'Janvaani News'],
    ['harbour-hour', 'Harbour Hour', 'signal', 'Stories from the western harbour, as they happen.', '19:00–20:00', 'Sianel Traeth'],
    ['extra-time', 'Extra Time', 'derby', 'Reaction and analysis from the touchline.', '19:35–20:15', 'Fieldside'],
  ]),
  ...fixtureGroup('replay', [
    ['first-light-replay', 'First Light', 'signal', 'An early visit to the coast as the weather breaks.', 'Available for 2 days', 'Sianel Traeth'],
    ['warm-up', 'The Warm-up', 'derby', 'The stories behind the weekend’s fixtures.', 'Available for 5 days', 'Fieldside'],
    ['quiet-set', 'The Quiet Set', 'jazz', 'A trio plays the final set of the evening.', 'Available for 4 days', 'Room Tone'],
    ['after-the-tide', 'After the Tide', 'tide', 'Walk the shore with the people who know it best.', 'Available until tomorrow', 'Coastline One'],
    ['news-review', 'News Review', 'bulletin', 'The headlines and the stories behind them.', 'Available for 2 days', 'Janvaani News'],
  ]),
  ...fixtureGroup('movies', [
    ['tide-letter', 'Letters to the Sea', 'tide', 'A packet of old letters brings a family home.', '1 h 44 min'],
    ['after-hours', 'After Hours', 'jazz', 'An unlikely friendship begins after a late set.', '1 h 29 min'],
    ['white-night', 'White Night', 'summit', 'An overnight rescue puts a small mountain town to the test.', '1 h 50 min'],
    ['home-leg', 'The Home Leg', 'derby', 'A former player returns for one last match.', '1 h 34 min'],
  ]),
  ...fixtureGroup('series', [
    ['market-mornings', 'Market Mornings', 'market', 'Follow the daily lives of the people who open the market.', 'Season 1 · 5 episodes'],
    ['view-from-the-coast', 'The View from the Coast', 'tide', 'Every episode follows a different coastal community.', 'Season 1 · 6 episodes'],
    ['second-set', 'Second Set', 'jazz', 'A music venue and its regulars find a new home.', 'Season 1 · 4 episodes'],
    ['northbound', 'Northbound', 'train', 'A rail crew learns a new route and its people.', 'Season 1 · 5 episodes'],
  ]),
];

function fixtureGroup(kind: Programme['kind'], entries: [string, string, string, string, string, string?][]): Programme[] {
  return entries.map(([id, title, artwork, summary, detail, channel]) => ({ id, kind, title, artwork, summary, detail, channel,
    language: channel === 'Sianel Traeth' ? 'Welsh' : channel === 'Janvaani News' ? 'Hindi' : 'English', eligible: Boolean(channel) }));
}

const stations: Readonly<Record<string, { mark: string; tone: string; logo?: string }>> = {
  'Coastline One': { mark: 'C1', tone: '#306176' },
  'Janvaani News': { mark: 'JN', tone: '#803e3a', logo: 'janvaani-news.svg' },
  Fieldside: { mark: 'FS', tone: '#38634c' }, Raasta: { mark: 'R', tone: '#854f25' },
  'Sianel Traeth': { mark: 'ST', tone: '#495c79' }, 'Room Tone': { mark: 'RT', tone: '#6e4d73' },
};
type EpisodeNumber = { season: number; number: number; title: string; summary?: string };
const viewing: Readonly<Partial<Record<string, { position: number; duration: number; episode?: EpisodeNumber }>>> = {
  jazz: { position: 24, duration: 62 }, local: { position: 57, duration: 98 },
  summit: { position: 18, duration: 49, episode: { season: 1, number: 2, title: 'Winter Station' } },
  'night-ferry': { position: 16, duration: 47, episode: { season: 1, number: 2, title: 'The Crossing' } },
  vendors: { position: 32, duration: 51, episode: { season: 1, number: 3, title: 'The Night Shift' } },
  harbour: { position: 16, duration: 84 }, 'morning-replay': { position: 10, duration: 42 },
  'winter-train': { position: 51, duration: 111 }, 'coastal-series': { position: 16, duration: 46, episode: { season: 1, number: 2, title: 'The Harbour' } },
  'quiet-set': { position: 14, duration: 54 }, 'white-night': { position: 25, duration: 110 },
};
const slateMinute = 19 * 60 + 45;
const minutes = (time: string) => {
  const [hours, mins] = time.split(':').map(Number);
  return hours * 60 + mins;
};

export function formatDuration(total: number) {
  const minutes = Number.isFinite(total) ? Math.max(0, Math.round(total)) : 0;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours} h${remainder ? ` ${remainder} min` : ''}` : `${remainder} min`;
}

export function mediaFacts(item: Programme, surface: 'resume' | 'shelf' | 'details' = 'resume') {
  const station = item.channel && (stations[item.channel] ?? Object.entries(stations).find(([name]) => item.channel?.startsWith(name))?.[1]);
  const resume = viewing[item.id];
  const source = (item as Partial<GeetaProgramme>).source;
  function watchDetail(runtime: number, position: number) {
    const minutesLeft = runtime - position;
    if (surface === 'resume' && (item.kind === 'movies' || item.kind === 'series')) {
      const secondsLeft = source?.remainingSeconds ?? minutesLeft * 60;
      if (secondsLeft <= 0) return item.detail;
      if (!source?.played && position > 0 && secondsLeft < 60) return 'Less than a minute left';
    }
    return `${formatDuration(minutesLeft)} left`;
  }
  if (source) {
    const now = Date.now();
    if (item.kind === 'live' && source.start && source.end && source.start <= now && now < source.end) {
      const minutesLeft = (source.end - now) / 60_000;
      return { station, detail: minutesLeft < 1 ? 'Less than a minute left' : `${formatDuration(minutesLeft)} left`,
        progress: 100 * (now - source.start) / (source.end - source.start), mode: 'Live programme', episode: undefined };
    }
    const progress = source.runtime && source.position ? 100 * source.position / source.runtime : undefined;
    return { station, detail: progress ? watchDetail(source.runtime, source.position) : item.detail,
      progress, mode: 'Watch progress', episode: source.episode };
  }
  if (item.kind === 'live') {
    const [start, end] = item.detail.split('–').map(minutes);
    if (start <= slateMinute && end > slateMinute) {
      return { station, detail: `${formatDuration(end - slateMinute)} left`, progress: Math.round(100 * (slateMinute - start) / (end - start)), mode: 'Live programme', episode: undefined };
    }
  }
  if (resume) return { station, detail: watchDetail(resume.duration, resume.position), progress: Math.round(100 * resume.position / resume.duration),
    mode: 'Watch progress', episode: resume.episode };
  return { station, detail: item.detail, progress: undefined, mode: '', episode: undefined };
}

export const viewingFor = (id: string) => viewing[id];
export const episodeLabel = ({ season, number }: EpisodeNumber) => ui(`Season ${season}, Episode ${number}`);
export function playerEpisode(episode: Pick<EpisodeNumber, 'number' | 'title'>) {
  const title = episode.title?.trim();
  return `${ui(`Episode ${episode.number}`)}${title && !/^episode\s+\d+$/i.test(title) ? ` – ${title}` : ''}`;
}
export function episodeCaption(episode: EpisodeNumber, separator = ' · ', abbreviated = false) {
  const name = episode.title.trim();
  const title = isEpisodePlaceholder(name, episode.season, episode.number) ? '' : name;
  const label = title && abbreviated ? `S${episode.season} E${episode.number}` : episodeLabel(episode);
  return title ? `${label}${separator}${title}` : label;
}
