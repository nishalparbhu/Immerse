import { ui } from '../shared-homepages/ui-language';
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GlassSearch } from '../../ui/liquid-glass';
import { Action, EmptyState, Filters, Surface, Tabs } from '../shared-homepages/components';
import { labels, matches } from '../shared-homepages/catalogue';
import type { Filter, Programme } from '../shared-homepages/catalogue';
import { focusOn } from '../shared-homepages/spatial';
import { Icon, TitleFlags, TitleTile } from './components';
import { nextUp, pages, titleFlags } from './model';
import type { Collection, Library } from './model';

type Catalogue = { items: Programme[]; show: (item: Programme) => void };
const defaults: Filter = { language:'All', category:'All' };
const collections = [{ value:'favorites',label:'Favorites' },{ value:'downloads',label:'Downloads' }] as const;

function Area({ title, description, tools, children }: { title: string; description: string; tools?: ReactNode; children: ReactNode }) {
  return <section className="trial-page" aria-labelledby="destination-title">
    <div className="trial-page-heading"><h1 id="destination-title">{ui(title)}</h1><p>{ui(description)}</p></div>
    {tools && <div className="trial-page-tools">{tools}</div>}
    <div className="trial-page-content">{children}</div>
  </section>;
}

function Grid({ items, show, suffix, renderCard }: Catalogue & { suffix?: string; renderCard?: (item: Programme) => ReactNode }) {
  return <div className="shelf-grid" data-media-grid={renderCard ? '' : undefined} data-centered-media-grid={renderCard ? '' : undefined}>{items.map((item) => renderCard ? renderCard(item) :
    <TitleTile key={item.id} item={item} open={() => show(item)} suffix={suffix} />)}</div>;
}

function SearchField({ items, show }: Catalogue) {
  const field = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const input = field.current?.querySelector('input');
    if (input) input.dataset.stop = 'search-field';
  }, []);
  const kinds = ['live','replay','movies','series'] as const;
  const layers = kinds.map((kind) => ({ value:kind, label:labels[kind],
    icon:<Icon path={pages[kind === 'live' ? 2 : 1].icon} />,
    items:items.filter((item) => item.kind === kind).map((item) => ({
      value:item.id,label:item.title,description:[item.channel,item.language,item.detail].filter(Boolean).join(' · '),
      keywords:[item.channel,item.language,item.original,item.category,item.id === 'jazz' ? 'jazz' : undefined].filter((value): value is string => Boolean(value))
    }))
  }));
  return <div ref={field} className="premiere-search" data-shared="GlassSearch">
    <GlassSearch className="title-search" label={ui('Search titles and channels')} placeholder={ui('Try Hindi, harbour or jazz')} layers={layers}
      material="tinted" tint={.98} tempo="quick" limit={8} empty={ui('No titles or channels found')}
      onAction={(result) => { const item = items.find(({ id }) => id === result.value); if (item) show(item); }} />
  </div>;
}

export function Search({ items, show }: Catalogue) {
  const picks = ['local','bulletin','jazz','summit'].flatMap((id) => items.filter((item) => item.id === id));
  return <Area title={ui("Search")} description="Find a programme by title, channel, category or audio language." tools={<SearchField items={items} show={show} />}>
    <h2 className="page-subheading">{ui('Try these titles')}</h2><Grid items={picks} show={show} />
  </Area>;
}

export function Guide({ items, show, connected }: Catalogue & { connected?: boolean }) {
  const [filter,setFilter] = useState(defaults);
  const rows = items.filter((item) => item.kind === 'live' && matches(item,filter));
  function reset() {
    setFilter(defaults);
    requestAnimationFrame(() => focusOn('language:0'));
  }
  return <Area title={ui("TV Guide")} description="What’s on now and what’s on next." tools={<Filters value={filter} update={setFilter} />}>
    <div className="guide-heading"><span className="eyebrow">{ui('Today')}{connected ? '' : ' · 19:42'}</span><span aria-live="polite">{rows.length} {ui(rows.length === 1 ? 'channel' : 'channels')}</span></div>
    {rows.length > 0 ? <>
      <div className="guide-labels" aria-hidden="true"><span>{ui("Channel")}</span><span>{ui("Now")}</span><span>{ui('Next')}</span></div>
      <ul className="guide-grid" aria-label={ui('Programme schedule')}>{rows.map((item) => <li key={item.id}>
        <Surface className="guide-row">
          <div className="guide-channel"><strong>{[item.stationNumber, item.channel].filter(Boolean).join(' · ')}</strong><small>{[connected ? titleFlags(item).find((flag) => flag.label)?.label : item.language, item.category].filter(Boolean).join(' · ')}</small></div>
          {item.channelUnavailable ? <div className="guide-programme"><span className="guide-now">{ui('Channel unavailable')}</span></div> :
          <Action id={'programme-guide-' + item.id} className="guide-programme" run={() => show(item)}>
            <span className="guide-now"><span className="guide-title-line"><strong>{item.stationNumber && item.title === item.channel ? ui('No programme information available') : item.title}</strong><TitleFlags item={item} /></span>
              <small>{item.detail} {item.eligible && '· From start'}</small></span>
          </Action>}
          <div className="guide-next">{connected ? item.guideNext && <><small>Next · {item.guideNext.starts}</small><strong>{item.guideNext.title}</strong></> :
            <><small>Next · {item.detail.split('–')[1]}</small><strong>{nextUp[item.id]}</strong></>}</div>
        </Surface>
      </li>)}</ul>
    </> : <EmptyState title="No channels match" description="Try a different language or category."><Action id="guide-reset" run={reset}>Reset filters</Action></EmptyState>}
  </Area>;
}

export type YouCollection = Collection | 'recordings';

export function You({ items, show, library, collection, pick, search, renderCard, recordings, loading }: Catalogue & {
  library: Library; search: () => void; renderCard?: (item: Programme) => ReactNode; loading?: ReactNode;
} & ({ recordings?: undefined; collection: Collection; pick: (collection: Collection) => void } |
  { recordings: Programme[]; collection: YouCollection; pick: (collection: YouCollection) => void })) {
  const options = recordings ? [...collections, { value: 'recordings', label: 'Recordings' } as const] : collections;
  const selected = collection === 'recordings' ? recordings ?? [] : items.filter(({ id }) => library[collection].includes(id));
  const label = options.find(({ value }) => value === collection)?.label ?? 'Favorites';
  return <Area title={ui("You")} description={recordings ? 'Your favorites, downloads and recordings.' : 'The titles you’ve saved and the downloads on this device.'}
    tools={<Tabs id="your-library" title={ui("Your library")} options={options} value={collection} pick={(value) => {
      if (value !== 'recordings') pick(value);
      else if (recordings !== undefined) pick('recordings');
    }} />}>
    <div className="guide-heading"><h2 className="page-subheading">{ui(label)}</h2></div>
    {selected.length > 0 ? <Grid items={selected} show={show} renderCard={renderCard} suffix={collection === 'downloads' ? 'Sample download' : undefined} /> : loading ??
      <EmptyState title={`No ${label.toLowerCase()} yet`}
        description={collection === 'favorites' ? 'Open a title and add it to Favorites.' : undefined}>
        {collection !== 'recordings' && <Action id="find-titles" run={search}>Find titles</Action>}
      </EmptyState>}
  </Area>;
}

export function LibraryActions({ item, library, toggle, download }: {
  item: Programme; library: Library; toggle: (collection: Collection,id: string) => void; download: boolean;
}) {
  const favorite = library.favorites.includes(item.id);
  const saved = library.downloads.includes(item.id);
  return <div className="personal-actions">
    <Action id="save-favorite" active={favorite} run={() => toggle('favorites',item.id)}>{favorite ? 'Remove favorite' : 'Add to favorites'}</Action>
    {download && <Action id="save-download" active={saved} run={() => toggle('downloads',item.id)}>{saved ? 'Remove download' : 'Sample download'}</Action>}
  </div>;
}
