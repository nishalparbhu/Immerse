import { startTransition, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { GlassButton, GlassCard, GlassFinishContext, GlassSearch } from '../../src/ui/liquid-glass';
import { EmptyState } from '../../src/prototypes/shared-homepages/components';
import type { Programme } from '../../src/prototypes/shared-homepages/catalogue';
import { focusKey, focusOn, remoteKey } from '../../src/prototypes/shared-homepages/spatial';
import { ui } from '../../src/prototypes/shared-homepages/ui-language';
import { NavigationIcon } from './navigation-icons';
import { LoadingTiles } from './loading-skeleton';
import { searchCandidates, searchItem, searchShelfKind } from './search-query';

const frostOptics = {
  tintColor: '#54697e', rim: 0, light: 0, inner: 0, reflection: 0, caustic: 0, mirror: 0,
  shadow: 0, outlineAlpha: 0, borderAlpha: 0, cursorLight: false, saturation: .95,
  dark: { tint: .44, outlineAlpha: 0, borderAlpha: 0 },
};
const groups = [['live', 'Live TV', 'guide'], ['replay', 'Catch-up', 'history'], ['movies', 'Movies', 'clapperboard'], ['series', 'Series', 'layers']] as const;
type Scope = typeof groups[number][0];
const keys = [
  ['1', '.,?!1'], ['2', 'abc2'], ['3', 'def3'], ['4', 'ghi4'], ['5', 'jkl5'], ['6', 'mno6'],
  ['7', 'pqrs7'], ['8', 'tuv8'], ['9', 'wxyz9'], ['*', 'Delete'], ['0', ' 0'],
] as const;
const firstResult = (scope: ParentNode | null) => scope?.querySelector('[data-search-results] [data-stop^="tile-"]') ?? null;
const noCandidates = { matches: [], fuzzy: [] };
const typingQuietMs = 160;
const keyLabel = (digit: string, letters: string) => digit === '0' ? ui('Space') : digit === '*' ?
  ui(letters) : letters.replace(/\d/g, '').toUpperCase();

export function searchDirection(key: string, control: HTMLElement, closeKeypad?: () => unknown) {
  const root = control.closest<HTMLElement>('.instant-search');
  if (!root || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return false;
  if (control.closest('[data-search-keypad]')) {
    const index = Number(control.dataset.searchKey);
    const column = index % 3;
    if (key === 'ArrowUp') index < 3 ? closeKeypad?.() : focusOn(`search-key-${index - 3}`, false);
    if (key === 'ArrowDown' && index < 9) focusOn(`search-key-${Math.min(index + 3, keys.length - 1)}`, false);
    if (key === 'ArrowLeft' && column > 0) focusOn(`search-key-${index - 1}`, false);
    if (key === 'ArrowRight' && column < 2) focusOn(`search-key-${index + 1}`, false);
    return true;
  }
  const grid = control.closest('[data-search-recent-grid]');
  if (grid && control.matches('.interaction-tile-action')) {
    return spatialRecentGrid(key, control, grid);
  }
  return key === 'ArrowUp' && control.closest('[data-search-results] .shelf') === firstResult(root)?.closest('.shelf') && focusOn('search-field');
}

function spatialRecentGrid(key: string, control: HTMLElement, grid: Element) {
  const origin = control.getBoundingClientRect();
  const vertical = key === 'ArrowUp' || key === 'ArrowDown';
  const sign = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
  const candidates = [...grid.querySelectorAll<HTMLElement>('.interaction-tile-action')].flatMap(button => {
    const next = button.getBoundingClientRect();
    const along = sign * (vertical ? next.top - origin.top : next.left - origin.left);
    const across = Math.abs(vertical ? next.left - origin.left : next.top - origin.top);
    return along > 3 && (vertical || across < 3) ? [{ button, score: along + across * .65 }] : [];
  }).sort((a, b) => a.score - b.score);
  if (candidates[0]) focusOn(focusKey(candidates[0].button));
  else if (key === 'ArrowUp') focusOn('search-field');
  else if (key === 'ArrowLeft' && document.documentElement.dir !== 'rtl' || key === 'ArrowRight' && document.documentElement.dir === 'rtl') focusOn('nav-home', false);
  return true;
}

export function InstantSearch({ items, recent, query, initialQuery, change, rememberDraft, open, renderShelf, renderRecent, backAction, tv, pending, remote, verifiedProgrammes, consolidate }: {
  items: Programme[]; recent: Programme[]; query: string; initialQuery: string; change: (value: string) => void;
  rememberDraft: (value: string) => void; remote: boolean;
  open: (item: Programme) => void; tv: boolean; pending: boolean;
  verifiedProgrammes?: Programme[];
  consolidate: (items: Programme[]) => Programme[];
  renderShelf: (id: string, label: string, items: Programme[], loading?: boolean) => ReactNode;
  renderRecent: (items: Programme[]) => ReactNode;
  backAction: RefObject<(() => boolean) | null>;
}) {
  const root = useRef<HTMLElement>(null);
  const frost = useContext(GlassFinishContext) === 'frosted';
  const field = useRef<HTMLDivElement>(null);
  const cycling = useRef<{ digit: string; base: string; index: number; time: number }>();
  const choosing = useRef(false);
  const [browsingSuggestions, setBrowsingSuggestions] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [keypad, setKeypad] = useState(false);
  const [scope, setScope] = useState<Scope | null>(null);
  const [filterRevision, setFilterRevision] = useState(0);
  const worker = useRef<Worker>();
  const indexed = useRef(new Map<Programme, number>());
  const nextIndex = useRef(0);
  const request = useRef(0);
  const [workerFailed, setWorkerFailed] = useState(false);
  const [draft, setDraft] = useState(initialQuery);
  const latestDraft = useRef(initialQuery);
  const settle = useRef<number>();
  const term = draft.trim();
  const now = useMemo(() => Date.now(), [items, term]);
  const shouldIndex = Boolean(term);
  const offThread = location.protocol !== 'file:' && typeof Worker === 'function' && !workerFailed;
  const verifiedIds = useMemo(() => verifiedProgrammes?.map(({ id }) => id) ?? [], [verifiedProgrammes]);
  const [computed, setComputed] = useState<{
    term: string; items: Programme[]; verified: string[]; candidates: ReturnType<typeof searchCandidates>;
  }>();
  useEffect(() => {
    if (!offThread) return;
    let background: Worker;
    try { background = new Worker(new URL('search-results.worker.js', document.baseURI)); }
    catch { setWorkerFailed(true); return; }
    background.addEventListener('error', () => setWorkerFailed(true));
    worker.current = background;
    return () => { worker.current = undefined; indexed.current.clear(); background.terminate(); };
  }, [offThread]);
  useEffect(() => {
    const background = worker.current;
    if (!background || !shouldIndex) return;
    const previous = indexed.current;
    const next = new Map<Programme, number>();
    const added: [number, ReturnType<typeof searchItem>][] = [];
    const inventory = items.map(item => {
      let id = next.get(item) ?? previous.get(item);
      if (id === undefined) {
        id = nextIndex.current++;
        added.push([id, searchItem(item)]);
      }
      next.set(item, id);
      return id;
    });
    const removed = [];
    for (const [item, id] of previous) if (!next.has(item)) removed.push(id);
    background.postMessage({ inventory, added, removed });
    indexed.current = next;
  }, [offThread, items, shouldIndex]);
  useEffect(() => {
    const background = worker.current;
    if (!background || !term) return;
    const id = ++request.current;
    let publishTimer: number | undefined;
    background.onmessage = ({ data }) => {
      if (data.id !== id) return;
      const publish = () => {
        if (term !== latestDraft.current.trim()) {
          publishTimer = window.setTimeout(publish, typingQuietMs);
          return;
        }
        startTransition(() => setComputed({ term, items, verified: verifiedIds, candidates: data }));
      };
      publish();
    };
    background.postMessage({ id, term, verified: verifiedIds, now });
    return () => { window.clearTimeout(publishTimer); background.onmessage = null; };
  }, [offThread, items, term, verifiedIds, now]);
  const cached = computed?.term === term && computed.items === items && computed.verified === verifiedIds;
  const localInventory = useMemo(() => offThread || !shouldIndex ? [] : items.map(searchItem), [offThread, items, shouldIndex]);
  const candidates = useMemo(() => !term ? noCandidates : offThread ? cached ? computed.candidates : noCandidates :
    searchCandidates(localInventory, term, verifiedIds, now), [localInventory, term, verifiedIds, now, offThread, cached, computed]);
  const searching = pending || Boolean(term && (offThread && !cached || remote && draft !== query));
  const results = useMemo(() => consolidate(candidates.matches.map(index => items[index])), [items, candidates, consolidate]);
  const suggestions = useMemo(() => {
    if (!term) return [];
    const byKind = new Map<Scope, Programme[]>(groups.map(([kind]) => [kind, []]));
    const add = (item: Programme) => {
      const list = byKind.get(searchShelfKind(item, now));
      if (list && list.length < 5 && !list.some(candidate => candidate.id === item.id)) list.push(item);
    };
    for (const item of results) add(item);
    const missing = new Set([...byKind].filter(([, list]) => list.length < 5).map(([kind]) => kind));
    if (missing.size) {
      for (const index of candidates.fuzzy) {
        const item = items[index];
        const kind = searchShelfKind(item, now);
        if (missing.has(kind)) {
          add(item);
          if (byKind.get(kind)?.length === 5) missing.delete(kind);
          if (!missing.size) break;
        }
      }
    }
    return consolidate([...byKind.values()].flat());
  }, [items, results, term, now, consolidate, candidates]);
  const visibleSuggestions = showSuggestions && !keypad && suggestions.some(item => !scope || searchShelfKind(item, now) === scope);
  const iconFor = (icon: typeof groups[number][2]) => <NavigationIcon name={icon} />;
  const layers = groups.map(([kind, label, icon]) => ({ value: kind, label: ui(label), icon: iconFor(icon),
    items: !showSuggestions || keypad ? [] : suggestions.filter(item => searchShelfKind(item, now) === kind).slice(0, 5)
      .map(item => ({ value: item.id, label: item.title, description: item.channel, keywords: [term] })),
  }));
  const activeLayers = !tv ? layers : scope ? layers.filter(layer => layer.value === scope) :
    [{ value: 'compact', label: ui('Titles'), items: layers.flatMap(layer => layer.items) }];

  function changeQuery(value: string) {
    if (value === latestDraft.current) return;
    latestDraft.current = value;
    rememberDraft(value);
    window.clearTimeout(settle.current);
    const publish = () => startTransition(() => {
      setDraft(value);
      change(value);
    });
    if (value.trim()) settle.current = window.setTimeout(publish, typingQuietMs);
    else publish();
  }

  useEffect(() => {
    if (draft !== query && draft === latestDraft.current) startTransition(() => change(draft));
  }, [draft, query, change]);
  useEffect(() => () => window.clearTimeout(settle.current), []);

  function write(value: string) {
    const input = field.current?.querySelector('input');
    if (input) {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    changeQuery(value);
  }

  useLayoutEffect(() => {
    const input = field.current?.querySelector('input');
    if (!input) return;
    input.dataset.stop = 'search-field';
    input.dataset.localNavigation = '';
    if (input.value !== latestDraft.current) write(latestDraft.current);
    if (tv && (!document.activeElement?.closest('a, button, input') || (!scope && document.activeElement.closest('.instant-touch-scopes')))) input.focus({ preventScroll: true });
  }, [tv, filterRevision]);

  useLayoutEffect(() => {
    if (tv && keypad) focusOn('search-key-4', false);
  }, [tv, keypad]);

  function closeKeypad() {
    setKeypad(false);
    cycling.current = undefined;
    setBrowsingSuggestions(false);
    focusOn('search-field', false);
    setShowSuggestions(true);
  }

  useLayoutEffect(() => {
    backAction.current = () => {
      if (!tv) return false;
      if (keypad) { closeKeypad(); return true; }
      if (root.current?.querySelector('.instant-touch-scopes')?.contains(document.activeElement)) {
        focusOn('search-field', false);
        return true;
      }
      if (showSuggestions && visibleSuggestions && field.current?.contains(document.activeElement)) {
        setShowSuggestions(false);
        return true;
      }
      return false;
    };
    return () => { backAction.current = null; };
  }, [backAction, tv, keypad, showSuggestions, visibleSuggestions]);

  function chooseScope(value: Scope | null) {
    setBrowsingSuggestions(false);
    setScope(value);
    setFilterRevision(revision => revision + 1);
  }

  function press(index: number) {
    const [digit, letters] = keys[index];
    const current = field.current?.querySelector('input')?.value ?? draft;
    if (digit === '*') {
      cycling.current = undefined;
      write(Array.from(current).slice(0, -1).join(''));
      return;
    }
    const previous = cycling.current;
    const time = performance.now();
    const repeat = previous?.digit === digit && time - previous.time < 820;
    const next = repeat ? { digit, base: previous.base, index: (previous.index + 1) % letters.length, time }
      : { digit, base: current, index: 0, time };
    write(next.base + letters[next.index]);
    cycling.current = next;
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    const key = remoteKey(event.nativeEvent);
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const digit = /^[0-9*]$/.test(event.key) ? event.key : /^Numpad[0-9]$/.test(event.code) ? event.code.slice(-1) :
      (!event.key || event.key === 'Unidentified') && event.nativeEvent.keyCode >= 48 && event.nativeEvent.keyCode <= 57 ?
        String(event.nativeEvent.keyCode - 48) : undefined;
    if (tv && digit && (target.dataset.stop === 'search-field' || target.closest('[data-search-keypad]'))) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        setKeypad(true);
        press(keys.findIndex(([value]) => value === digit));
      }
      return;
    }
    const inKeypad = target.closest('[data-search-keypad]');
    if (inKeypad && (key === 'Enter' || key === 'Escape' || key.startsWith('Arrow'))) {
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Escape') closeKeypad();
      else if (key === 'Enter' && !event.repeat) target.closest('button')?.click();
      else searchDirection(key, target, closeKeypad);
      return;
    }
    if (target.closest('.instant-touch-scopes')) {
      const options = [...root.current!.querySelectorAll<HTMLButtonElement>('.instant-touch-scopes button')];
      const position = options.indexOf(target as HTMLButtonElement);
      if (!['ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape'].includes(key) || position < 0) return;
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Enter' && !event.repeat) target.click();
      if (key === 'ArrowDown' || key === 'Escape') focusOn('search-field', false);
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const left = key === (document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft');
        const next = options[position + (left ? -1 : 1)];
        if (next) next.focus();
        else if (left) focusOn('nav-home', false);
      }
      return;
    }
    if (tv && target.matches('[data-glass-drop]')) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      const choices = Array.from(field.current?.querySelectorAll<HTMLButtonElement>('[data-glass-drop]:not([aria-hidden=true])') ?? []);
      if (key === 'Enter') target.click();
      else if (key === 'ArrowDown') focusOn(focusKey(firstResult(root.current))) || focusOn('search-field');
      else if (key === 'ArrowUp') focusOn('search-field');
      else if (key === 'ArrowRight') (choices[choices.indexOf(target as HTMLButtonElement) + 1] ?? firstResult(root.current) as HTMLElement | null)?.focus();
      else if (choices.indexOf(target as HTMLButtonElement) > 0) choices[choices.indexOf(target as HTMLButtonElement) - 1].focus();
      else focusOn('search-field');
      return;
    }
    if (!(target instanceof HTMLInputElement)) return;
    const hasSuggestions = showSuggestions && visibleSuggestions && Boolean(field.current?.querySelector('[role="option"]'));
    const railKey = document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    if (key === railKey && !target.value) {
      event.preventDefault();
      event.stopPropagation();
      document.documentElement.dataset.remote = 'true';
      focusOn('nav-home', false);
    } else if (tv && key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      focusOn(`search-compact-${scope ?? 'live'}`, false);
    } else if (key === 'Enter' && browsingSuggestions && target.getAttribute('aria-activedescendant')) {
      const option = document.getElementById(target.getAttribute('aria-activedescendant')!);
      if (option && field.current?.contains(option)) {
        event.preventDefault();
        event.stopPropagation();
        option.click();
      }
    } else if (!tv && key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      setShowSuggestions(false);
    } else if (tv && (key === 'Enter' ||
      key === 'Escape' && event.key !== 'Backspace' && (keypad || hasSuggestions))) {
      event.preventDefault();
      event.stopPropagation();
      if (key === 'Enter') setKeypad(true);
      else if (keypad) closeKeypad();
      else { setBrowsingSuggestions(false); setShowSuggestions(false); }
    } else if (tv && key === 'ArrowRight' && (target.selectionEnd === target.value.length || !target.value)) {
      event.preventDefault();
      event.stopPropagation();
      const scopeButton = field.current?.querySelector<HTMLButtonElement>('[data-glass-drop]:not([aria-hidden=true])');
      if (scopeButton) scopeButton.focus();
      else focusOn('search-compact-live') || focusOn(focusKey(firstResult(root.current)));
    } else if (key === 'ArrowDown') {
      if (hasSuggestions && !browsingSuggestions && target.getAttribute('aria-activedescendant')) {
        setBrowsingSuggestions(true);
        event.preventDefault();
        event.stopPropagation();
      } else if (hasSuggestions) {
        setBrowsingSuggestions(true);
      } else if (focusOn(focusKey(firstResult(root.current)))) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  }

  const searchResults = results.filter(item => !scope || searchShelfKind(item, now) === scope);
  return <section className="instant-search" ref={root} onKeyDownCapture={navigate} aria-labelledby="destination-title"
    data-query={Boolean(term)} data-tv-search={tv || undefined}
    onPointerDownCapture={event => {
      if (keypad && event.target instanceof Element && !event.target.closest('.instant-keypad-panel, input[data-stop="search-field"]')) setKeypad(false);
    }}>
    <div className="instant-search-controls">
    <h1 id="destination-title">{ui('Search')}</h1>
    <div className="instant-search-field" ref={field}
      data-suggesting={visibleSuggestions || undefined}
      data-browsing-suggestions={browsingSuggestions || undefined}
      onClick={event => { if (tv && event.target instanceof HTMLInputElement) setKeypad(true); }}
      onInputCapture={(event) => { if (event.nativeEvent.isTrusted) cycling.current = undefined; }}
      onFocusCapture={() => { setBrowsingSuggestions(false); setShowSuggestions(true); }} onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false);
      }}>
      <GlassSearch key={`${tv}:${filterRevision}`} className="instant-glass-search" label={ui('Search titles and channels')}
        placeholder={ui('Try “football tonight”')} tempo="quick" limit={5} empty={null}
        layersAfter={150} optics={frost ? frostOptics : undefined} tint={frost ? .44 : undefined} blur={frost ? 10 : undefined}
        layers={activeLayers} defaultLayer={scope} onLayerChange={(value) => setScope(value as Scope | null)} onQueryChange={(value) => {
          if (choosing.current && !value) { choosing.current = false; return; }
          const focused = field.current?.contains(document.activeElement);
          startTransition(() => {
            setBrowsingSuggestions(false);
            if (focused) setShowSuggestions(true);
          });
          changeQuery(value);
        }} onAction={(option) => {
          const item = suggestions.find(({ id }) => id === option.value);
          if (item) { choosing.current = true; open(item); }
        }} />
      {term && <GlassButton className="trial-action instant-clear-search" data-stop="clear-search" aria-label={ui('Clear search')} onClick={() => {
        write('');
        focusOn('search-field', false);
      }}><NavigationIcon name="close" /></GlassButton>}
    </div>
    {tv && <div className="instant-touch-scopes" data-local-navigation="" role="group" aria-label={ui('Search filters')}>
      {groups.map(([kind, label, icon]) => <GlassButton key={kind} size="sm" pull={false} className="trial-action"
        data-stop={`search-compact-${kind}`} aria-label={ui(label)} title={ui(label)} aria-pressed={scope === kind} onClick={() => chooseScope(scope === kind ? null : kind)}>
        {iconFor(icon)}
      </GlassButton>)}
    </div>}
    </div>
      {tv && keypad && <GlassCard className="instant-keypad-panel" tint={0.93} role="group" aria-label={ui('TV search keypad')}>
        <div className="instant-keypad" data-search-keypad data-local-navigation="" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setKeypad(false);
        }}>
          {keys.map(([digit, letters], index) => <GlassButton key={digit} className="instant-key"
            data-stop={`search-key-${index}`} data-search-key={index} aria-label={`${digit} ${keyLabel(digit, letters)}`}
            onClick={() => press(index)}><strong>{digit}</strong><span>{keyLabel(digit, letters)}</span></GlassButton>)}
        </div>
      </GlassCard>}
    <div data-search-results>
      {!term ? (recent.length > 0 && renderRecent(recent)) : <>
        {groups.map(([kind, label]) => {
          const shelf = searchResults.filter(item => searchShelfKind(item, now) === kind);
          return shelf.length ? renderShelf(`search-${kind}`, `${ui(label)} (${new Intl.NumberFormat(document.documentElement.lang).format(shelf.length)})`, shelf) : null;
        })}
        {searching && <LoadingTiles label={ui('Loading search titles')} />}
        {!searching && !searchResults.length && <EmptyState />}
      </>}
    </div>
  </section>;
}
