import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describe, scan } from './check-ui-components.mjs';

test('app code must use shared components when Liquid Glass provides them', () => {
  const cases = [
    ['src/home.tsx', 'const home = <article className="programme-card"><button>Play</button></article>', ['card', 'button']],
    ['src/home.mjs', 'const shell = { view: html => html.main(html["button"]("Play"), html.section({ class: "card" })) };', ['button', 'card']],
    ['src/home.js', 'const markup = `<input type="search"><div role="tablist"></div>`;', ['search', 'tabs']],
    ['src/home.html', '<span class="live-badge">Live</span><script>document.createElement("dialog")</script>', ['dialog', 'badge']],
    ['src/home.js', 'import { Button } from "@radix-ui/themes"; import("./ui/vendor/liquid-glass/glass-button");', ['library', 'library']],
    ['src/home.js', 'const action = label => \'<button class="action" data-key="\' + attrs + \'">\' + label + \'</button>\';', ['button']],
    ['src/home.jsx', 'const toast = <div className="toast" />; const audio = <input role="switch" type="checkbox" />;', ['toast', 'switch']],
    ['src/home.js', 'const dialog = document["createElement"]("dialog");', ['dialog']],
    ['src/home.tsx', 'import { Button } from "@ui-sdk/react/button";', ['library']],
  ];
  for (const [file, source, kinds] of cases) {
    assert.deepEqual(scan(file, source, []).map(finding => finding.kind), kinds, file);
  }
});

test('a product-specific guide can compose shared controls and use an approved platform fallback', () => {
  const source = 'import { GlassButton, GlassCard } from "./ui/liquid-glass";'
    + 'const Guide = () => <main><table><tbody><tr><td><GlassCard><GlassButton>Play</GlassButton></GlassCard></td></tr></tbody></table></main>;';
  assert.deepEqual(scan('src/guide.tsx', source, []), []);
  const fallback = {file:'src/ui/fallbacks/button.tsx', kind:'button'};
  assert.deepEqual(scan(fallback.file, 'const control = <button>Play</button>;', [fallback]), []);
  assert.equal(scan('src/home.tsx', 'const control = <button>Play</button>;', [fallback]).length, 1);
});

test('the lookup distinguishes local components, upstream components and unknown controls', () => {
  assert.match(describe('GlassCard'), /GlassCard is available locally/);
  assert.match(describe('search'), /GlassSearch is available locally/);
  assert.match(describe('dropdown menu'), /GlassDropdownMenu is available locally/);
  assert.match(describe('button group'), /GlassButtonGroup is available locally/);
  assert.match(describe('range slider'), /RangeSlider is in the upstream catalogue/);
  assert.match(describe('channel lineup'), /Check https:\/\/liquidglass\.onemorethink\.dev\/docs before building/);
});

