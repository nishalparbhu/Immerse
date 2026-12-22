import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { previewFixture, previewUrl } from './preview-fixture.mjs';
import { surfaceCoverage } from './glass-surface-coverage.mjs';
import { browser } from '../search-workflow-experiment/revised/browser.mjs';

const output = resolve(import.meta.dirname, '../evidence/frosted-details');
const origin = new URL(previewUrl).origin;
const endpoint = origin + '/frosted-surface-fixture';
const channel = '1'.repeat(32);
const programme = '2'.repeat(32);
const details = previewUrl + `?geeta=1&page=home&title=${channel}&nav=rail&preview=1`;
const { cases: surfaceCases, failures: coverageFailures } = surfaceCoverage();
assert.deepEqual(coverageFailures, [], coverageFailures.join('\n'));
const [serve, serveButtonGroup] = await Promise.all([
  previewFixture(),
  previewFixture({ entryPoint: 'verification/fixtures/glass-button-group.tsx' }),
]);
const approved = {
  fill: 'linear-gradient(rgba(84, 105, 126, 0.44), rgba(84, 105, 126, 0.44))',
  rim: 'rgba(0, 0, 0, 0)',
  sample: [42, 51, 62],
  panelSample: [42, 51, 62],
  tolerance: 15,
};
const result = { reference: approved, cases: [], findings: [] };
await mkdir(output, { recursive: true });

const patches = {
  button: [.38, .66, .22, .29],
  panel: [.78, .90, .46, .54],
  field: [.55, .68, .23, .31],
  filter: [.52, .66, .21, .29],
};
const distance = (left, right) => Math.max(...left.map((value, channel) => Math.abs(value - right[channel])));

async function paint(surface, label, patch) {
  const path = label + '.png';
  const image = await surface.screenshot({ path: resolve(output, path), animations: 'disabled', timeout: 7000 });
  const rgb = await surface.evaluate(async (_, { base64, patch }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const [left, right, top, bottom] = patch;
    const { data } = ctx.getImageData(Math.floor(left * bitmap.width), Math.floor(top * bitmap.height),
      Math.ceil((right - left) * bitmap.width), Math.ceil((bottom - top) * bitmap.height));
    const channels = [[], [], []];
    for (let i = 0; i < data.length; i += 4) {
      for (let channel = 0; channel < 3; channel++) channels[channel].push(data[i + channel]);
    }
    return channels.map(values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]);
  }, { base64: image.toString('base64'), patch });
  return { rgb, screenshot: path };
}

function checkPaint(entry, name, sample, expected = approved.sample) {
  const delta = distance(sample.rgb, expected);
  const pass = entry.finish === 'frosted' ? delta <= approved.tolerance : delta > approved.tolerance;
  entry.surfaces.push({ name, ...sample, pass });
  if (!pass) result.findings.push(`${entry.label} · ${name} painted RGB ${sample.rgb.join(', ')}. ${entry.finish === 'frosted'
    ? `Expected Frosted near RGB ${expected.join(', ')} (tolerance ${approved.tolerance}).`
    : 'Expected Clear to stay distinct from Frosted.'}`);
}

async function useRenderer(page, entry) {
  await page.addInitScript(({ finish, webgl }) => {
    localStorage.setItem('immerse-glass-finish', finish);
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      if (type !== 'webgl2') return context.call(this, type, options);
      return webgl ? context.call(this, type, { ...options, failIfMajorPerformanceCaveat: false }) : null;
    };
    if (!window.WebGL2RenderingContext) return;
    const extension = WebGL2RenderingContext.prototype.getExtension;
    WebGL2RenderingContext.prototype.getExtension = function (name) {
      return name === 'WEBGL_debug_renderer_info' ? null : extension.call(this, name);
    };
  }, { finish: entry.finish, webgl: entry.webgl });
  await serve(page);
}

async function ready(control, entry) {
  await control.waitFor({ timeout: 7000 });
  await checkAttribute(control, 'data-glass-ready', entry.webgl);
}

async function checkAttribute(control, name, expected) {
  const found = await control.evaluate(async (node, { name, expected }) => {
    const deadline = performance.now() + 5000;
    while (node.hasAttribute(name) !== expected && performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
    }
    return node.hasAttribute(name);
  }, { name, expected });
  assert.equal(found, expected, `Expected ${name}=${expected}`);
}

async function popupRenderer(panel, entry) {
  await checkAttribute(panel, 'data-glass-off', !entry.webgl);
  if (entry.webgl) {
    await panel.locator(':scope > canvas').waitFor({ timeout: 7000 });
  }
  await panel.evaluate(async node => {
    await node.ownerDocument.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
}

async function checkPopup(page, entry, trigger, panel, name, { pointer = false, assertOpen } = {}) {
  await ready(trigger, entry);
  checkPaint(entry, name + ' trigger', await paint(trigger, `${entry.label}-${name}-trigger`, patches.button));
  if (pointer) await trigger.click({ timeout: 7000 });
  else await trigger.press('Enter', { timeout: 7000 });
  await panel.waitFor({ timeout: 7000 });
  await popupRenderer(panel, entry);
  checkPaint(entry, name + ' panel', await paint(panel, `${entry.label}-${name}-panel`, patches.panel), approved.panelSample);
  await assertOpen?.(panel);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden', timeout: 7000 });
  assert.ok(await trigger.evaluate(node => node.ownerDocument.activeElement === node), `Focus returned to ${name}`);
  entry.interactions.push(name + ' opens, closes on Escape and restores focus');
}

async function checkDetails(page, entry) {
  await page.route(endpoint, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    const channel = { Id: '${channel}', Name: 'Example News' };
    const programme = { Id: '${programme}', ChannelId: channel.Id, Name: 'Example live programme',
      StartDate: new Date(Date.now() - 60000).toISOString(), EndDate: new Date(Date.now() + 3600000).toISOString() };
    window.immerseGeetaPilot = { profile: () => 'glass-fixture',
      catalogue: async () => ({ live: [channel], liveProgrammes: [programme] }), schedule: async () => [programme],
      recordingAllowed: async () => true, record: async () => ({ state: 'saved', programme: programme.Id }),
      deleteRecording: async () => { throw new Error('Deletion outside the fixture'); } };
    </script><iframe title="Details" style="position:fixed;inset:0;width:100%;height:100%;border:0" src="${details}"></iframe>` }));
  await page.goto(endpoint);
  const frame = page.frameLocator('iframe');
  const row = frame.locator('.detail-actions');
  const watch = row.getByRole('button', { name: 'Watch', exact: true });
  const recorded = row.getByRole('button', { name: 'Recorded', exact: true });
  const more = row.getByRole('button', { name: 'More', exact: true });
  await Promise.all([watch, recorded, more].map(control => ready(control, entry)));
  const watchBlue = await watch.evaluate(node => getComputedStyle(node).backgroundColor.startsWith('color(srgb 0.141176 0.298039 0.780392'));
  if (!watchBlue) result.findings.push(`${entry.label} · Watch lost its Electric Blue accent.`);
  for (const [name, control] of [['Recorded', recorded], ['More', more]]) {
    if (!entry.webgl) continue;
    const original = await control.evaluate(node => {
      const css = getComputedStyle(node);
      const canvas = node.querySelector(':scope > canvas');
      return { fill: css.backgroundImage, rim: css.borderTopColor, canvas: canvas && getComputedStyle(canvas).visibility };
    });
    const match = original.fill === approved.fill && original.rim === approved.rim && original.canvas !== 'visible';
    if (match !== (entry.finish === 'frosted')) {
      result.findings.push(`${entry.label} · ${name} resting fill or rim differs from the approved finish.`);
    }
  }
  entry.watchBlue = watchBlue;
  checkPaint(entry, 'Recorded trigger', await paint(recorded, `${entry.label}-recorded-trigger`, patches.button));
  await recorded.click({ timeout: 7000 });
  const confirm = frame.getByText('Delete this recording?', { exact: true });
  await confirm.waitFor({ timeout: 7000 });
  await page.keyboard.press('Escape');
  await confirm.waitFor({ state: 'hidden', timeout: 7000 });
  entry.interactions.push('Recorded opens the confirmation and closes on Escape');
  await checkPopup(page, entry, more, frame.getByRole('menu', { name: 'More actions' }), 'more', { pointer: true });
}

async function checkSettings(page, entry) {
  await page.goto(previewUrl + '?page=settings&nav=rail&preview=1&geeta=1');
  await checkPopup(page, entry, page.getByRole('button', { name: /^App language,/ }),
    page.getByRole('menu', { name: 'App language', exact: true }), 'app-language', {
      async assertOpen(menu) {
        assert.ok(await menu.getByRole('menuitem').count() > 1, 'Language menu offers multiple choices');
        assert.equal(await menu.getByRole('menuitem', { name: 'English', exact: true }).getAttribute('aria-current'), 'true');
        entry.interactions.push('App language lists multiple options and marks English as the current choice');
      },
    });
  await page.getByRole('radio', { name: 'Visual', exact: true }).click({ timeout: 7000 });
  assert.equal(await page.locator('[data-stop=settings-about-glass], .premiere-foot').count(), 0);
  const permission = origin + '/recording-permission-fixture';
  await page.route(permission, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
    window.immerseGeetaPilot = { profile: () => 'permissions', catalogue: async () => ({live: [], liveProgrammes: []}),
      recordingAllowed: async () => false };
    </script><iframe title="Settings" style="position:fixed;inset:0;width:100%;height:100%;border:0" src="${previewUrl}?page=settings&nav=rail&preview=1&geeta=1"></iframe>` }));
  await page.goto(permission);
  const settings = page.frameLocator('iframe');
  await checkPopup(page, entry, settings.getByRole('button', { name: 'Disabled', exact: true }),
    settings.getByRole('dialog', { name: 'Recording', exact: true }), 'permission');
}

async function checkSearch(page, entry) {
  await page.goto(previewUrl + '?page=search&nav=rail&preview=1');
  const field = page.getByRole('combobox', { name: 'Search titles and channels' });
  const host = page.locator('.instant-glass-search > [data-glass-host]');
  await ready(host, entry);
  const layers = await page.locator('.interaction-rail [role=tablist]').evaluate(rail => ({
    lens: getComputedStyle(rail.querySelector('canvas')).visibility,
    tab: getComputedStyle(rail.querySelector('[aria-selected=true]')).backgroundColor,
    field: getComputedStyle(document.querySelector('.instant-glass-search [data-glass-host] > canvas')).visibility,
  }));
  assert.deepEqual(layers, { lens: 'visible', tab: 'rgba(0, 0, 0, 0)', field: 'visible' },
    'Keep the motion layer visible and paint the selection only on its moving highlight');
  checkPaint(entry, 'search field', await paint(host, `${entry.label}-search-field`, patches.field));
  await field.focus({ timeout: 7000 });
  const filters = host.locator('[data-glass-drop]:not([aria-hidden=true])');
  await filters.nth(3).waitFor({ timeout: 7000 });
  assert.equal(await filters.count(), 4, 'Search shows four category filters');
  const separated = await host.evaluate(node => {
    const outer = getComputedStyle(node);
    const surface = getComputedStyle(node, '::before');
    const firstFilter = node.querySelector('[data-glass-drop]:not([aria-hidden=true])');
    const gap = firstFilter.offsetLeft - (node.offsetWidth - Number.parseFloat(surface.right));
    return outer.backgroundImage === 'none' && outer.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      (surface.content === 'none' || gap >= 4);
  });
  assert.ok(separated, 'Search leaves at least 4px between the field paint and the first filter when using the separate CSS surfaces');
  for (const [index, name] of ['Live TV', 'Catch-up', 'Movies', 'Series'].entries()) {
    checkPaint(entry, `search ${name} filter`, await paint(filters.nth(index), `${entry.label}-filter-${index}`, patches.filter));
  }
  await field.press('ArrowLeft', { timeout: 7000 });
  await page.locator('[data-stop="nav-home"]:focus').waitFor({ timeout: 7000 });
  await field.focus({ timeout: 7000 });
  await filters.first().click({ timeout: 7000 });
  assert.equal((await host.locator('button[aria-pressed=true]').first().textContent({ timeout: 7000 })).trim(), 'Live TV');
  entry.interactions.push('Search shows four filters, returns focus to navigation and selects Live TV');
}

async function checkButtonGroup(page, entry, { label, stop, buttons, selection }) {
  const group = page.getByRole('toolbar', { name: label, exact: true }).and(page.locator(`[data-stop="${stop}"]`));
  await ready(group, entry);
  checkPaint(entry, stop + ' group', await paint(group, `${entry.label}-${stop}-group`, [.78, .86, .16, .23]));
  const controls = group.getByRole('button');
  const button = name => group.getByRole('button', { name, exact: true });
  assert.equal(await controls.count(), buttons.length, `${label}: expected button count`);
  for (const [index, name] of buttons.entries()) {
    await controls.nth(index).and(button(name)).waitFor({ timeout: 7000 });
  }
  if (buttons.length > 1) {
    const first = button(buttons[0]);
    const second = button(buttons[1]);
    const vertical = await group.getAttribute('aria-orientation') === 'vertical';
    const rtl = await group.evaluate(node => getComputedStyle(node).direction === 'rtl');
    await first.focus();
    await first.press(vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight');
    assert.ok(await second.evaluate(node => node.ownerDocument.activeElement === node), `${label}: arrows move focus between buttons`);
    entry.interactions.push(stop + ' responds to arrow keys');
  }
  if (selection) await checkGroupSelection(entry, stop, button(selection.initial), button(selection.activate));
}

async function checkGroupSelection(entry, stop, first, second) {
  assert.equal(await first.getAttribute('aria-pressed'), 'true');
  await second.press('Enter');
  assert.equal(await first.getAttribute('aria-pressed'), 'false');
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  const selected = await paint(second, `${entry.label}-${stop}-selected`, patches.button);
  const unselected = await paint(first, `${entry.label}-${stop}-unselected`, patches.button);
  const pass = distance(selected.rgb, unselected.rgb) >= 15;
  entry.surfaces.push({ name: stop + ' selection', ...selected, unselected: unselected.rgb, pass });
  if (!pass) result.findings.push(`${entry.label} · ${stop} selected and unselected buttons look too similar.`);
  entry.interactions.push(stop + ' updates the selected item on Enter');
}

async function checkGroupFixture(page, entry) {
  await serveButtonGroup(page);
  await page.goto(previewUrl + '?preview=1');
  await checkButtonGroup(page, entry, {
    label: 'Display density', stop: 'glass-density-fixture', buttons: ['Compact', 'Comfortable'],
    selection: { initial: 'Compact', activate: 'Comfortable' },
  });
}

async function checkRegisteredSurfaces(page, entry) {
  for (const surface of surfaceCases) {
    const { page: destination, label, stop } = surface;
    try {
      await page.goto(previewUrl + '?page=' + destination + '&nav=rail&preview=1');
      if (surface.component === 'button-group') {
        await checkButtonGroup(page, entry, surface);
      } else {
        await checkPopup(page, entry, page.locator(`[data-stop="${stop}"]`),
          page.getByRole('menu', { name: label, exact: true }), stop, {
            async assertOpen(panel) {
              assert.ok(await panel.locator('[role^="menuitem"]').count() > 0, `${label} displays actions`);
              await page.screenshot({ path: resolve(output, `${entry.label}-${stop}-open.png`), animations: 'disabled' });
            },
          });
      }
    } catch (error) {
      result.findings.push(`${entry.label} · ${stop}: ${error.message.split('\n')[0]}`);
    }
  }
}

for (const webgl of [true, false]) {
  const engine = await browser({ softwareWebGL: webgl });
  try {
    for (const finish of ['frosted', 'clear']) {
      const entry = { finish, webgl, label: `${finish}-${webgl ? 'webgl' : 'fallback'}`, surfaces: [], interactions: [] };
      const page = await engine.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await useRenderer(page, entry);
        for (const check of [checkDetails, checkSettings, checkSearch, checkRegisteredSurfaces, checkGroupFixture]) {
          try { await check(page, entry); }
          catch (error) { result.findings.push(`${entry.label} · ${check.name}: ${error.message.split('\n')[0]}`); }
        }
      } finally {
        await page.close();
      }
      result.cases.push(entry);
    }
  } finally {
    await engine.close();
  }
}

await writeFile(resolve(output, 'report.json'), JSON.stringify(result, null, 2) + '\n');
for (const finding of result.findings) console.error(finding);
const surfaces = result.cases.flatMap(entry => entry.surfaces);
console.log(`Frosted material gate: ${surfaces.filter(surface => surface.pass).length}/${surfaces.length} rendered surfaces matched.`);
process.exitCode = result.findings.length ? 1 : 0;
