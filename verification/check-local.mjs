import { previewFixture,previewUrl } from './preview-fixture.mjs'
import { browser } from '../search-workflow-experiment/revised/browser.mjs'
import { build } from '../node_modules/esbuild/lib/main.js'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
const findings=[]
const observe=(label,value,want)=>{
  console.log(JSON.stringify({label,value,want}))
  if(value!==want) findings.push(label)
}
if(process.argv[2]==='catalogue'){
 const file=resolve(import.meta.dirname,'../search-workflow-experiment/interaction-refinement/home-catalogue.ts')
 const {outputFiles}=await build({entryPoints:[file],bundle:true,platform:'node',format:'cjs',write:false})
 const mod={exports:{}}
 Function('module','require',outputFiles[0].text)(mod,createRequire(import.meta.url))
 const {mediaFacts,formatDuration}=mod.exports
 Date.now=()=>1000000
 for(const [seconds,label] of [[60,'1 min'],[241,'4 min'],[270,'5 min'],[3569,'59 min'],[3570,'1 h'],[3661,'1 h 1 min']]){
  const card=mediaFacts({kind:'live',source:{start:1,end:Date.now()+seconds*1000}})
  observe('live-'+seconds,card.detail,label+' left')
 }
 for(const kind of ['movies','series']){
  for(const [seconds,want] of [[1,'Less than a minute left'],[59,'Less than a minute left'],[60,'1 min left'],[90,'2 min left']]){
   const source={runtime:80,position:80-seconds/60,remainingSeconds:seconds}
   observe('resume-'+kind+'-'+seconds,mediaFacts({kind,source},'resume').detail,want)
  }
  for(const position of [80,81]){
   const detail=position===80?'Completed':'Original description'
   const card=mediaFacts({kind,detail,source:{runtime:80,position}},'resume')
   observe('completed-'+kind+'-'+position,card.detail,detail)
  }
 }
 observe('carry',formatDuration(119.8),'2 h')
 observe('on-demand',mediaFacts({kind:'movies',source:{runtime:61.3,position:1.2}}).detail,'1 h left')
}else if(process.argv[2]==='focus'){
 const serve=await previewFixture()
 const engine=await browser()
 try{
  const page=await engine.newPage({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  await serve(page)
  const field=page.locator('[data-stop=search-field]')
  for(const [label,keys] of [['filter-back',['ArrowUp','Escape']],['keypad-back',['Enter','Escape']],['filter-toggle',['ArrowUp','Enter','Enter']],['keypad-up',['Enter','ArrowUp','ArrowUp']]]){
   await page.goto(previewUrl+'?page=search&preview=1&device=tv')
   await field.focus()
   const active=()=>page.evaluate(()=>document.activeElement?.dataset.stop??'none')
   for(const [i,key] of keys.entries()){
    await page.keyboard.press(key)
    await page.waitForTimeout(350)
    if(!i)observe(label+'-start',await active(),key==='Enter'?'search-key-4':'search-compact-live')
   }
   observe(label,await active(),'search-field')
   observe(label+'-closed',await page.locator('[data-search-keypad]').count(),0)
  }
 }finally{await engine.close()}
}else throw Error('Unknown acceptance')
if(findings.length)process.exitCode=1
