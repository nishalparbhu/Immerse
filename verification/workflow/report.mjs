import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {page,escapeHtml as e} from './library-html.mjs'
import {snapshot,plan,assertReceipt} from '../impact.mjs'
mkdirSync('evidence',{recursive:true})
const read=f=>existsSync(f)?JSON.parse(readFileSync(f)):null
const now=snapshot()
const scope=plan(now)
const report=read('evidence/handoff-checks.json')
let passed=false
try{assertReceipt(read('evidence/exact.json'),now,scope,'ci');passed=process.env.IMMERSE_CHECKS_COMPLETE==='yes'&&report?.passed===true&&report.sha256===now.sha256&&report.phase==='ci'}catch{passed=false}
const reviews=scope.reviews
const state=passed?(reviews.length?'Checks passed · human review required':'Checks passed'):'Failed or incomplete'
const results=report?.sha256===now.sha256&&report.phase==='ci'?report.results:[]
const list=xs=>xs.map(x=>'<li>'+e(x)+'</li>').join('')
const checks=results.map(c=>'<details class="card"><summary>'+e(c.status)+' · '+e(c.id)+' · '+e(c.seconds)+' s</summary><pre style="white-space:pre-wrap">'+e(c.detail)+'</pre></details>').join('')
const body='<p>Immerse · Workflow Lab</p><h1>'+state+'</h1><p>Revision <code>'+e(now.revision)+'</code></p><p>Base <code>'+e(process.env.IMMERSE_BASE_SHA)+'</code></p><ul>'+list(reviews)+'</ul><h2>Checks</h2>'+checks+
 '<details class="card"><summary>Files requiring separate review</summary><ul>'+list(scope.reviewOnly??[])+'</ul></details>'+
 '<details class="card"><summary>'+scope.changed.length+' changed files</summary><ul>'+list(scope.changed)+'</ul></details>'+
 '<details class="card"><summary>'+scope.indirect.length+' dependent files</summary><ul>'+list(scope.indirect)+'</ul></details>'+
 '<details class="card"><summary>Skipped checks</summary><ul>'+list((report?.skipped??[]).map(x=>x.id+' · '+x.reason))+'</ul></details>'
writeFileSync('evidence/review.html',page('PR review',body))
writeFileSync('evidence/summary.md',['## '+state,'','Revision `'+now.revision+'`','Base `'+process.env.IMMERSE_BASE_SHA+'`',scope.changed.length+' changed files · '+scope.indirect.length+' dependent files','',...reviews.map(x=>'- '+x),...results.map(c=>'- '+c.status+' · '+c.id+' · '+c.seconds+' s'),'','Download the verification artifact and open review.html. Device and live-service behavior requires separate review.'].join('\n'))
if(!passed)process.exitCode=1
