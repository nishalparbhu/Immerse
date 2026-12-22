import type { Source } from './full-media';

const storageKey = 'immerse.observed-resolution.v1';
export const resolutionChanged = 'immerse-source-resolution';
const day = 86_400_000;
const validHeight = (height: number) => Number.isInteger(height) && height >= 144 && height <= 8640;
type Observation = { height: number; checked: number };

function load(): Map<string, Observation> {
  try {
    return new Map(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch { return new Map(); }
}

const observations = load();
const lifetime = (kind: string) => kind === 'live' ? day : 7 * day;
const sourceKey = (source: Source) => source.kind === 'episodes' ? `episodes:${source.series}:${source.id}` : `${source.kind}:${source.id}`;

export function observedHeight(key: string) {
  const reading = observations.get(key);
  if (reading && validHeight(reading.height) && Date.now() - reading.checked < lifetime(key.split(':')[0])) return reading.height;
  return undefined;
}

export function observeSourceHeight(source: Source, height: number) {
  if (!['live', 'movies', 'episodes'].includes(source.kind) || !validHeight(height)) return;
  const key = sourceKey(source);
  if ((observedHeight(key) ?? 0) >= height) return;
  observations.delete(key);
  observations.set(key, { height, checked: Date.now() });
  if (observations.size > 256) observations.delete(observations.keys().next().value!);
  try { localStorage.setItem(storageKey, JSON.stringify([...observations])); } catch {}
  window.dispatchEvent(new Event(resolutionChanged));
}

export function heightForSource(source?: Source) {
  return source && observedHeight(sourceKey(source));
}

export const resolutionLabel = (height: number) => height >= 4320 ? '8K' : height >= 2160 ? '4K' : `${height}p`;
