import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import type { GeetaProgramme } from './geeta-catalogue';

type SearchSource = Pick<GeetaProgramme['source'], 'start' | 'end' | 'stationNumber' | 'genres' | 'searchTerms'> & {
  details?: Pick<NonNullable<GeetaProgramme['source']['details']>, 'cast' | 'director' | 'country'>;
};
type SearchItem = Pick<Programme, 'id' | 'kind' | 'title' | 'channel' | 'original' | 'category' |
  'language' | 'lang' | 'detail' | 'summary' | 'stationNumber'> & { source?: SearchSource; audioLanguages?: string[] };

export function searchItem(item: Programme): SearchItem {
  const { id, kind, title, channel, original, category, language, lang, detail, summary, stationNumber, mediaFlags } = item;
  const source = (item as Partial<GeetaProgramme>).source;
  const { start, end, genres, searchTerms, stationNumber: sourceNumber, details } = source ?? {};
  return { id, kind, title, channel, original, category, language, lang, detail, summary, stationNumber,
    audioLanguages: mediaFlags?.flatMap(flag => flag.languages ?? []),
    source: source && { start, end, stationNumber: sourceNumber, genres, searchTerms,
      details: details && { cast: details.cast, director: details.director, country: details.country } } };
}

const aliases: Record<string, string[]> = { football: ['soccer'], soccer: ['football'], german: ['bundesliga'] };
const concepts = [
  ['match', 'game', 'fixture', 'clash'],
  ['speech', 'address', 'remarks'],
  ['commemoration', 'remembrance', 'memorial', 'tribute'],
  ['parade', 'procession', 'march'],
  ['election', 'polling', 'vote', 'ballot'],
  ['concert', 'recital', 'gig'],
  ['fireworks', 'pyrotechnics'],
  ['inauguration', 'swearing-in'],
  ['coronation', 'crowning'],
  ['soccer', 'football'],
];
const eventWords = new Set([...concepts.flat(), 'ceremony', 'championship', 'council', 'debate', 'final', 'cup', 'tournament']);
const equivalent = new Map(concepts.flatMap(group => group.map(word => [word, group] as const)));
const compoundConcepts = concepts.flat().filter(word => word.includes('-'));
const intentWords = new Set(['broadcast', 'coverage', 'live', 'on-air', 'telecast', 'tv', 'v', 'vs', 'versus']);
const fillers = new Set('a an and any are can could find for i in is it looking me of on please show some the to wanna want watch what whats with would you'.split(' '));
const timeWords = /\b(on now|right now|currently|on later|later today|today|tonight|tomorrow)\b/gi;
export const normalizeSearch = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export const searchTitleSpelling = (value: string) => value.replace(/\bspider(?:[\s‐‑–-]+)?man\b/gi, 'spider-man');
const searchable = new WeakMap<SearchItem, { title: string; text?: string; words?: string[]; programmeWords?: Set<string> }>();
const wordsIn = (text: string) => normalizeSearch(text).replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];

function searchFields(item: SearchItem) {
  const saved = searchable.get(item);
  if (saved) return saved;
  const fields = { title: searchTitleSpelling(normalizeSearch(item.title)) };
  searchable.set(item, fields);
  return fields;
}

export function searchIntent(query: string) {
  const raw = searchTitleSpelling(normalizeSearch(query.trim()));
  const dates = [...raw.matchAll(timeWords)].map(match => match[0]);
  const when = dates.includes('tomorrow') ? 'tomorrow' : dates.includes('tonight') ? 'tonight' :
    dates.some(word => ['on now', 'right now', 'currently'].includes(word)) ? 'now' :
      dates.some(word => ['on later', 'later today'].includes(word)) ? 'later' : dates.length ? 'today' : undefined;
  const words = wordsIn(raw.replace(timeWords, ' '));
  const terms = words.length > 1 ? words.filter(word => !fillers.has(word)) : words;
  const matchup = terms.some(word => ['v', 'vs', 'versus'].includes(word)) && terms.length >= 3;
  const eventTerms = terms.filter(word => !intentWords.has(word));
  const event = eventTerms.length >= 2 && (matchup || eventTerms.some(word => eventWords.has(word)));
  const subjects = eventTerms.filter(word => !eventWords.has(word));
  const guideText = event ? [...(subjects.length ? subjects : eventTerms), ...dates].join(' ') : query.trim();
  return { raw, when, terms, event, matchup, eventTerms, subjects, guideText, text: when ? terms.join(' ') : searchTitleSpelling(query.trim()),
    broader: terms.length && terms.length !== words.length ? [...terms].sort((a, b) => b.length - a.length)[0] : undefined,
    stationNumber: /^\d+(?:[.-]\d+)*$/.test(raw) ? raw : undefined };
}

type Intent = ReturnType<typeof searchIntent>;

function airtime(start: number | undefined, end: number | undefined, when: Intent['when'], now: number) {
  if (!when) return true;
  if (!start || !end || end <= now) return false;
  if (when === 'now') return start <= now;
  if (when === 'later' && start <= now) return false;
  const earliest = new Date(now);
  const latest = new Date(now);
  earliest.setHours(when === 'tonight' ? 17 : 0, 0, 0, 0);
  if (when === 'tomorrow') earliest.setDate(earliest.getDate() + 1);
  latest.setTime(earliest.getTime());
  latest.setDate(latest.getDate() + 1);
  latest.setHours(when === 'tonight' ? 5 : 0, 0, 0, 0);
  return start < latest.getTime() && end > earliest.getTime();
}

export function rankSearch(item: SearchItem, intent: Intent, fromGuide: boolean, now: number) {
  const source = item.source;
  const fields = searchFields(item);
  const { title } = fields;
  const number = item.stationNumber ?? source?.stationNumber;
  if (intent.stationNumber && number) return number === intent.stationNumber ? 0 : undefined;
  if (!airtime(source?.start, source?.end, intent.when, now)) return undefined;
  if (intent.stationNumber) return title.split(/[^\p{L}\p{N}.-]+/u).includes(intent.stationNumber) ? 2 : undefined;
  if (intent.event && (item.kind === 'live' || item.kind === 'replay')) {
    const programme = [item.title, item.original, item.summary].filter(Boolean).join(' ');
    const words = fields.programmeWords ??= new Set([...wordsIn(programme), ...compoundConcepts.filter(word => normalizeSearch(programme).includes(word))]);
    const matches = (word: string) => [word, ...(equivalent.get(word) ?? [])].some(candidate =>
      words.has(candidate) || words.has(candidate + 's'));
    if (intent.eventTerms.every(matches) || intent.matchup && intent.subjects.length >= 2 && intent.subjects.every(matches)) {
      if (source?.start && source.end && source.start <= now && source.end > now) return 0;
      return source?.start && source.start > now ? 1 : 2;
    }
    return undefined;
  }
  if (title === intent.raw) return 0;
  if (title.startsWith(intent.raw)) return 1;
  if (title.includes(intent.raw)) return 2;
  if (fromGuide || intent.when && !intent.terms.length) return 3;
  const text = fields.text ??= normalizeSearch([item.title, item.channel, item.original, item.category, source ? item.lang : item.language, item.detail,
    item.summary, source?.details?.cast, source?.details?.director, source?.details?.country,
    ...(source?.genres ?? []), ...(source?.searchTerms ?? []), ...(item.audioLanguages ?? []),
  ].filter(Boolean).join(' '));
  if (intent.terms.length && intent.terms.every(word => [word, ...(aliases[word] ?? [])].some(value => text.includes(value)))) return 3;
  return undefined;
}

export function searchShelfKind(item: SearchItem, now: number) {
  const start = item.source?.start;
  return item.kind === 'replay' && start && start > now ? 'live' : item.kind;
}

function nearWord(word: string, candidate: string) {
  if (candidate.startsWith(word)) return true;
  if (word.length < 3 || Math.abs(word.length - candidate.length) > 1) return false;
  const [short, long] = word.length < candidate.length ? [word, candidate] : [candidate, word];
  const first = [...short].findIndex((letter, index) => letter !== long[index]);
  if (first < 0) return true;
  if (short.length < long.length) return short.slice(first) === long.slice(first + 1);
  return short.slice(first + 1) === long.slice(first + 1) ||
    short[first] === long[first + 1] && short[first + 1] === long[first] && short.slice(first + 2) === long.slice(first + 2);
}

export function suggestsSearch(item: SearchItem, intent: Intent) {
  if (intent.when || intent.event || intent.stationNumber || !intent.terms.some(word => word.length >= 3)) return false;
  const fields = searchFields(item);
  const words = fields.words ??= normalizeSearch([item.title, item.channel, item.original].filter(Boolean).join(' ')).match(/[\p{L}\p{N}]+/gu) ?? [];
  return intent.terms.every(word => words.some(candidate => nearWord(word, candidate)));
}

export function searchCandidates(items: SearchItem[], term: string, verified: string[], now: number) {
  const intent = searchIntent(term);
  const verifiedIds = new Set(verified);
  const ranks: number[][] = [[], [], [], []];
  const fuzzy: number[] = [];
  const fuzzyCounts = new Map<string, number>();
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const score = rankSearch(item, intent, verifiedIds.has(item.id), now);
    if (score !== undefined) ranks[score].push(index);
    else {
      const kind = searchShelfKind(item, now);
      const count = fuzzyCounts.get(kind) ?? 0;
      if (count < 20 && suggestsSearch(item, intent)) {
        fuzzy.push(index);
        fuzzyCounts.set(kind, count + 1);
      }
    }
  }
  return { matches: ranks.flat(), fuzzy };
}
