import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GlassDropdownMenu, GlassDropdownMenuContent, GlassDropdownMenuItem, GlassDropdownMenuTrigger } from '../../src/ui/liquid-glass';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';
import { catalogueStation, fullEpisodeEditions, fullSource, fullVersions, indexedNativeStationName, indexEpisode } from './full-media';
import { geetaSource, type GeetaProgramme } from './geeta-catalogue';
import { liveVersionAvailability, versionLabels, versionsOf } from './media-editions';
import { NavigationIcon } from './navigation-icons';

export function versionDescription(version: Programme, compact = false) {
  const { audio, subtitles, captions, quality } = versionLabels(version);
  const details = geetaSource(version)?.details;
  const languageLabel = (languages: string[]) => compact && languages.length > 1 ? ui('Multi-language') : languages.join(', ');
  const subtitle = captions ? languageLabel(subtitles) || ui('Unknown') : details?.subtitleStatus === 'none' ? ui('None') : undefined;
  const live = version.kind === 'live' ? liveVersionAvailability(version) : undefined;
  return [quality, audio.length ? `${ui('Audio')} ${languageLabel(audio)}` : ui('Unknown audio'),
    subtitle ? `${ui('Subtitles')} ${subtitle}` : undefined, details?.edition,
    live?.guide ? ui('TV guide') : undefined, live?.catchup ? ui('Catch-up') : undefined,
    live && version.stationNumber ? `${ui('Channel')} ${version.stationNumber}` : undefined].filter(Boolean).join(' · ');
}

function cardCopies(item: Programme): GeetaProgramme[] {
  const source = geetaSource(item);
  const full = source?.full;
  if (!source || !full || (full.kind !== 'movies' && full.kind !== 'series')) return [];
  return ((item as GeetaProgramme).otherEditions ?? []).flatMap(copy => {
    const [kind, id] = copy.id?.split(':') ?? [];
    if (kind !== full.kind || !id || !/^\d{1,14}$/.test(id)) return [];
    return [{ ...item, id: `xc-${kind}-${id}`, mediaFlags: copy.flags, lang: copy.audio?.[0],
      source: { ...source, full: { kind, id }, seriesId: kind === 'series' ? `xc-series-${id}` : undefined,
        runtime: 0, position: 0, audioLanguages: copy.audio, videoHeight: copy.sourceHeight, playbackObserved: copy.playbackObserved,
        details: { ...source.details, ...copy.details, edition: undefined, dynamicRange: undefined } } } as GeetaProgramme];
  });
}

export function useVersionChoices(item: Programme | undefined, inventory: Programme[], enabled: boolean) {
  const source = fullSource(item);
  const facts = item && geetaSource(item);
  const native = item && indexedNativeStationName(item);
  const episode = source?.kind === 'episodes' ? facts?.episode : undefined;
  const lookup = source && source.kind !== 'archive' ? `${source.kind}:${source.series ?? ''}:${source.id}` : native ? `native-live:${item?.id}` : undefined;
  const locale = document.documentElement.lang || 'en';
  const key = JSON.stringify([lookup, locale]);
  const [resolved, setResolved] = useState<{ key: string; items: Programme[] }>();
  useEffect(() => {
    if (!item || !lookup || !enabled || resolved?.key === key) return;
    const request = new AbortController();
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(2500)]);
    const load = async () => {
      if (!source && native) {
        const station = await catalogueStation(native, signal, locale);
        const stationSource = fullSource(station);
        const stationGroup = station && geetaSource(station)?.stationEditionGroup;
        if (!station || !stationSource || !stationGroup || !facts) return [];
        const versions = await fullVersions(stationSource, signal, locale, stationGroup).catch(() => []);
        const copies = versions.length ? versions : [station];
        return copies.map(version => {
          const variant = geetaSource(version)!;
          return { ...item, id: version.id, channel: station.channel ?? item.channel, mediaFlags: version.mediaFlags, lang: version.lang,
            stationNumber: version.stationNumber ?? station.stationNumber,
            source: { ...facts, ...variant, channelId: facts.channelId, programmeId: facts.programmeId, start: facts.start, end: facts.end,
              runtime: facts.runtime, stationEditionGroup: stationGroup } };
        });
      }
      if (!source) return [];
      if (episode && source.series) {
        const parents = await fullVersions({ kind: 'series', id: source.series }, signal, locale);
        const result: Programme[] = [];
        for (let first = 0; first < parents.length && !signal.aborted; first += 4) {
          const group = await Promise.all(parents.slice(first, first + 4).map(async parent => {
            const version = fullSource(parent);
            if (!version) return [];
            const episodes = await fullEpisodeEditions(version.id, signal, locale).catch(() => []);
            return episodes.filter(entry => entry.season === episode.season && entry.episode === episode.number)
              .map(entry => indexEpisode(parent, entry));
          }));
          result.push(...group.flat());
        }
        return result;
      }
      const versions = await fullVersions(source, signal, locale, facts?.stationEditionGroup);
      if (item.kind !== 'live' || !facts?.start) return versions;
      return versions.map(version => {
        const variant = geetaSource(version);
        if (!variant?.full) return item;
        const sameFeed = variant.full.id === source.id;
        const id = sameFeed ? item.id : `${item.id.replace(/-edition-\d+$/, '')}-edition-${variant.full.id}`;
        return { ...item, id, mediaFlags: version.mediaFlags, lang: version.lang, stationNumber: version.stationNumber ?? (sameFeed ? item.stationNumber : undefined),
          source: { ...facts, full: variant.full, audioLanguages: variant.audioLanguages, details: variant.details,
            videoHeight: variant.videoHeight, playbackObserved: variant.playbackObserved, hasGuide: variant.hasGuide ?? (sameFeed && Boolean(facts.start && facts.end)), archiveDays: variant.archiveDays } };
      });
    };
    void load().catch(() => []).then(items => {
      if (!request.signal.aborted) setResolved({ key, items });
    });
    return () => request.abort();
  }, [item, source, facts, native, episode, lookup, enabled, resolved?.key, key, locale]);
  const editions = useMemo(() => enabled && item ? versionsOf(item, inventory, locale, resolved?.key === key && resolved.items.length ? resolved.items : cardCopies(item)) : [],
    [item, inventory, locale, enabled, resolved, key]);
  return { editions, loading: Boolean(enabled && lookup && resolved?.key !== key) };
}

export function QuickPlay({ item, inventory, id, resume, resumeVersion, disabled, play, keepOpen }: {
  item: Programme; inventory: Programme[]; id: string; resume: boolean; disabled: boolean;
  resumeVersion: (editions: Programme[]) => Programme | undefined;
  play: (version: Programme, resume?: boolean) => void; keepOpen: (opened: boolean) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menuWidth, setMenuWidth] = useState(390);
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [primed, setPrimed] = useState(false);
  const { editions, loading } = useVersionChoices(item, inventory, primed || checking || open);
  const label = `${ui(resume ? 'Resume' : 'Watch')} ${item.title}`;
  function setVisibility(next: boolean) {
    keepOpen(next);
    setOpen(next);
  }
  function start(version: Programme, resume = false) {
    setChecking(false);
    setVisibility(false);
    play(version, resume);
  }
  function choose() {
    const previous = resumeVersion(editions);
    if (previous) { start(previous, true); return; }
    if (editions.length === 1) { start(editions[0]); return; }
    keepOpen(true);
    setOpen(true);
    setChecking(false);
  }
  useEffect(() => {
    const canOpen = editions.length > 1 && (!resume || resumeVersion(editions));
    if (!checking || loading && !canOpen) return;
    const frame = requestAnimationFrame(choose);
    return () => cancelAnimationFrame(frame);
  }, [checking, loading, editions, resume, resumeVersion]);
  return <GlassDropdownMenu from="top" tempo="quick" open={open} onOpenChange={(next) => {
    if (!next) { setVisibility(false); return; }
    if (!checking) {
      setMenuWidth(Math.max(390, Math.ceil(trigger.current?.closest('.tile-popout')?.getBoundingClientRect().width ?? 0)));
      keepOpen(true);
      setChecking(true);
    }
  }}>
    <GlassDropdownMenuTrigger frosted={false} ref={trigger} className="watch-action" data-watch-action="" data-stop={'play-' + id} aria-label={label} aria-busy={checking || undefined} disabled={disabled}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setPrimed(true); }} onFocus={() => setPrimed(true)}>
      {checking ? <span className="quick-version-loading" data-glass-spin=""><NavigationIcon name="loading" /></span> : <NavigationIcon name="play" />}
    </GlassDropdownMenuTrigger>
    {createPortal(<GlassDropdownMenuContent className="detail-dropdown-content quick-version-menu" data-quick-version-owner={id}
      style={{ width: `min(${menuWidth}px, calc(100vw - 24px))` }} align="start" aria-label={ui('Available versions')}>
      {editions.map((version, index) => <GlassDropdownMenuItem data-quick-edition="" data-stop={`quick-edition-${index}`} key={version.id}
        onSelect={() => start(version)}>{versionOptionLabel(version, index)}</GlassDropdownMenuItem>)}
    </GlassDropdownMenuContent>, document.body)}
  </GlassDropdownMenu>;
}

export const versionOptionLabel = (version: Programme, index: number) => `${ui('Version')} ${index + 1} · ${versionDescription(version, true)}`;
