import type { Programme } from '../shared-homepages/catalogue';

export const navigation = [
  { value:'top', label:'Top tabs' }, { value:'rail', label:'Side rail' }, { value:'split', label:'Split bar' }
] as const;
export const tiles = [
  { value:'wide', label:'Wide' }, { value:'poster', label:'Poster' }, { value:'list', label:'List' }
] as const;
export const layouts = [
  { value:'premiere', label:'Premiere' }, { value:'split', label:'Split stage' }, { value:'compact', label:'Quick browse' }
] as const;
export const pages = [
  { value:'home', label:'Home', icon:'M3 11 12 4l9 7v9h-6v-6H9v6H3z' },
  { value:'search', label:'Search', icon:'M16 16l4 4M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0' },
  { value:'guide', label:'TV Guide', icon:'M3 5h18v14H3zM3 10h18m-12 0v9m6-9v9' },
  { value:'you', label:'You', icon:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 8 0 0 1 16 0' }
] as const;

export type Nav = typeof navigation[number]['value'];
export type Tile = typeof tiles[number]['value'];
export type Layout = typeof layouts[number]['value'];
export type Page = typeof pages[number]['value'];
export type Settings = { nav: Nav; tile: Tile; layout: Layout };
export type Library = { favorites: string[]; downloads: string[] };
export type Collection = keyof Library;

const metadata: Record<string, { quality?: string; cc?: boolean; audio?: boolean }> = {
  coast:{ quality:'1080p', cc:true, audio:true }, bulletin:{ quality:'360p', cc:true, audio:true },
  derby:{ quality:'1080p', audio:true }, street:{ quality:'240p', audio:true },
  cliff:{ quality:'2K', cc:true, audio:true }, jazz:{ quality:'1080p', cc:true, audio:true },
  crossing:{ audio:true }, 'market-replay':{ quality:'360p', audio:true },
  local:{ quality:'4K', cc:true, audio:true }, harbour:{ cc:true },
  summit:{ quality:'2K', cc:true, audio:true }, vendors:{ quality:'1080p', audio:true }
};
const codes = { English:'EN', Hindi:'HI', Welsh:'CY' };

export const nextUp: Record<string, string> = {
  coast:'The Salt Road', bulletin:'Regional Weather', derby:'Derby Analysis', street:'Harbour Kitchens', cliff:'Songs from the Coast'
};

export function titleFlags(item: Programme): NonNullable<Programme['mediaFlags']> {
  if (item.mediaFlags) return item.mediaFlags;
  const known = metadata[item.id];
  return [
    known?.quality && { code:known.quality, name:'Video quality ' + known.quality },
    known?.cc && { code:'CC', name:'Closed captions available' },
    known?.audio && { code:codes[item.language], name:'Audio in ' + item.language }
  ].filter((flag): flag is { code:string; name:string } => Boolean(flag));
}

export const initialLibrary: Library = { favorites:['jazz','cliff'], downloads:['local'] };
export const canDownload = (item: Programme) => item.kind === 'movies' || item.kind === 'series';

export const defaultSettings: Settings = { nav:'top', tile:'wide', layout:'premiere' };

export function readLocation() {
  const query = new URLSearchParams(location.search);
  return {
    settings:{ nav:option(navigation,query.get('nav')), tile:option(tiles,query.get('tile')), layout:option(layouts,query.get('layout')) },
    page:option(pages,query.get('page')),
    preview:query.get('preview') === '1'
  };
}

function option<T extends string>(options: readonly { value:T }[], value: string | null) {
  return options.find((item) => item.value === value)?.value ?? options[0].value;
}

export function locationFor(settings: Settings, page: Page, preview: boolean) {
  const query = new URLSearchParams({ ...settings, page });
  if (preview) query.set('preview','1');
  if (new URLSearchParams(location.search).get('data') === 'stress') query.set('data','stress');
  return '?' + query.toString();
}

const libraryKey = 'immerse-premiere-navigation-library';

export function readLibrary(): Library {
  try {
    const raw = localStorage.getItem(libraryKey);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (saved && typeof saved === 'object' && 'favorites' in saved && 'downloads' in saved
        && Array.isArray(saved.favorites) && Array.isArray(saved.downloads)) return {
          favorites:saved.favorites.filter((id): id is string => typeof id === 'string'),
          downloads:saved.downloads.filter((id): id is string => typeof id === 'string')
        };
    }
  } catch { return initialLibrary; }
  return initialLibrary;
}

export function rememberLibrary(library: Library) {
  try { localStorage.setItem(libraryKey,JSON.stringify(library)); }
  catch { return; }
}
