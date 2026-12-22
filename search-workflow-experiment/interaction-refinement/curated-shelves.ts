import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { uiMessage } from '../../src/prototypes/shared-homepages/ui-language';
import type { GeetaProgramme } from './geeta-catalogue';
import { rowFor } from './home-catalogue';
import type { HomeView } from './home-catalogue';
import { shelfIdentity } from './media-editions';

type Shelf = { id: string; label: string; items: Programme[] };

const source = (item: Programme) => (item as Partial<GeetaProgramme>).source;
const topics = [
  { id: 'sport', label: 'Sport', pattern: /\b(sports?|football|cricket|rugby|tennis|motorsport)\b/i },
  { id: 'news', label: 'News and current affairs', pattern: /\b(news|current affairs)\b/i },
  { id: 'comedy', label: 'Comedy', pattern: /\b(comedy|sitcom)\b/i },
  { id: 'drama', label: 'Drama', pattern: /\bdrama\b/i },
  { id: 'mystery', label: 'Crime and mysteries', pattern: /\b(crime|mystery|thriller)\b/i },
  { id: 'documentary', label: 'Documentaries', pattern: /\b(documentar\w*|factual|nature)\b/i },
  { id: 'family', label: 'For the family', pattern: /\b(family|children|kids|animation)\b/i },
  { id: 'food', label: 'Food and travel', pattern: /\b(food|cookery|cooking|travel)\b/i },
  { id: 'science', label: 'Science and technology', pattern: /\b(science|technology)\b/i },
  { id: 'music', label: 'Music and performance', pattern: /\b(music|musical|performing arts)\b/i },
];

function genres(item: Programme) {
  return [...(source(item)?.genres ?? []), item.category].filter((genre): genre is string => Boolean(genre));
}

const preferenceTags = (item: Programme) => new Set(genres(item).flatMap(genre => genre.toLowerCase().split(/[|,/]/)).map(tag => tag.trim()).filter(tag => tag.length > 2));

function ordered(items: Programme[], score: (item: Programme) => number | undefined) {
  return items.flatMap(item => {
    const rank = score(item) ?? 0;
    return rank > 0 ? [{ item, rank }] : [];
  }).sort((a, b) => b.rank - a.rank).map(({ item }) => item);
}

export function curatedShelves(view: HomeView, catalogue: Programme[], now = Date.now()) {
  const indexed = view === 'explore' ? catalogue : catalogue.filter((item) => item.kind === view);
  const shows = rowFor('series', indexed.filter((item) => item.kind === 'series')).items;
  const items = [...indexed.filter((item) => item.kind !== 'series'), ...shows];
  const identity = shelfIdentity(catalogue, true);
  const seen = new Set<string>();
  const shelves: Shelf[] = [];
  const add = (id: string, label: string, selection: Programme[], minimum = 2) => {
    if (selection.length < minimum || shelves.length >= 30) return;
    const candidates = new Map<string, Programme>();
    for (const item of selection) {
      const key = identity(item);
      if (!seen.has(key) && !candidates.has(key)) candidates.set(key, item);
      if (candidates.size === 48) break;
    }
    if (candidates.size < minimum) return;
    for (const key of candidates.keys()) seen.add(key);
    const picks = [...candidates.values()];
    shelves.push({ id, label, items: picks });
  };
  const progress = ordered(indexed, (item) => {
    const facts = source(item);
    return facts && !facts.played && facts.position > 0 ? facts.lastPlayed || 1 : 0;
  });
  const watched = ordered(indexed, (item) => source(item)?.lastPlayed);
  const watchedIds = new Set(watched.map(identity));
  const tastes = new Map<string, number>();
  for (const [index, item] of watched.slice(0, 40).entries()) for (const genre of preferenceTags(item)) {
    tastes.set(genre, (tastes.get(genre) ?? 0) + Math.min(5, Math.max(1, source(item)?.playCount ?? 0)) / (1 + index / 8));
  }
  add('resume', 'Continue watching', progress, 1);
  if (tastes.size) add('for-you', 'For you', ordered(items.filter(item => !watchedIds.has(identity(item))),
    (item) => [...preferenceTags(item)].reduce((score, genre) => score + (tastes.get(genre) ?? 0), 0)));
  add('recently-watched', 'Recently watched', watched.slice(0, 24), 1);
  add('trending', 'Trending this week', ordered(items, (item) => {
    const rank = source(item)?.trendingRank;
    return rank ? 1 / rank : 0;
  }));
  if (view === 'explore') {
    const groups = ['live', 'replay', 'movies', 'series'].map(kind => items.filter(item => item.kind === kind && !seen.has(identity(item))));
    add('discovery', 'Discover something new', Array.from({ length: 4 }, (_, index) => groups.flatMap(group => group.slice(index, index + 1))).flat());
  }
  const year = new Date(now).getFullYear();
  const recent = ordered(items.filter((item) => (source(item)?.added ?? 0) > now - 30 * 86400000), (item) => source(item)?.added);
  add('added', 'Recently added', recent);
  if (view === 'explore' || view === 'live') {
    add('ending', 'Ending soon', items.filter((item) => item.kind === 'live' && (source(item)?.end ?? 0) > now &&
      (source(item)?.end ?? 0) <= now + 20 * 60000).sort((a, b) => (source(a)?.end ?? 0) - (source(b)?.end ?? 0)));
  }
  if (view === 'explore' || view === 'replay') {
    add('recently-aired', 'Recently aired', ordered(items.filter((item) => item.kind === 'replay' &&
      (source(item)?.end ?? 0) > now - 48 * 3600000), (item) => source(item)?.end));
  }
  const tags = new Map(items.map(item => [item, genres(item)]));
  for (const { id, label, pattern } of topics) {
    add(id, label, items.filter((item) => tags.get(item)?.some((genre) => pattern.test(genre)) ||
      item.kind === 'live' && pattern.test(item.channel ?? '')));
  }
  add('uhd', 'In 4K', items.filter((item) => item.mediaFlags?.some(({ code }) => /4k|2160p|uhd/i.test(code))));
  add('new-releases', 'New releases', ordered(items.filter((item) => (source(item)?.year ?? 0) >= year - 1), (item) => source(item)?.year));
  add('classics', 'Classics', items.filter((item) => (source(item)?.year ?? Infinity) <= year - 20));
  add('short', 'Under 30 minutes', items.filter((item) => item.kind !== 'live' && (source(item)?.runtime ?? Infinity) < 30 && (source(item)?.runtime ?? 0) > 0));
  add('long', 'Over two hours', items.filter((item) => (source(item)?.runtime ?? 0) > 120));
  const byLanguage = new Map<string, Programme[]>();
  for (const item of items) {
    const language = item.mediaFlags?.find(({ name }) => name.startsWith('Audio in '))?.label;
    if (!language || !/^[\p{L}\p{M} -]{2,30}$/u.test(language)) continue;
    const group = byLanguage.get(language) ?? [];
    group.push(item);
    byLanguage.set(language, group);
  }
  [...byLanguage].sort((a, b) => b[1].length - a[1].length).slice(0, 6).forEach(([language, group], index) => {
    add(`language-${index}`, uiMessage('In {language}', { language }), group);
  });
  const categories = new Map<string, Map<string, Programme>>();
  for (const [item, itemGenres] of tags) for (const category of itemGenres) {
    if (!category.includes('|') || category.length > 44) continue;
    const parts = category.split('|').map(part => part.trim()).filter(Boolean);
    const label = parts.map(part => part.length <= 3 ? part.toUpperCase() : part.toLowerCase().replace(/\b\p{L}/gu, letter => letter.toUpperCase())).join(' · ');
    const group = categories.get(label) ?? new Map<string, Programme>();
    group.set(item.id, item);
    categories.set(label, group);
  }
  [...categories].filter(([, group]) => group.size >= 3).sort((a, b) => b[1].size - a[1].size).slice(0, 14)
    .forEach(([label, group]) => add(`category-${label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`, label, [...group.values()]));
  if (!shelves.length) add('picked', 'Worth a look', items.slice(0, 12), 1);
  return shelves.slice(0, 30);
}
