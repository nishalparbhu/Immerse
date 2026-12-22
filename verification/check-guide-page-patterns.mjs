import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
import { browser } from '../search-workflow-experiment/revised/browser.mjs';

const folder = new URL('../search-workflow-experiment/interaction-refinement/', import.meta.url);
const files = [['programme-details.tsx', 'Programme Details'], ['tv-guide-recipe-tools.tsx', 'TV Guide']];
const views = ['timeline', 'onair', 'station', 'browse', 'replay', 'remote'];
const findings = [];
const results = [];
const fail = (surface, rule, detail) => findings.push({surface, rule, detail});
const picker = '[data-ui-pattern="schedule-day-picker"]';

for (const [file, surface] of files) {
  try {
    const text = readFileSync(new URL(file, folder), 'utf8');
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const names = new Set();
    for (const node of source.statements) {
      if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== './schedule-day-picker') continue;
      const bindings = node.importClause?.namedBindings;
      if (node.importClause?.isTypeOnly || !bindings || !ts.isNamedImports(bindings)) continue;
      for (const item of bindings.elements) {
        if (!item.isTypeOnly && (item.propertyName ?? item.name).text === 'ScheduleDayPicker') names.add(item.name.text);
      }
    }
    let uses = 0;
    function visit(node) {
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && names.has(node.tagName.getText(source))) uses++;
      ts.forEachChild(node, visit);
    }
    visit(source);
    if (uses !== 1) fail(surface, 'shared-picker-source', 'Render the ScheduleDayPicker exported by schedule-day-picker.tsx once.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fail(surface, 'shared-picker-source', 'The expected shared picker consumer is missing: ' + file);
  }
}

function url(params) {
  const target = new URL('index.html', folder);
  for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
  return target.href;
}

async function open(page, params) {
  await page.goto(url(params), {waitUntil: 'load'});
  await page.locator('.interaction-brand').waitFor();
}

async function selectDay(page, scope, stop, keyboard) {
  const button = scope.locator(picker + '[data-stop="' + stop + '"]');
  if (await button.count() !== 1) {
    fail(stop, 'shared-picker-rendered', 'Expected one shared schedule-day menu trigger.');
    return false;
  }
  if (keyboard) {
    await button.focus();
    await page.keyboard.press('Enter');
  } else await button.click();
  const menu = page.getByRole('menu', {name: 'Schedule days'});
  await menu.waitFor();
  const current = menu.locator('[aria-current=true]');
  const initial = (await current.textContent())?.trim();
  const alternate = menu.getByRole('menuitem').filter({hasText: initial === 'Today' ? 'Yesterday' : 'Today'}).first();
  if (keyboard) {
    await alternate.focus();
    await page.keyboard.press('Enter');
  } else await alternate.click();
  await menu.waitFor({state:'hidden'});
  const changed = (await button.textContent())?.trim() !== initial;
  if (!changed) fail(stop, 'shared-picker-effect', 'Choosing another day did not update the shared control.');
  return changed;
}

let engine;
try {
  engine = await browser();
  const desktop = await engine.newPage({viewport:{width:1440,height:900},offline:true,reducedMotion:'reduce'});
  desktop.setDefaultTimeout(18000);
  for (const view of views) {
    console.log('Checking page pattern on ' + view);
    try {
      await open(desktop, {page:'guide', guideTrial:view, guideRecipe:'patterns'});
      const scope = desktop.locator('[data-guide-variant="' + view + '"]');
      await scope.waitFor();
      const before = findings.length;
      if (await scope.getByText('Guide time', {exact:true}).count() || await scope.locator('.guide-trial-heading time').count()) {
        fail(view, 'single-page-clock', 'The shared app frame owns the page clock. Put time context on the schedule itself.');
      }
      const status = scope.locator('[role=status]');
      if ((await status.textContent())?.trim()) {
        fail(view, 'quiet-idle-status', 'The guide announces instructions at rest. Reserve the status for feedback from an action.');
      }
      if (await scope.locator('button:not([data-ui-pattern])').filter({hasText:/^(yesterday|today|tomorrow)$/i}).count()) {
        fail(view, 'no-parallel-day-picker', 'The day choices are a second control alongside the shared schedule pattern.');
      }
      if (await scope.locator(picker + '[data-stop="guide-schedule-day"]').count() !== 1) {
        fail(view, 'shared-picker-rendered', 'Expected one shared schedule-day menu trigger.');
      }
      if (view === 'timeline') {
        await selectDay(desktop, scope, 'guide-schedule-day', false);
        const input = scope.getByRole('textbox', {name:'Channel number'});
        await input.fill('999');
        await input.press('Enter');
        await status.filter({hasText:'No channel matches 999.'}).waitFor();
      }
      results.push({surface:view, device:'desktop',passed:findings.length===before});
    } catch (error) { fail(view,'browser-scenario',error.message.split('\n')[0]); }
  }
  try {
    await open(desktop, {title:'coast', guideLayout:'timeline'});
    const scope = desktop.locator('.programme-page');
    await scope.waitFor();
    results.push({surface:'Programme Details',device:'desktop',passed:await selectDay(desktop,scope,'detail-schedule',true)});
  } catch (error) { fail('Programme Details','browser-scenario',error.message.split('\n')[0]); }
  await desktop.close();
  const tv = await engine.newPage({viewport:{width:1920,height:1080},offline:true,reducedMotion:'reduce'});
  tv.setDefaultTimeout(18000);
  try {
    await open(tv, {page:'guide',guideTrial:'timeline',guideRecipe:'patterns',device:'tv'});
    const scope = tv.locator('[data-guide-variant="timeline"]');
    results.push({surface:'timeline',device:'TV keyboard simulation',passed:await selectDay(tv,scope,'guide-schedule-day',true)});
  } catch (error) { fail('Timeline TV','browser-scenario',error.message.split('\n')[0]); }
  await tv.close();
} catch (error) {
  fail('Browser', 'browser-infrastructure', error.message.split('\n')[0]);
} finally {
  await engine?.close();
}
const report = {passed:!findings.length && results.length === views.length + 2 && results.every(result => result.passed), results, findings};
mkdirSync(new URL('../evidence/', import.meta.url), {recursive:true});
writeFileSync(new URL('../evidence/guide-page-patterns.json', import.meta.url), JSON.stringify(report,null,2) + '\n');
for (const finding of findings) console.error(finding.surface + ' · ' + finding.rule + ' · ' + finding.detail);
console.log(report.passed ? 'The shared schedule picker, idle copy, app clock and feedback passed in the browser.' : 'The page-pattern contract failed.');
if (!report.passed) process.exitCode = 1;
