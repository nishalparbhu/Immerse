const selector = '[data-stop], [data-segments] [role="radio"]';
const radio = '[role="radio"]';
const stop = (node: Element | null) => node?.closest<HTMLElement>(selector);
const usable = (node: HTMLElement) => !!node.getClientRects().length && !node.matches(':disabled,[aria-disabled="true"]');

export function focusKey(node: Element | null = document.activeElement) {
  const el = stop(node);
  if (!el) return '';
  const group = el.closest<HTMLElement>('[data-segments]');
  if (group && el.matches(radio)) return group.dataset.segments + ':' + Array.from(group.querySelectorAll(radio)).indexOf(el);
  return el.dataset.stop || '';
}

export function focusOn(id: string, scroll = true, scope: Document | HTMLElement = document) {
  const el = Array.from(scope.querySelectorAll<HTMLElement>(selector)).find((node) => focusKey(node) === id && usable(node));
  if (!el) return false;
  el.focus({ preventScroll: true });
  if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}

const remoteAliases: Readonly<Record<string, string>> = {
  Accept: 'Enter', OK: 'Enter', Select: 'Enter', Return: 'Escape', Back: 'Escape', Backspace: 'Escape',
  BrowserBack: 'Escape', GoBack: 'Escape', NavigateBackward: 'Escape', XF86Back: 'Escape',
};
const remoteCodes: Readonly<Record<number, string>> = {
  4: 'Escape', 8: 'Escape', 13: 'Enter', 27: 'Escape', 37: 'ArrowLeft', 38: 'ArrowUp',
  39: 'ArrowRight', 40: 'ArrowDown', 461: 'Escape', 10009: 'Escape',
};

export function remoteKey(event: KeyboardEvent) {
  const key = event.key === 'Unidentified' || !event.key ? remoteCodes[event.keyCode] : event.key;
  return remoteAliases[key] ?? key;
}

export function spatial(event: KeyboardEvent, back: () => boolean, initial: () => string, scope: Document | HTMLElement = document, leftRailHome?: string, withinContent = false) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
  const key = remoteKey(event);
  if (key === 'Escape' && !event.repeat && back()) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  const observed = stop(document.activeElement);
  const active = observed && scope.contains(observed) ? observed : null;
  const moveFocus = (key: string) => focusOn(key, true, scope);
  if (key === 'Enter' && active && (event.key !== 'Enter' || active.matches(radio))) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) active.click();
    return;
  }
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) return;
  document.documentElement.dataset.remote = 'true';
  event.preventDefault();
  event.stopPropagation();
  if (!active) {
    moveFocus(initial()) || moveFocus(focusKey(scope.querySelector(selector)));
    return;
  }
  const centre = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2, r.left, r.right, r.top, r.bottom];
  };
  const vertical = key === 'ArrowDown' || key === 'ArrowUp';
  const positive = key === 'ArrowDown' || key === 'ArrowRight';
  const [x, y, left, right, top, bottom] = centre(active);
  const group = active.closest('[data-segments]');
  const selected = (id: string) => focusKey(scope.querySelector('[data-segments="' + id + '"] [role="radio"][aria-checked="true"]'));
  const current = group?.getAttribute('data-segments');
  if (key === 'ArrowDown') {
    if (current === 'feed' && moveFocus(selected('language'))) return;
    if (current === 'language' && moveFocus(selected('category'))) return;
    if (current === 'category' && moveFocus(focusKey(scope.querySelector('[data-stop^="programme-"]')))) return;
    if (active.dataset.stop === 'detail-back' && moveFocus('watch')) return;
  }
  if (key === 'ArrowUp' && current === 'category' && moveFocus(selected('language'))) return;
  if (key === 'ArrowRight' && active.dataset.stop?.startsWith('switch-') && moveFocus(selected('language'))) return;
  if (group && !vertical) {
    const nodes = [...group.querySelectorAll<HTMLElement>(radio)].filter(usable);
    const next = nodes[nodes.indexOf(active) + (positive ? 1 : -1)];
    if (next) { moveFocus(focusKey(next)); return; }
  }
  const railKey = document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  const main = withinContent || key === railKey && leftRailHome ? active.closest('main') : null;
  const ranked = [...scope.querySelectorAll<HTMLElement>(selector)].filter((el) => active !== el && usable(el) && (!main || main.contains(el))).flatMap((el) => {
    const [tx, ty, l, r, t, b] = centre(el);
    const along = (positive ? 1 : -1) * (vertical ? ty - y : tx - x);
    if (along < 3) return [];
    const across = Math.abs(vertical ? tx - x : ty - y);
    const gap = vertical ? Math.max(0, l - right, left - r) : Math.max(0, t - bottom, top - b);
    if (main && key === railKey && leftRailHome && gap > 0) return [];
    return [{ el, score: along + across * .6 + gap * 3.5 }];
  }).sort((a, b) => a.score - b.score);
  if (ranked[0]) moveFocus(focusKey(ranked[0].el));
  else if (main && key === railKey && leftRailHome) focusOn(leftRailHome, false);
}
