import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { browser } from '../revised/browser.mjs';
import { previewFixture, previewUrl } from '../../verification/preview-fixture.mjs';

const origin = new URL(previewUrl).origin;
const preview = previewUrl + '?page=settings&nav=rail&preview=1&geeta=1';
const now = Math.floor(Date.now() / 1000);
const stage = { total: 123456789, processed: 24680, remaining: 123432109, perHour: 120, etaSeconds: 300000 };
const failures = Array.from({ length: 10 }, (_, index) => ({
  stage: 'movie-stream', id: `movie:${index}`, title: 'Example film · ' + 'عنوانطويل'.repeat(15),
  reason: 'rate-limit', status: 429, failedAt: now - 1000, retryAt: now + 2000, recoveredAt: null,
}));
const vod = { state: 'running', streamChecks: 'running', updatedAt: now, progress: { movies: stage }, failures };
const live = { state: 'partial', updatedAt: now, checked: 30, failed: 1, progress: { catchupReview: stage, guideChecksPerMinute: 95 },
  failures: [{ ...failures[0], stage: 'guide', title: 'Example regional channel', reason: 'unrecorded', status: null, recoveredAt: now - 10 }] };

async function visibleDividers(page) {
  return page.locator('.interaction-settings').evaluate(settings => [
    ...[...settings.querySelectorAll('hr, [role="separator"]:not([aria-orientation="vertical"])')].filter(node => node.getClientRects().length),
    ...[...settings.querySelectorAll('.interaction-setting')].filter(row => {
      const style = getComputedStyle(row);
      return [style.borderBlockStartWidth, style.borderBlockEndWidth].some(width => parseFloat(width) > 0);
    }),
  ].length);
}

const overflow = page => page.locator('.interaction-settings').evaluate(settings =>
  [document.documentElement, ...settings.querySelectorAll('.interaction-setting h2, .interaction-setting p, .settings-job-scroll')]
    .filter(node => node.scrollWidth > node.clientWidth + 1)
    .map(node => ({ element: node.className, width: node.clientWidth, scrollWidth: node.scrollWidth,
      wideChildren: [...node.querySelectorAll('*')].filter(child => child.clientWidth > node.clientWidth || child.scrollWidth > node.clientWidth)
        .slice(0, 8).map(child => [child.localName, child.getAttribute('class'), child.clientWidth, child.scrollWidth]) })));

const anchor = page => page.locator('[data-segments="settings-panes"], .settings-jobs > .interaction-setting').evaluateAll(nodes =>
  nodes.map(node => {
    const rect = node.getBoundingClientRect();
    return [Math.round(rect.x), Math.round(rect.y + window.scrollY)];
  }));

async function capture(page, name) {
  await page.mouse.move(page.viewportSize().width - 45, 20);
  await page.locator('[data-segments="settings-panes"] [data-glass-moving]').waitFor({ state: 'detached' });
  await page.screenshot({ path: resolve(process.env.IMMERSE_SETTINGS_CAPTURE_DIR, name), animations: 'disabled' });
}

const serve = await previewFixture();
const chromium = await browser({ softwareWebGL: false });
try {
  for (const { label, width, height, touch, tv, language } of [
    { label: 'desktop', width: 1440, height: 1000 },
    { label: 'phone', width: 320, height: 790, touch: true },
    { label: 'tablet RTL', width: 768, height: 980, touch: true, language: 'ar' },
    { label: 'TV remote', width: 1920, height: 1080, tv: true },
  ]) {
    const page = await chromium.newPage({ viewport: { width, height }, hasTouch: Boolean(touch),
      reducedMotion: tv ? 'reduce' : 'no-preference' });
    if (language || tv) await page.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return /^webgl/.test(type) ? null : context.call(this, type, ...args);
      };
    });
    const errors = [];
    let vodRequests = 0;
    page.on('pageerror', error => errors.push(error.message));
    if (language) await page.addInitScript(value => localStorage.setItem('immerse-content-language', value), language);
    await serve(page);
    await page.route('http://127.0.0.1:19221/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/backfill')) {
        vodRequests += 1;
        await delay(750);
      }
      return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' },
        json: path.endsWith('/backfill') ? vod : path.endsWith('/live-processing') ? live : [] });
    });
    const destination = new URL(preview + (tv ? '&device=tv' : ''));
    const home = new URL(destination);
    home.searchParams.set('page', 'home');
    await page.goto(home.href);
    const frameWidth = await page.locator('#main').evaluate(main => {
      const frame = document.createElement('div');
      frame.style.width = 'var(--premiere-width)';
      main.append(frame);
      const width = frame.getBoundingClientRect().width;
      frame.remove();
      return width;
    });
    await page.goto(destination.href);
    const tabs = page.locator('[data-segments="settings-panes"] [role="radio"]');
    const pick = async index => touch ? tabs.nth(index).tap() : tabs.nth(index).click();
    assert.equal(await tabs.nth(0).getAttribute('aria-checked'), 'true');
    for (const selector of ['[data-segments=tv-mode]', '[data-segments=preview-audio]',
      '[data-segments=details-autoplay]', '[data-segments=episode-autoplay]', '[data-stop=content-language]']) {
      assert.equal(await page.locator('.settings-pane ' + selector).count(), 1,
        `${label}: Settings preference ${selector} must appear once`);
    }
    assert.equal(await page.locator('.settings-pane > .interaction-setting').count(),
      await page.locator('[data-stop=guide-region]').count() ? 6 : 5);
    const autoplay = page.locator('[data-segments=episode-autoplay] [role=radio]');
    assert.equal(await autoplay.nth(0).getAttribute('aria-checked'), 'true');
    if (label === 'desktop') {
      await autoplay.nth(1).click();
      await page.reload();
      assert.equal(await autoplay.nth(1).getAttribute('aria-checked'), 'true');
    }
    const widths = await page.locator('.settings-pane').evaluate(pane => {
      const settings = pane.closest('.interaction-settings');
      return {
        settings: settings.getBoundingClientRect().width, pane: pane.getBoundingClientRect().width,
        rows: [...pane.querySelectorAll(':scope > .interaction-setting')].map(row => row.getBoundingClientRect().width),
      };
    });
    for (const [index, width] of [widths.settings, widths.pane, ...widths.rows].entries()) {
      const part = ['container', 'pane'][index] ?? `row ${index - 1}`;
      assert.ok(Math.abs(width - frameWidth) <= 1,
        `${label}: Settings ${part} is ${width}px, shared frame is ${frameWidth}px`);
    }
    assert.equal(await visibleDividers(page), 0);
    if (label === 'desktop') {
      const broken = await page.addStyleTag({ content: '.interaction-setting { border-block-end: 1px solid white; }' });
      assert.equal(await visibleDividers(page), await page.locator('.settings-pane > .interaction-setting').count());
      await broken.evaluate(node => node.remove());
      assert.equal(await visibleDividers(page), 0);
    }
    if (tv) {
      await tabs.nth(0).focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await tabs.nth(0).getAttribute('aria-checked'), 'true');
      await page.keyboard.press('Enter');
    } else await pick(1);
    assert.equal(await tabs.nth(1).getAttribute('aria-checked'), 'true');
    const finishes = page.locator('[data-segments=glass-finish] [role=radio]');
    await finishes.nth(1).click();
    assert.equal(await page.locator('html').getAttribute('data-immerse-glass'), 'frosted');
    await tabs.nth(1).evaluate(async node => {
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(node.getAnimations().map(animation => animation.finished));
    });
    const colors = await tabs.evaluateAll(nodes => nodes.map(node => {
      const highlight = node.querySelector('[data-glass-highlight]');
      return [getComputedStyle(node).backgroundColor, highlight && getComputedStyle(highlight).backgroundColor];
    }));
    assert.deepEqual(colors[0], ['rgba(0, 0, 0, 0)', null]);
    assert.deepEqual(colors[1], ['rgba(0, 0, 0, 0)', 'rgb(99, 122, 160)']);
    assert.match(await finishes.nth(1).evaluate(button =>
      getComputedStyle(button.closest('[data-glass-host]') ?? button).backgroundImage), /gradient/);
    if (process.env.IMMERSE_SETTINGS_CAPTURE_DIR && label === 'desktop') {
      await capture(page, 'immerse-settings-visual.png');
    }
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-immerse-glass'), 'frosted');
    await pick(1);
    await finishes.nth(0).click();
    assert.equal(await page.locator('html').getAttribute('data-immerse-glass'), 'clear');
    if (tv) {
      await tabs.nth(1).focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
    } else await pick(2);
    const vodButton = page.locator('[data-stop="settings-status-vod"]');
    const liveButton = page.locator('[data-stop="settings-status-live"]');
    const panel = page.locator('.settings-job-scroll');
    assert.equal(await tabs.nth(2).getAttribute('aria-checked'), 'true');
    assert.equal(vodRequests, 0);
    const before = await anchor(page);
    if (tv) {
      await page.keyboard.press('ArrowDown');
      assert.equal(await vodButton.evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('Enter');
    } else if (touch) await vodButton.tap();
    else await vodButton.click();
    await panel.locator('[aria-busy="true"]').waitFor();
    await panel.locator('.backfill-failures li').last().waitFor({ state: 'attached' });
    assert.equal(await vodButton.getAttribute('aria-expanded'), 'true');
    assert.equal(await panel.locator('.backfill-failures li').count(), 10);
    assert.deepEqual(await anchor(page), before);
    assert.deepEqual(await overflow(page), [], label + ' VOD overflow');
    if (tv) {
      await page.keyboard.press('ArrowDown');
      assert.equal(await panel.evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('ArrowDown');
      assert.ok(await panel.evaluate(node => node.scrollTop > 0));
      await page.keyboard.press('Escape');
      assert.equal(await vodButton.evaluate(node => node === document.activeElement), true);
      assert.equal(await vodButton.getAttribute('aria-expanded'), 'false');
      await page.keyboard.press('Enter');
      assert.equal(await vodButton.getAttribute('aria-expanded'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await vodButton.getAttribute('aria-expanded'), 'false');
    } else {
      await panel.evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.ok(await panel.evaluate(node => node.scrollTop > 0));
    }
    await liveButton.click();
    await panel.getByText('Example regional channel', { exact: true }).waitFor();
    assert.equal(await vodButton.getAttribute('aria-expanded'), 'false');
    assert.equal(await panel.evaluate(node => node.scrollTop), 0);
    assert.deepEqual(await overflow(page), [], label + ' Live TV overflow');
    if (process.env.IMMERSE_SETTINGS_CAPTURE_DIR && label === 'desktop') {
      await capture(page, 'immerse-settings-status.png');
    }
    await pick(3);
    await page.getByRole('heading', { name: 'TMDB', exact: true }).waitFor();
    assert.equal(await panel.count(), 0);
    assert.equal(await visibleDividers(page), 0);
    assert.deepEqual(await overflow(page), [], label + ' About overflow');
    if (label === 'desktop') {
      await page.unroute('http://127.0.0.1:19221/**');
      await page.route('http://127.0.0.1:19221/**', route => route.abort());
      await pick(2);
      await vodButton.click();
      await panel.getByRole('status').getByText('Status unavailable', { exact: true }).waitFor();
    }
    if (process.env.IMMERSE_SETTINGS_CAPTURE_DIR && label === 'phone') {
      await pick(0);
      await capture(page, 'immerse-settings-phone.png');
    }
    if (label === 'desktop' || label === 'phone') {
      await page.route(origin + '/recording-settings-test*', route => {
        const params = new URL(route.request().url()).searchParams;
        const enabled = params.has('enabled');
        const channel = '1'.repeat(32);
        const location = new URL(preview);
        if (params.has('details')) {
          location.searchParams.set('page', 'home');
          location.searchParams.set('title', channel);
        }
        return route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>
          localStorage.setItem('immerse.recording.enabled.recording-test', 'off');
          const channel = { Id: '${channel}', Name: 'Example recording channel' };
          const onNow = { Id: '2'.repeat(32), ChannelId: channel.Id, Name: 'Example live programme',
            StartDate: new Date(Date.now() - 60000).toISOString(), EndDate: new Date(Date.now() + 3600000).toISOString() };
          window.immerseGeetaPilot = { profile: () => 'recording-test', catalogue: async () => ({ live: [channel], liveProgrammes: [onNow] }),
            recordingAllowed: async () => ${enabled}, schedule: async () => [onNow], record: async () => ({ state: 'idle', programme: onNow.Id }) };
          </script><iframe title="Recording settings" style="position:fixed;inset:0;width:100%;height:100%;border:0" src="${location}"></iframe>` });
      });
      await page.goto(origin + '/recording-settings-test');
      const settings = page.frameLocator('iframe[title="Recording settings"]');
      const disabled = settings.getByRole('button', { name: 'Disabled', exact: true });
      const appearance = node => {
        const style = getComputedStyle(node);
        return [style.backgroundColor, style.borderColor, style.borderRadius, node.offsetHeight];
      };
      await disabled.waitFor();
      const languageButton = settings.locator('[data-stop=content-language]');
      assert.deepEqual(await disabled.evaluate(appearance), await languageButton.evaluate(appearance));
      await disabled.press('Enter');
      const popover = settings.getByRole('dialog', { name: 'Recording' });
      await popover.getByText('Your Jellyfin account cannot manage Live TV recordings.', { exact: true }).waitFor();
      await popover.evaluate(async panel => {
        const button = panel.ownerDocument.querySelector('[data-stop=recording-disabled]');
        const deadline = performance.now() + 2000;
        while (performance.now() < deadline) {
          const surface = panel.getBoundingClientRect();
          const trigger = button.getBoundingClientRect();
          if (surface.top <= trigger.top + 2 && surface.bottom >= trigger.bottom - 2 &&
              surface.left <= trigger.left + 2 && surface.right >= trigger.right - 2) return;
          await new Promise(requestAnimationFrame);
        }
        throw new Error('The recording explanation does not cover the trigger: ' + JSON.stringify({
          panel: panel.getBoundingClientRect().toJSON(), button: button.getBoundingClientRect().toJSON(),
          side: panel.getAttribute('data-side'), height: getComputedStyle(panel).getPropertyValue('--anchor-height'),
          css: [panel.getAttribute('style'), getComputedStyle(panel).top, getComputedStyle(panel).transform,
            getComputedStyle(panel).translate, getComputedStyle(panel).getPropertyValue('position-area')],
        }));
      });
      await page.keyboard.press('Escape');
      await popover.waitFor({ state: 'hidden' });
      assert.equal(await disabled.evaluate(node => node.ownerDocument.activeElement === node), true);
      await page.goto(origin + '/recording-settings-test?enabled');
      await settings.getByRole('status').getByText('Enabled', { exact: true }).waitFor();
      assert.equal(await settings.getByRole('button', { name: 'Enabled', exact: true }).count(), 0);
      assert.equal(await settings.locator('[data-segments=recording-enabled]').count(), 0);
      if (label === 'desktop') {
        await page.goto(origin + '/recording-settings-test?enabled&details');
        const actions = settings.locator('.detail-actions');
        const record = actions.getByRole('button', { name: 'Record', exact: true });
        const more = actions.getByRole('button', { name: 'More', exact: true });
        await record.waitFor();
        assert.deepEqual((await record.evaluate(appearance)).slice(0, 3), (await more.evaluate(appearance)).slice(0, 3));
      }
    }
    assert.deepEqual(errors, []);
    console.log(`Settings passed on ${label} (${width} × ${height})`);
    await page.close();
  }
} finally {
  await chromium.close();
}
