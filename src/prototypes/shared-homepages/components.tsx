import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { GlassBadge, GlassButton, GlassCard, GlassTabs } from '../../ui/liquid-glass';
import { art, categories, labels, languages } from './catalogue';
import type { Filter, Programme } from './catalogue';
import { ui } from './ui-language';

type ActionProps = { id: string; children: ReactNode; run: () => void; primary?: boolean; disabled?: boolean; className?: string; active?: boolean; name?: string; stationary?: boolean; icon?: ReactNode };
const play = <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m8 5 12 7L8 19Z" /></svg>;
const optics = { borderColor: '#ffd080', borderAlpha: .32, shadow: 0 };
export const NeutralGlass = createContext(false);

export function Action({ id, children, run, primary = false, disabled = false, className = '', active, name, stationary = false, icon }: ActionProps) {
  const neutral = useContext(NeutralGlass);
  const clear = neutral && !stationary;
  return <GlassButton data-stop={id} data-shared="GlassButton" data-watch-action={primary || undefined} data-glass-material={clear ? 'clear' : 'tinted'} aria-label={name && ui(name)}
    className={'trial-action ' + (primary ? 'trial-primary ' : '') + className}
    material={clear ? 'clear' : 'tinted'} tint={clear ? undefined : .97} pull={clear} size="lg" aria-pressed={active} disabled={disabled}
    icon={icon ?? (primary ? play : undefined)} iconPosition="start" onClick={run}>{typeof children === 'string' ? ui(children) : children}</GlassButton>;
}

export function Surface({ children, className = '', name }: { children: ReactNode; className?: string; name?: string }) {
  const neutral = useContext(NeutralGlass);
  return <GlassCard data-shared="GlassCard" aria-label={name} material={neutral ? 'clear' : 'tinted'} tint={neutral ? undefined : .97} optics={neutral ? undefined : optics}
    className={'trial-surface rounded-[17px] ' + className}>{children}</GlassCard>;
}

export function EmptyState({ title = 'No content available', description, children, className = '' }: {
  title?: string; description?: string; children?: ReactNode; className?: string;
}) {
  return <div className={`empty-state ${className}`}>
    <div role="status">
      <h2>{ui(title)}</h2>{description && <p>{ui(description)}</p>}
    </div>
    {children}
  </div>;
}

export function Signal({ children = 'Live', live = true, className = '' }: {
  children?: string; live?: boolean; className?: string;
}) {
  return <span className={`badge-slot trial-signal ${className}`} data-live-badge={live || undefined}>
    {live ? <GlassBadge className="immerse-live-reel" tint={.86} dotColor="#ff9196">{ui(children)}</GlassBadge> :
      <span className="status">{ui(children)}</span>}
  </span>;
}

export function Tabs<T extends string>({ id, title, options, value, pick }: {
  id: string; title: string; options: readonly { value: T; label: string; 'aria-label'?: string }[]; value: T; pick: (option: T) => void;
}) {
  const neutral = useContext(NeutralGlass);
  return <div data-segments={id} data-shared="GlassTabs" className="segment-shell">
    <GlassTabs aria-label={ui(title)} options={options.map((option) => ({ ...option, label: ui(option.label) }))} value={value} onValueChange={pick} size="lg"
      highlightClassName={neutral ? 'bg-white dark:bg-neutral-700' : 'trial-selection'} className="trial-tabs" />
  </div>;
}

export function Filters({ value, update, languagesOnly = false }: { value: Filter; update: (value: Filter) => void; languagesOnly?: boolean }) {
  return <div className="filters">
    <div><span className="filter-label">Language</span>
      <Tabs id="language" title="Language" options={languages.map((value) => ({ value, label: value }))} value={value.language}
        pick={(language) => update({ ...value, language })} />
    </div>
    {!languagesOnly && <div><span className="filter-label">Category</span>
      <Tabs id="category" title="Category" options={categories.map((value) => ({ value, label: value }))} value={value.category}
        pick={(category) => update({ ...value, category })} />
    </div>}
  </div>;
}

export function Artwork({ item, className = '' }: { item: Programme; className?: string }) {
  return <div className={'picture ' + className} aria-hidden="true"><img src={art(item.artwork)} alt="" width="768" height="512"
    decoding="async" draggable={false} /></div>;
}

export function MediaLine({ item }: { item: Programme }) {
  return <div className="media-line">{item.kind === 'live' && <Signal />}
    <span>{item.channel || labels[item.kind]} · {item.language}{item.category ? ' · ' + item.category : ''}</span>
  </div>;
}

export function ProgrammeEntry({ item, open, brief = false, prefix = '' }: {
  item: Programme; open: (item: Programme) => void; brief?: boolean; prefix?: string;
}) {
  return <Surface className={brief ? 'entry entry-brief' : 'entry'} name={item.title}>
    {!brief && <Artwork item={item} />}
    <div className="entry-copy">
      <MediaLine item={item} />
      <h3>{item.title}</h3>
      <p className="entry-detail">{item.detail}</p>
      <Action id={prefix + 'programme-' + item.id} run={() => open(item)} className="entry-action">{brief ? 'Open programme' : 'Programme details'}</Action>
    </div>
  </Surface>;
}
