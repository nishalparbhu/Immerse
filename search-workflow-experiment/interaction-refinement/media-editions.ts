import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import type { GeetaProgramme } from './geeta-catalogue';
import { titleFlags } from '../../src/prototypes/premiere-navigation/model';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';
import { geetaSource } from './geeta-catalogue';
import { heightForSource, observedHeight, resolutionLabel } from './observed-resolution';

type Flags = NonNullable<Programme['mediaFlags']>;
type EditionCard = Programme & Partial<Pick<GeetaProgramme, 'otherEditions' | 'cardMediaFlags'>>;

function editionKeyFor(inventory: Programme[]) {
  const providerIds = new Map<string, Set<string>>();
  for (const item of inventory) {
    const source = geetaSource(item);
    if (!source?.imdb || !source.tmdb) continue;
    const id = `${item.kind}:${source.imdb}`;
    const candidates = providerIds.get(id) ?? new Set<string>();
    candidates.add(source.tmdb);
    providerIds.set(id, candidates);
  }
  return (item: Programme) => {
    const source = geetaSource(item);
    if (!source) return `item:${item.id}`;
    if (item.kind === 'live' && source.stationEditionGroup) return `station:${source.stationEditionGroup}`;
    if ((item.kind === 'movies' || item.kind === 'series') && !source.episode) {
      if (source.tmdb) return `${item.kind}:tmdb:${source.tmdb}`;
      if (source.imdb) {
        const aliases = providerIds.get(`${item.kind}:${source.imdb}`);
        if (aliases?.size === 1) return `${item.kind}:tmdb:${[...aliases][0]}`;
        if (!aliases?.size) return `${item.kind}:imdb:${source.imdb}`;
      }
    }
    return `item:${item.id}`;
  };
}

const namedHeights: Record<string, number> = { HD: 720, FHD: 1080, UHD: 2160, '2K': 1440, '4K': 2160, '8K': 4320 };

function resolution(item: Programme, flag?: Flags[number], useSource = true) {
  const quality = flag?.code ?? '';
  const source = geetaSource(item);
  return (useSource ? (source?.playbackObserved ? source.videoHeight : heightForSource(source?.full) ?? source?.videoHeight) : undefined) ??
    (namedHeights[quality.toUpperCase()] || Number(/^([0-9]+)p?$/i.exec(quality)?.[1]) || 0);
}

function editionRank(item: Programme, locale: string) {
  const source = geetaSource(item);
  const height = resolution(item, item.mediaFlags?.find(flag => flag.name.startsWith('Video quality')));
  return (source?.position ? 16000 : 0) + (source?.audioLanguages?.includes(locale) ? 8000 : item.lang === locale ? 4000 : 0) +
    (source?.verifiedEdition ? 2000 : 0) + (item.kind === 'live' && source?.start ? 1000 : 0) +
    (item.kind === 'live' && item.id.startsWith('lineup-') ? 1000 : 0) + Math.min(1500, height / 4);
}

const audioFlag = (flags: Flags) => flags.find(flag => flag.name.startsWith('Audio in '));
const subtitleFlag = (flags: Flags) => flags.find(flag => flag.code === 'CC');
const qualityFlag = (flags: Flags) => flags.find(flag => flag.name.startsWith('Video quality'));
const withObservedQuality = (flags: Flags, height?: number): Flags => {
  if (!height) return flags;
  const code = resolutionLabel(height);
  return [{ code, name: `Video quality ${code}` }, ...flags.filter(flag => !flag.name.startsWith('Video quality'))];
};
const editionFlags = (item: Programme) => {
  const source = geetaSource(item);
  return withObservedQuality(titleFlags(item), source?.playbackObserved ? undefined : heightForSource(source?.full));
};
const knownLanguage = (name: string) => name && !/^(und|unk|unknown|mul|zxx|undetermined)$/i.test(name);
const languageKey = (name: string) => name.normalize('NFKC').toLocaleLowerCase();
const audioNames = (flags: Flags) => {
  const flag = audioFlag(flags);
  const names = (flag?.languages ?? (flag?.label ? [flag.label] : flag?.name.slice(9).split(', ') ?? [])).filter(knownLanguage);
  return [...new Map(names.map(name => [languageKey(name), name])).values()];
};

function editionIdentity(item: Programme) {
  const source = geetaSource(item)?.full;
  return source ? `${source.kind}:${source.id}` : item.id;
}

export function versionLabels(item: Programme) {
  const flags = editionFlags(item);
  const subtitles = subtitleFlag(flags)?.languages?.filter(knownLanguage) ?? [];
  return { audio: audioNames(flags), subtitles: [...new Map(subtitles.map(language => [languageKey(language), language])).values()],
    captions: Boolean(subtitleFlag(flags)), quality: qualityFlag(flags)?.code };
}

export function liveVersionAvailability(item: Programme) {
  const source = geetaSource(item);
  return { guide: source?.hasGuide ?? Boolean(source?.start && source?.end),
    catchup: Boolean((source?.archiveDays ?? source?.full?.archiveDays ?? 0) > 0) };
}

function cardFlags(items: Programme[], preferred: string | undefined, locale: string): Flags {
  let best: Flags[number] | undefined;
  let height = 0;
  let captions = false;
  let unknown = 0;
  const audio = new Map<string, string>();
  const subtitles = new Set<string>();
  const copies = new Map(items.map(item => [editionIdentity(item), editionFlags(item)]));
  for (const item of items) (item as EditionCard).otherEditions?.forEach((other, index) => {
    const id = other.id ?? `unmatched:${editionIdentity(item)}:${index}`;
    if (!copies.has(id)) copies.set(id, withObservedQuality(other.flags, other.playbackObserved ? undefined : observedHeight(id)));
  });
  for (const flags of copies.values()) {
    const quality = qualityFlag(flags);
    const captionsFlag = subtitleFlag(flags);
    const names = audioNames(flags);
    if (quality) {
      const pixels = resolution(items[0], quality, false);
      if (!best || pixels > height) { best = quality; height = pixels; }
    }
    if (captionsFlag) {
      captions = true;
      for (const language of captionsFlag.languages ?? []) subtitles.add(language);
    }
    if (!names.length) unknown++;
    for (const name of names) audio.set(languageKey(name), name);
  }
  const languages = [...audio.values()];
  const first = preferred && audio.get(languageKey(preferred));
  const total = languages.length + unknown;
  const number = new Intl.NumberFormat(locale).format(total - (first ? 1 : 0));
  const label = first ? total > 1 ? `${first} +${number}` : first : total > 1 ?
    ui('{count} languages', locale).replace('{count}', number) : languages[0];
  const title = [languages.length ? `Audio in ${languages.join(', ')}` : '',
    unknown ? `${new Intl.NumberFormat(locale).format(unknown)} ${ui('Unknown audio', locale).toLocaleLowerCase(locale)}` : ''].filter(Boolean).join(' · ');
  return [
    ...(best ? [best] : []),
    ...(captions ? [{ code: 'CC', name: 'Closed captions', languages: [...subtitles] }] : []),
    ...(label ? [{ code: 'AUDIO', name: title, label, languages }] : []),
  ];
}

function preferredAudio(locale: string) {
  const language = locale.split('-')[0];
  return /^[a-z]{2,3}$/i.test(language) ? new Intl.DisplayNames(locale, { type: 'language', fallback: 'none' }).of(language) : undefined;
}

export function cardFlagsFor(item: Programme) {
  const locale = document.documentElement.lang || 'en';
  return (item as EditionCard).cardMediaFlags ?? (hasMultipleFlags(item) ? cardFlags([item], preferredAudio(locale), locale) : editionFlags(item));
}

function hasMultipleFlags(item: Programme) {
  return Boolean((item as EditionCard).otherEditions?.length ||
    item.mediaFlags?.some(flag => (flag.languages?.length ?? 0) > 1 && flag.name.startsWith('Audio in ')));
}

function buildEditionInventory(inventory: Programme[]) {
  const keyFor = editionKeyFor(inventory);
  const options = new Map<string, Programme[]>();
  for (const item of inventory) {
    const key = keyFor(item);
    const optionsForKey = options.get(key);
    if (optionsForKey) optionsForKey.push(item);
    else options.set(key, [item]);
  }
  return { keyFor, options };
}

const editionInventories = new WeakMap<Programme[], ReturnType<typeof buildEditionInventory>>();

function editionInventory(inventory: Programme[]) {
  const cached = editionInventories.get(inventory);
  if (cached) return cached;
  const indexed = buildEditionInventory(inventory);
  editionInventories.set(inventory, indexed);
  return indexed;
}

export function shelfIdentity(inventory: Programme[], groupSeries = false) {
  const { keyFor } = editionInventory(inventory);
  return (item: Programme) => {
    const source = geetaSource(item);
    if (!source) return keyFor(item);
    if (item.kind === 'series' && groupSeries) {
      const parent = source.full?.kind === 'episodes' ? source.full.series : source.full?.id ?? source.seriesId;
      if (source.tmdb || source.imdb) return keyFor({ ...item, source: { ...source, episode: undefined } } as GeetaProgramme);
      if (parent) return `series:source:${parent}`;
    }
    if (item.kind === 'replay' && source.stationEditionGroup && source.start) return `airing:${source.stationEditionGroup}:${source.start}`;
    return keyFor(item);
  };
}

export function editionCards(inventory: Programme[], locale: string) {
  const { keyFor, options } = editionInventory(inventory);
  const flags = new Map<string, Flags>();
  const shelves = new WeakMap<Programme[], Programme[]>();
  const preferred = preferredAudio(locale);
  return (items: Programme[]) => {
    const previous = shelves.get(items);
    if (previous) return previous;
    const groups = new Map<string, { item: Programme; rank: number }>();
    for (const item of items) {
      const key = keyFor(item);
      const rank = editionRank(item, locale);
      if (rank > (groups.get(key)?.rank ?? -1)) groups.set(key, { item, rank });
    }
    const consolidated = Array.from(groups, ([key, { item }]) => {
      const versions = options.get(key) ?? [item];
      if (versions.length === 1 && !hasMultipleFlags(item)) return item;
      const cardMediaFlags = flags.get(key) ?? cardFlags(versions, preferred, locale);
      flags.set(key, cardMediaFlags);
      return { ...item, cardMediaFlags } as EditionCard;
    });
    shelves.set(items, consolidated);
    return consolidated;
  };
}

export function consolidateMedia(items: Programme[], inventory: Programme[], locale: string) {
  return editionCards(inventory, locale)(items);
}

export function versionsOf(item: Programme, inventory: Programme[], locale: string, resolved: Programme[] = []) {
  const { keyFor, options } = editionInventory(inventory);
  const preferred = languageKey(preferredAudio(locale) ?? '');
  const alphabetical = new Intl.Collator(locale);
  const copies = new Map<string, Programme>();
  for (const candidate of [item, ...(options.get(keyFor(item)) ?? []), ...resolved]) {
    const identity = editionIdentity(candidate);
    const number = candidate.stationNumber ?? copies.get(identity)?.stationNumber;
    copies.set(identity, number && !candidate.stationNumber ? { ...candidate, stationNumber: number } : candidate);
  }
  return Array.from(copies, ([id, version]) => {
    const flags = editionFlags(version);
    const audio = audioNames(flags);
    const matchesAudio = Boolean(preferred && audio.some(name => languageKey(name) === preferred));
    const language = matchesAudio ? preferred : audio.sort(alphabetical.compare)[0] ?? '';
    const matchesSubtitles = Boolean(preferred && subtitleFlag(flags)?.languages?.some(name => languageKey(name) === preferred));
    return { id, version, matchesAudio, language, matchesSubtitles, height: resolution(version, qualityFlag(flags)),
      ...liveVersionAvailability(version) };
  }).sort((a, b) => {
    const audioPriority = Number(b.matchesAudio) - Number(a.matchesAudio) || Number(!a.language) - Number(!b.language);
    if (item.kind === 'live') return audioPriority || b.height - a.height || Number(b.guide) - Number(a.guide) ||
      Number(b.catchup) - Number(a.catchup) || alphabetical.compare(a.language, b.language) || a.id.localeCompare(b.id);
    return audioPriority || alphabetical.compare(a.language, b.language) || Number(b.matchesSubtitles) - Number(a.matchesSubtitles) ||
      b.height - a.height || a.id.localeCompare(b.id);
  }).map(({ version }) => version);
}
