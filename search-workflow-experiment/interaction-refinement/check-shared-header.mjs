import assert from 'node:assert/strict';
import { browser } from '../revised/browser.mjs';
import { previewFixture, previewUrl } from '../../verification/preview-fixture.mjs';

const devices = [['TV', 1920, 1080, 'tv'], ['desktop', 1440, 900], ['tablet', 1024, 768], ['phone', 390, 844]];
const routes = ['home', 'search', 'guide', 'you', 'settings'];
const serve = await previewFixture();
const engine = await browser();
try {
  const checks = await Promise.all(devices.map(async ([device, width, height, mode]) => {
    const page = await engine.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(30000);
    try {
      await serve(page);
      const states = [];
      for (const route of routes) {
        const url = new URL(previewUrl);
        url.searchParams.set('page', route);
        if (mode) url.searchParams.set('device', mode);
        await page.goto(url.href, { waitUntil: 'load' });
        const brand = page.locator('.interaction-mast .interaction-brand');
        await brand.waitFor();
        await page.evaluate(() => document.fonts.ready);
        if (route === 'search' && process.argv.includes('--inject')) {
          await page.addStyleTag({ content: '[data-page=search] .interaction-mast .interaction-brand { font-size: 31px !important; }' });
        }
        const metrics = await brand.evaluate(element => {
          const icon = element.querySelector('img').getBoundingClientRect();
          const label = element.querySelector('span').getBoundingClientRect();
          return {
            font: getComputedStyle(element.querySelector('span')).fontSize,
            icon: [icon.width, icon.height],
            label: [label.width, label.height],
          };
        });
        states.push({ route, ...metrics });
      }
      return { device, width, states };
    } finally {
      await page.close();
    }
  }));
  console.log(JSON.stringify(checks, null, 2));
  for (const { device, states } of checks) {
    const { route: home, ...expected } = states[0];
    for (const { route, ...actual } of states.slice(1)) {
      assert.deepEqual(actual, expected, device + ': ' + route + ' wordmark must match ' + home);
    }
  }
} finally {
  await engine.close();
}
