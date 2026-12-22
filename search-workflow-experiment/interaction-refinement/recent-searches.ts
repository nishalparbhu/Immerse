import { useState } from 'react';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { shelfIdentity } from './media-editions';

const historyLimit = 50;

function storedTitles(key: string): Programme[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(entries)) return entries.filter(item => typeof item?.id === 'string' &&
      typeof item.title === 'string' && ['movies', 'series', 'live', 'replay'].includes(item.kind)).slice(0, historyLimit);
  } catch {}
  return [];
}

export function useRecentSearches(profile?: string) {
  const key = 'immerse-recent-searches:' + (profile || 'local');
  const [cache, setCache] = useState(() => ({ key, items: storedTitles(key) }));
  const items = cache.key === key ? cache.items : storedTitles(key);
  return { items, remember(item: Programme) {
    const identity = shelfIdentity([item, ...items]);
    const keyForItem = identity(item);
    const next = [item, ...items.filter(previous => identity(previous) !== keyForItem)].slice(0, historyLimit);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
    setCache({ key, items: next });
  } };
}
