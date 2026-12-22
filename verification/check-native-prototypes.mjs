import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const preview = new URL('../search-workflow-experiment/interaction-refinement/index.html', import.meta.url);
const arguments_ = process.argv.slice(2);
const styleIndex = arguments_.indexOf('--stylesheet');
const stylesheet = styleIndex < 0 ? new URL('tv-guide-trial.css', preview) : arguments_[styleIndex+1];
if (!stylesheet) throw new Error('--stylesheet requires a local stylesheet path.');
const caseIndex = arguments_.indexOf('--against');
const outside = caseIndex >= 0 ? arguments_[caseIndex+1] : undefined;
if (caseIndex >= 0 && !outside) throw new Error('--against requires a local preview URL.');
if (outside && new URL(outside).protocol !== 'file:') throw new Error('Use a local file URL.');

function checkStyles() {
  const source = readFileSync(stylesheet,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  const disallowed = source.split(/\r?\n/).filter(line =>
    /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\bfont-family\s*:/i.test(line));
  const sharedKeywords = new Set(['transparent','currentcolor','inherit','initial','unset','none','revert','revert-layer']);
  const namedColours = [...source.matchAll(/(?:^|[;{])\s*(--[\w-]+|background(?:-color)?|color|[\w-]*-color|fill|stroke)\s*:\s*([a-z-]+)\s*(?=[;}])/gi)]
    .filter(([, , value])=>!sharedKeywords.has(value.toLowerCase())).map(match=>match[0].trim());
  assert.deepEqual([...disallowed,...namedColours], [], 'Guide palette and type must inherit Immerse tokens.');
}
checkStyles();
if (arguments_.includes('--source-only')) {
  console.log('Guide stylesheet passes shared palette and type checks.');
  process.exit(0);
}

const devices = [['desktop',1440,900],['phone',390,844]];
const layouts = ['timeline','onair','station','browse','replay','remote'];
const { browser } = await import('../search-workflow-experiment/revised/browser.mjs');
const engine = await browser();
const report = [];
const checks = [];
function address(page, layout) {
  const url = new URL(preview);
  url.searchParams.set('page',page);
  if (layout) {
    url.searchParams.set('guideTrial',layout);
    url.searchParams.set('guideRecipe','patterns');
  }
  return url.href;
}

async function frame(page) {
  const header=page.locator('.interaction-mast .interaction-brand');
  if (!await header.count()) return null;
  await page.evaluate(() => document.fonts.ready);
  return header.evaluate(brand => {
    const label=brand.querySelector('span');
    const img=brand.querySelector('img');
    const shell=brand.closest('.interaction-preview');
    const bounds=img.getBoundingClientRect();
    const type=getComputedStyle(label);
    const canvas=getComputedStyle(document.documentElement);
    return {
      text:label.textContent, logo:img.getAttribute('src'), width:bounds.width, height:bounds.height,
      font:type.fontFamily, size:type.fontSize, brandColour:type.color, pageType:canvas.fontFamily,
      base:canvas.getPropertyValue('--base').trim(), surface:canvas.getPropertyValue('--surface').trim(),
      ink:canvas.getPropertyValue('--text').trim(), action:getComputedStyle(shell).getPropertyValue('--watch-blue').trim(),
      destinations:[...shell.querySelectorAll('#immerse-rail [role=tab]')].map(item=>item.getAttribute('aria-label')),
    };
  });
}

try {
  for (const [device,width,height] of devices) {
    const page=await engine.newPage({viewport:{width,height},offline:true,reducedMotion:'reduce'});
    page.setDefaultTimeout(20000);
    await page.goto(address('home'),{waitUntil:'load'});
    await page.locator('.interaction-mast .interaction-brand').waitFor();
    const expected=await frame(page);
    assert.ok(expected.logo && expected.action && expected.destinations.length===5,'Home supplies the approved frame.');
    for (const layout of outside ? ['external draft'] : layouts) {
      await page.goto(outside ?? address('guide',layout),{waitUntil:'load'});
      await page.getByRole('heading',{name:'TV Guide',exact:true}).waitFor();
      const actual=await frame(page);
      const shell=JSON.stringify(actual)===JSON.stringify(expected);
      const card=await page.locator('main [data-shared=GlassCard]').count() > 0;
      const action=await page.locator('main [data-shared=GlassButton][data-glass-host]').count() > 0;
      const day=await page.locator('main [data-ui-pattern=schedule-day-picker][data-glass-host]').count()===1;
      const result = {device,layout,shell,card,action,day,frame:actual};
      report.push(result);
      for (const [name,passed] of Object.entries({shell,card,action,day})) {
        if (!passed) checks.push(device+' '+layout+' · '+name);
      }
    }
    await page.close();
  }
} finally {
  await engine.close();
}
const target = new URL('../evidence/'+(outside?'native-prototype-rejected.json':'native-prototype-frame.json'), import.meta.url);
mkdirSync(new URL('../evidence/',import.meta.url),{recursive:true});
writeFileSync(target,JSON.stringify({passed:checks.length===0,findings:checks,results:report},null,2)+'\n');
console.log(checks.length ? checks.join('\n') : 'All '+report.length+' guide views use the approved Immerse frame and controls.');
if (checks.length) process.exitCode=1;
