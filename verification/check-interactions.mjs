import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { browser } from '../search-workflow-experiment/revised/browser.mjs';
import { previewFixture, previewUrl } from './preview-fixture.mjs';

const out='evidence/interactions';
mkdirSync(out,{recursive:true});
const suites=process.argv.slice(2);
assert(suites.length && suites.every(s=>['player','navigation'].includes(s)));
const serve=await previewFixture();
const engine=await browser();
const traces=[], errors=[];
async function visible(control,label) {
  await control.waitFor();
  const row=await control.evaluate(e=>{
    const r=e.getBoundingClientRect(), s=getComputedStyle(e);
    let alpha=1;
    for (let p=e;p;p=p.parentElement) alpha*=+getComputedStyle(p).opacity;
    return {hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),
      width:r.width,height:r.height,alpha,fill:s.webkitTextFillColor,gradient:s.backgroundImage};
  });
  traces.push({label,...row});
  assert(row.hit && row.width>0 && row.height>0 && row.alpha>.45,label+' must be visible and clickable '+JSON.stringify(row));
  return row;
}
async function player(page,finish) {
  const url=new URL('/synthetic.html',previewUrl).href;
  await page.route(url,r=>r.fulfill({contentType:'text/html',body:
    '<style>body{margin:0}iframe{width:100%;height:100%;border:none}</style><script>'+
    'window.state={ready:true,failed:false,paused:true,position:30,duration:120,canSeek:true,speed:1,muted:false,volume:1,full:false,audio:[{Index:4,Language:"eng"},{Index:8,Language:"fre"}],audioIndex:4,subtitles:[],subtitleIndex:-1,autoQuality:true,height:1080};'+
    'window.actions=[]; window.immerseGeetaPilot={player:()=>({id:"demo",kind:"movies",title:"Example",snapshot:()=>({...state}),'+
    'audio(n){actions.push(["audio",n]);state.audioIndex=n},toggle(){actions.push(["toggle"]);state.paused=!state.paused},'+
    'exit(){actions.push(["exit"])},seek(n){actions.push(["seek",n]);state.position=n},speed(n){actions.push(["speed",n]);state.speed=n}})};'+
    '</script><iframe src="'+previewUrl+'?geeta=1&immersePlayer=1"></iframe>'}));
  await page.goto(url);
  const frame=page.frameLocator('iframe');
  const stop=name=>frame.locator('[data-stop="lab-'+name+'"]');
  await stop('play').waitFor();
  await page.waitForTimeout(550);
  await visible(stop('play'),'Play '+finish);
  const play=await stop('play').boundingBox();
  const timeline=await frame.locator('.lab-timeline').boundingBox();
  traces.push({play,timeline});
  assert(Math.abs(play.x-timeline.x)<4 && play.y>timeline.y,'Play must sit below the leading edge of the timeline');
  const track=await visible(stop('seek'),'Timeline '+finish);
  assert.match(track.gradient,/linear-gradient\(90deg, .*25%/,'Timeline should fill from the leading edge');
  await page.screenshot({path:out+'/player-'+finish+'.png'});
  await stop('audio').click();
  const menu=frame.locator('.lab-menu [role=menuitem]');
  await menu.nth(1).waitFor();
  await page.waitForTimeout(400);
  await visible(menu.nth(1),'Second audio track');
  await menu.nth(1).click();
  await menu.first().waitFor({state:'hidden'});
  await stop('settings').click();
  await menu.filter({hasText:'1.5×'}).click();
  await stop('play').focus();
  await page.keyboard.press('Space');
  await stop('play').dispatchEvent('keydown',{key:'MediaRewind',bubbles:true});
  await page.waitForTimeout(400);
  const log=await page.evaluate(()=>actions);
  traces.push({finish,log});
  assert.deepEqual(log,[['audio',8],['speed',1.5],['toggle'],['seek',20]]);
}
async function navigation(page,finish) {
  await page.goto(previewUrl+'?page=search&preview=1&device=tv');
  const field=page.locator('[data-stop=search-field]');
  await field.focus();
  await page.keyboard.press('2');
  await page.keyboard.press('2');
  await page.waitForTimeout(450);
  assert.equal(await field.inputValue(),'b','TV multi-tap');
  const ink=await visible(field,'Search input '+finish);
  assert.doesNotMatch(ink.fill,/transparent|, 0\)$/);
  const clear=page.locator('[data-stop=clear-search]');
  await visible(clear,'Clear search');
  await page.screenshot({path:out+'/search-'+finish+'.png'});
  await clear.click();
  assert.equal(await field.inputValue(),'');
  await field.click();
  await page.waitForSelector('[data-search-keypad]');
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.stop),'search-key-4','TV keypad should start in the centre');
  await page.goto(previewUrl+'?page=home&nav=rail&preview=1');
  const stops=page.locator('.interaction-rail [data-stop]:not(:disabled)');
  await stops.first().waitFor();
  const expected=await stops.evaluateAll(list=>list.map(e=>e.dataset.stop));
  assert(expected.length>=3);
  await stops.first().focus();
  for (const [key,index] of [['ArrowDown',1],['ArrowDown',2],['ArrowUp',1],['ArrowUp',0]]) {
    await page.keyboard.press(key);
    const focus=await page.evaluate(()=>document.activeElement.dataset.stop);
    traces.push({index,focus});
    assert.equal(focus,expected[index],'Remote must move one stop at a time');
  }
}
try {
  for (const suite of suites) for (const finish of ['clear','frosted']) {
    const page=await engine.newPage({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.push(e.message));
    await serve(page);
    await page.addInitScript(value=>localStorage.setItem('immerse-glass-finish',value),finish);
    await ({player,navigation})[suite](page,finish);
    await page.close();
  }
  assert.deepEqual(errors,[]);
  assert(traces.length);
  console.log('Verified',suites.join(', '),traces.length,'observations');
} catch(error) {
  errors.push(error.message);
  throw error;
} finally {
  writeFileSync(out+'/report.json',JSON.stringify({traces,errors},null,2));
  await engine.close();
}
