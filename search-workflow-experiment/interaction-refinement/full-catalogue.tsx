import { useEffect, useState } from 'react';
import { GlassButton } from '../../src/ui/liquid-glass';
import { Tabs } from '../../src/prototypes/shared-homepages/components';
import { LoadingContent, LoadingTiles } from './loading-skeleton';
import { TitleArt } from './title-art';
import { officialChannelLogo } from './channel-logo';
import { episodeCaption, formatDuration, playerEpisode } from './home-catalogue';
import { FullPlayer, fullProgress } from './full-player';
import { fullGuide, fullEpisodes, mediaSeconds, preferLanguage } from './full-media';
import type { Source, Airing, FullEpisode } from './full-media';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';

const kinds = [{ value: 'live', label: 'Live TV' }, { value: 'movies', label: 'Movies' }, { value: 'series', label: 'Series' }] as const;
type Kind = (typeof kinds)[number]['value'];
type Entry = { id: string; kind: Kind; title: string; summary?: string; providerSummary?: string; artwork?: string; genre?: string;
  category?: string; year?: number; quality?: string; certification?: string; language?: string; imdbScore?: number; duration?: number | string; archiveDays?: number; channelLogo?: string };
type Result = { items: Entry[]; total: number };
const pageSize = 48;
const catalogueUrl = 'http://127.0.0.1:19221/catalogue';
type Play = (source: Source, title: string, episode?: string) => void;

function SeriesEpisodes({ id, title, play }: { id: string; title: string; play: Play }) {
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<FullEpisode[]>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    setData(undefined);
    setUnavailable(false);
    void fullEpisodes(id, request.signal).then(result => { if (!request.signal.aborted) setData(result); })
      .catch(() => { if (!request.signal.aborted) setUnavailable(true); });
    return () => request.abort();
  }, [id]);
  if (unavailable) return <p role="status">Episode information unavailable</p>;
  if (!data) return <LoadingContent label="Loading episodes" />;
  if (!data.length) return <p>No episode information available</p>;
  return <>
    <ul className="full-catalogue-episodes">{data.slice(offset, offset + pageSize).map((episode) => <li key={episode.id}>
      <strong>{episodeCaption({ season: episode.season, number: episode.episode, title: episode.title }, ' – ')}</strong>
      {episode.duration ? <p>{formatDuration(Math.round(episode.duration / 60))}</p> : null}
      {episode.summary && <p>{episode.summary}</p>}
      <Watch source={{ kind: 'episodes', id: episode.id, series: id, runtime: episode.duration }} title={title} episode={playerEpisode({ number: episode.episode, title: episode.title })} play={play} />
    </li>)}</ul>
    {data.length > pageSize && <nav aria-label="Episode pages">
      <GlassButton disabled={offset === 0} onClick={() => setOffset((current) => Math.max(0, current - pageSize))}>Previous</GlassButton>
      <GlassButton disabled={offset + pageSize >= data.length} onClick={() => setOffset((current) => current + pageSize)}>Next</GlassButton>
    </nav>}
  </>;
}

function Watch({ source, title, episode, play }: { source: Source; title: string; episode?: string; play: Play }) {
  return <GlassButton className="catalogue-watch" onClick={() => play(source, title, episode)} aria-label={`${ui(fullProgress(source) ? 'Resume' : 'Watch')} ${title}`}>
    {ui(fullProgress(source) ? 'Resume' : 'Watch')}
  </GlassButton>;
}

function ChannelSchedule({ id, catchup, play }: { id: string; catchup: boolean; play: Play }) {
  const [guide, setGuide] = useState<Airing[]>();
  useEffect(() => {
    const abort = new AbortController();
    void fullGuide(id, abort.signal, false, catchup).then(setGuide).catch(() => { if (!abort.signal.aborted) setGuide([]); });
    return () => abort.abort();
  }, [id, catchup]);
  if (!guide) return <LoadingContent label="Loading channel schedule" />;
  if (!guide.length) return <p>No schedule available</p>;
  const now = Date.now() / 1000;
  const position = guide.findIndex(row => row.end > now);
  return <ul className="full-catalogue-episodes">{guide.slice(Math.max(0, position - 8), position < 0 ? undefined : position + 12).map(row => <li key={row.id}>
    <strong>{row.title}</strong><p>{new Date(row.start * 1000).toLocaleString()}</p>
    {row.summary && <p>{row.summary}</p>}
    {row.start <= now && (row.end > now || row.archive) && <Watch source={row.end > now ? { kind: 'live', id } :
      { kind: 'archive', id, start: row.id }} title={row.title} play={play} />}
  </li>)}</ul>;
}

export function FullCatalogue() {
  const [kind, setKind] = useState<Kind>('live');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<Result>();
  const [unavailable, setUnavailable] = useState(false);
  const [series, setSeries] = useState<string>();
  const [channel, setChannel] = useState<string>();
  const [playing, setPlaying] = useState<{ source: Source; title: string; episode?: string }>();
  const play: Play = (source, title, episode) => setPlaying({ source, title, episode });

  useEffect(() => {
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort('timeout'), 7000);
    setResult(undefined);
    setUnavailable(false);
    const params = new URLSearchParams({ kind, q: search, offset: String(offset), limit: String(pageSize) });
    void fetch(`${catalogueUrl}?${params}`, { signal: request.signal, credentials: 'omit' }).then((response) => {
      if (!response.ok) throw new Error('Catalogue unavailable');
      return response.json() as Promise<Result>;
    }).then((data) => {
      if (!request.signal.aborted) setResult(data);
    }).catch(() => {
      if (!request.signal.aborted || request.signal.reason === 'timeout') setUnavailable(true);
    }).finally(() => clearTimeout(timeout));
    return () => request.abort();
  }, [kind, search, offset]);

  return <><main className="full-catalogue" inert={Boolean(playing)}>
    <header><h1>Geeta catalogue</h1><a href="/web/index.html?immersePilot=1#/home">Immerse pilot</a></header>
    <Tabs id="catalogue-kind" title={ui('Content type')} options={kinds} value={kind} pick={(value) => { setKind(value); setOffset(0); }} />
    <form onSubmit={(event) => { event.preventDefault(); setSearch(query.trim()); setOffset(0); }}>
      <input type="search" aria-label="Search the Geeta catalogue" placeholder="Search titles" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      <GlassButton type="submit">{ui('Search')}</GlassButton>
    </form>
    {unavailable ? <p role="status">Geeta catalogue unavailable</p> : !result ? <LoadingTiles label="Loading the Geeta catalogue" layout="grid" /> : <>
      <p role="status">{result.total ? `${offset + 1}–${offset + result.items.length} of ${result.total.toLocaleString()}` : 'No matching titles'}</p>
      <ol className="full-catalogue-grid" start={offset + 1}>
        {(search ? preferLanguage(result.items) : result.items).map((item) => {
          const id = item.id.split(':')[1];
          const description = item.summary || item.providerSummary;
          return <li key={item.id} data-catalogue-id={item.id}>
            <TitleArt item={{ ...item, artwork: '', imageUrl: item.artwork, language: 'English', detail: '', summary: item.summary || '',
              channelLogo: item.kind === 'live' ? officialChannelLogo(item.title) || item.channelLogo : undefined }} />
            <h2>{item.title}</h2>
            {(item.year || item.genre || item.quality || item.category || item.certification) &&
              <p>{[item.year, item.genre, item.quality, item.certification, item.category].filter(Boolean).join(' · ')}</p>}
            {description && <details><summary>{ui('Description')}</summary><p>{description}</p></details>}
            {item.imdbScore && <p>IMDb {item.imdbScore} / 10</p>}
            {item.kind === 'series' && <details onToggle={(event) => {
              if (event.currentTarget.open) setSeries(item.id);
              else setSeries((current) => current === item.id ? undefined : current);
            }} open={series === item.id}><summary>{ui('Episodes')}</summary>{series === item.id && <SeriesEpisodes id={id} title={item.title} play={play} />}</details>}
            {item.kind !== 'series' && <Watch source={{ kind: item.kind, id, runtime: mediaSeconds(item.duration), archiveDays: item.archiveDays }} title={item.title} play={play} />}
            {item.kind === 'live' && <details onToggle={event => {
              if (event.currentTarget.open) setChannel(item.id);
              else setChannel(current => current === item.id ? undefined : current);
            }} open={channel === item.id}><summary>{ui('Programme schedule')}</summary>{channel === item.id && <ChannelSchedule id={id} catchup={Boolean(item.archiveDays)} play={play} />}</details>}
          </li>;
        })}
      </ol>
      {result.total > pageSize && <nav aria-label="Catalogue pages">
        <GlassButton disabled={offset === 0} onClick={() => setOffset((current) => Math.max(0, current - pageSize))}>Previous</GlassButton>
        <GlassButton disabled={offset + pageSize >= result.total} onClick={() => setOffset((current) => current + pageSize)}>Next</GlassButton>
      </nav>}
    </>}
  </main>{playing && <FullPlayer {...playing} resume={Boolean(fullProgress(playing.source))} exit={() => setPlaying(undefined)} />}</>;
}
