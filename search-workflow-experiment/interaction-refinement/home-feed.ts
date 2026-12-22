import { catalogueBase, indexAiring, indexProgramme } from './full-media';
import type { Airing, IndexEntry } from './full-media';

export type HomeFeed = { schema: 1; generatedAt: number; titles: IndexEntry[]; airings: Record<string, Airing[]>; fallback?: true };
const key = catalogueBase + '/home';
const pilotFeed = 'http://127.0.0.1:19226/catalogue/home';
const cacheName = 'immerse-home-feed-v1';

function valid(feed: HomeFeed, maxAge = 30 * 60_000) {
  return feed?.schema === 1 && Array.isArray(feed.titles) && feed.airings && Number.isFinite(feed.generatedAt) && Date.now() - feed.generatedAt <= maxAge;
}

export async function cachedHomeFeed(): Promise<HomeFeed | undefined> {
  try {
    const response = await (await caches.open(cacheName)).match(key);
    const feed = await response?.json();
    if (valid(feed, 7 * 86400_000)) return feed;
  } catch {}
}

export async function fetchHomeFeed(signal: AbortSignal): Promise<HomeFeed | undefined> {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
  try {
    return await Promise.any([pilotFeed, key].map(async endpoint => {
      const response = await fetch(endpoint, { credentials: 'omit', signal: timeout });
      if (!response.ok) throw new Error('Home feed unavailable');
      const feed = await response.json();
      if (!valid(feed)) throw new Error('Invalid Home feed');
      return feed;
    }));
  } catch {}
}

export function retainHomeFeed(feed: HomeFeed) {
  const save = () => {
    if (!('caches' in globalThis)) return;
    void caches.open(cacheName).then(cache => cache.put(key, new Response(JSON.stringify(feed)))).catch(() => {});
  };
  if ('requestIdleCallback' in window) requestIdleCallback(save, { timeout: 1500 });
  else setTimeout(save, 0);
}

export function homeProgrammes(feed: HomeFeed, locale: string) {
  const now = Date.now();
  const titles = feed.titles.map(item => indexProgramme(item, locale));
  const airings = feed.titles.flatMap(({ id }, index) => (feed.airings[id] ?? [])
    .filter(item => item.start * 1000 <= now && (item.end * 1000 > now || item.archive && item.end * 1000 >= now - 172800000))
    .map(item => indexAiring(titles[index], item, now)));
  return { titles, airings };
}
