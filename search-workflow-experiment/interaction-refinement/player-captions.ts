export type PlayerTrack = { Index: number; DisplayTitle?: string; Language?: string; Title?: string; Codec?: string;
  IsForced?: boolean; IsHearingImpaired?: boolean; IsDefault?: boolean };

export type SubtitleIdentity = { title: string; imdb?: string; tmdb?: string; year?: number; season?: number; episode?: number };
export type SubtitleMatch = { status: 'found'; token: string } | { status: 'no-match' | 'unconfigured' | 'unavailable' };
export type SubtitleCue = { start: number; end: number; text: string };

const seconds = (value: string) => value.replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);

export function externalCues(track: string): SubtitleCue[] {
  return track.replace(/\r/g, '').trim().split(/\n\s*\n/).flatMap(block => {
    const timing = block.match(/^\s*(\d{1,3}:\d\d(?::\d\d)?[.,]\d{3})\s+-->\s+(\d{1,3}:\d\d(?::\d\d)?[.,]\d{3})[^\n]*\n([\s\S]+)$/m);
    if (!timing) return [];
    const start = seconds(timing[1]);
    const end = seconds(timing[2]);
    const text = timing[3].replace(/<[^>]+>/g, '').trim();
    return text && end > start && end <= 86_400 ? [{ start, end, text }] : [];
  });
}

const subtitlePath = '/immerse-pilot/subtitles';

export async function findSubtitle(identity: SubtitleIdentity, language: string, signal: AbortSignal): Promise<SubtitleMatch> {
  const query = new URLSearchParams({ title: identity.title, language });
  for (const field of ['imdb', 'tmdb', 'year', 'season', 'episode'] as const) {
    if (identity[field] !== undefined) query.set(field, String(identity[field]));
  }
  const response = await fetch(`${subtitlePath}/search?${query}`, { signal });
  return response.json();
}

export async function downloadSubtitle(token: string, signal: AbortSignal) {
  const response = await fetch(`${subtitlePath}/download?${new URLSearchParams({ token })}`, { signal });
  if (!response.ok) throw new Error('Subtitle download failed');
  const cues = externalCues((await response.json()).track);
  if (!cues.length) throw new Error('No subtitle cues');
  return cues;
}

const languageLabels = new Map<string, Intl.DisplayNames>();

export function captionOptions(tracks: PlayerTrack[], selected: number) {
  const locale = document.documentElement.lang || 'en';
  let displayLanguages = languageLabels.get(locale);
  if (!displayLanguages) {
    displayLanguages = new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' });
    languageLabels.set(locale, displayLanguages);
  }
  const choices = new Map<string, { track: PlayerTrack; label: string }>();
  for (const track of tracks) {
    const code = track.Language?.toLowerCase() ?? 'und';
    let normalized = code;
    try { normalized = new Intl.Locale(code).language; } catch {}
    const description = `${track.Title ?? ''} ${track.DisplayTitle ?? ''}`;
    const rendition = track.IsForced || /\b(forced|signs only)\b/i.test(description) ? 'forced' :
      track.IsHearingImpaired || /\b(SDH|hearing impaired|closed captions)\b/i.test(description) ? 'cc' : 'full';
    const key = `${normalized}:${rendition}`;
    const language = /^[a-z]{2,3}$/.test(normalized) && normalized !== 'und' ? displayLanguages.of(normalized) : undefined;
    const qualifier = rendition === 'cc' ? ui('Closed captions') : rendition === 'forced' ? ui('Forced') : '';
    const label = `${language ?? ui('Unknown language')}${qualifier ? ` (${qualifier})` : ''}`;
    const current = choices.get(key);
    if (!current || track.Index === selected || current.track.Index !== selected && track.IsDefault) choices.set(key, { track, label });
  }
  return [...choices].map(([key, option]) => ({ key, ...option }));
}

export function captionPreference(profile = 'default', value?: string) {
  const key = `immerse.caption-preference.${profile}`;
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key) ?? 'off';
  } catch { return 'off'; }
}

export function titleCaptionPreference(key: string, value?: string) {
  try {
    const entry = `immerse.title-captions.${key}`;
    if (value !== undefined) localStorage.setItem(entry, value);
    return localStorage.getItem(entry);
  } catch { return null; }
}

const subtitleCache = 'immerse-caption-tracks-v1';
const subtitleCacheUrl = (key: string) => new URL(`/immerse-pilot/saved-captions/${encodeURIComponent(key)}`, location.origin);

export async function readSavedSubtitle(key: string) {
  try {
    const response = await (await caches.open(subtitleCache)).match(subtitleCacheUrl(key));
    const cues: SubtitleCue[] | undefined = await response?.json();
    return cues?.length ? cues : undefined;
  } catch { return undefined; }
}

export async function saveSubtitle(key: string, cues: SubtitleCue[]) {
  try {
    await (await caches.open(subtitleCache)).put(subtitleCacheUrl(key), new Response(JSON.stringify(cues)));
  } catch {}
}
import { ui } from '../../src/prototypes/shared-homepages/ui-language';

