export type GlassFinish = 'clear' | 'frosted';
const key = 'immerse-glass-finish';

export function readGlassFinish(): GlassFinish {
  try { if (localStorage.getItem(key) === 'frosted') return 'frosted'; } catch {}
  return 'clear';
}

function applyGlassFinish(finish: GlassFinish) {
  document.documentElement.dataset.immerseGlass = finish;
}

export function setGlassFinish(finish: GlassFinish) {
  applyGlassFinish(finish);
  try { localStorage.setItem(key, finish); } catch {}
}

export function initGlassFinish() {
  applyGlassFinish(readGlassFinish());
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) applyGlassFinish(readGlassFinish());
  });
}
