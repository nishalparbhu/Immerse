import type { MouseEvent } from 'react';
import { GlassBadge, GlassButton } from '../../ui/liquid-glass';
import { Picture } from '../premiere/app';
import { Action, Surface, Tabs } from '../shared-homepages/components';
import { labels } from '../shared-homepages/catalogue';
import type { Programme } from '../shared-homepages/catalogue';
import { defaultSettings, layouts, locationFor, navigation, pages, tiles, titleFlags } from './model';
import type { Page, Settings } from './model';

export function Icon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

export function TitleFlags({ item }: { item: Programme }) {
  const flags = titleFlags(item);
  return flags.length > 0 ? <span className="title-flags" data-shared="GlassBadge">
    {flags.map(({ code,name }) => <span className="title-flag" data-code={code} key={code}>
      <span className="sr-only">{name}</span>
      <span className="title-flag-face" aria-hidden="true"><GlassBadge className="title-flag-glass" speed={0} tint={.99}>{code}</GlassBadge><span>{code}</span></span>
    </span>)}
  </span> : null;
}

export function TitleTile({ item, open, suffix }: { item: Programme; open: () => void; suffix?: string }) {
  return <Surface className="title-card">
    <Action id={'tile-' + item.id} className="title-card-action" run={open}>
      <span className="title-card-content">
        <Picture item={item} />
        <span className="title-card-copy">
          <span className="title-card-line"><strong>{item.title}</strong><TitleFlags item={item} /></span>
          <small>{item.kind === 'replay' ? item.detail : [item.channel ?? labels[item.kind], item.detail].join(' · ')}</small>
          {suffix && <small className="title-card-status">{suffix}</small>}
        </span>
      </span>
    </Action>
  </Surface>;
}

export function Comparison({ settings, preview, update, toggle }: {
  settings: Settings; preview: boolean; update: (settings: Settings) => void; toggle: () => void;
}) {
  return <aside className="comparison" aria-label="Prototype comparison">
    <div className="comparison-inner">
      <div className="comparison-heading"><span className="eyebrow">Design review</span><strong>Premiere studio</strong></div>
      {!preview && <div className="comparison-choices">
        <div><span>Navigation</span><Tabs id="variant-nav" title="Navigation pattern" options={navigation} value={settings.nav} pick={(nav) => update({ ...settings,nav })} /></div>
        <div><span>Title cards</span><Tabs id="variant-tile" title="Title card pattern" options={tiles} value={settings.tile} pick={(tile) => update({ ...settings,tile })} /></div>
        <div><span>Page layout</span><Tabs id="variant-layout" title="Page layout" options={layouts} value={settings.layout} pick={(layout) => update({ ...settings,layout })} /></div>
      </div>}
      <div className="comparison-actions">
        {!preview && <Action id="reset-variants" run={() => update(defaultSettings)}>Reset</Action>}
        <Action id="preview-mode" run={toggle}>{preview ? 'Show choices' : 'Hide choices'}</Action>
      </div>
    </div>
  </aside>;
}

export function Mast({ page, settings, preview, route }: { page: Page; settings: Settings; preview: boolean; route: (page: Page) => void }) {
  const intercept = (event: MouseEvent<HTMLAnchorElement>, target: Page) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    route(target);
  };
  const brand = <a className="brand-lockup" href={locationFor(settings,'home',preview)} onClick={(event) => intercept(event,'home')} aria-label="Immerse home" data-stop="brand"><img src="../brand/logo.svg" width="35" height="35" alt="" /><span>immerse</span></a>;
  const link = (item: typeof pages[number]) => <GlassButton asChild pull={false} material="tinted" className="trial-action nav-link"
    data-stop={'nav-' + item.value} data-shared="GlassButton">
    <a href={locationFor(settings,item.value,preview)} aria-current={page === item.value ? 'page' : undefined} onClick={(event) => intercept(event,item.value)}>
      <span className="navigation-label"><Icon path={item.icon} /><span>{item.label}</span></span>
    </a>
  </GlassButton>;
  if (settings.nav === 'top') return <header className="premiere-mast trial-mast">{brand}
    <nav aria-label="Main"><Tabs id="main-nav" title="Main destinations" options={pages.map(({ value,label }) => ({ value,label }))} value={page} pick={route} /></nav>
  </header>;
  if (settings.nav === 'rail') return <header className="premiere-mast trial-mast">{brand}
    <nav className="destination-rail" aria-label="Main">{pages.map((item) => <div key={item.value}>{link(item)}</div>)}</nav>
  </header>;
  return <header className="premiere-mast trial-mast split-mast">{brand}
    <nav className="destination-split" aria-label="Main">
      <div>{link(pages[0])}{link(pages[2])}</div><div>{link(pages[1])}{link(pages[3])}</div>
    </nav>
  </header>;
}
