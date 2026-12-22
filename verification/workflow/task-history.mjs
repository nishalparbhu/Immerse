import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { escapeHtml as e } from './library-html.mjs'

const seconds=n=>Number.isFinite(n)?(n/1000).toFixed(1)+' s':'unknown'
const value=n=>n==null?'unknown':e(n)
const tag=status=>'<b class="'+(status==='Passed'?'Passed':status==='Blocked'||status==='Failed'?'Failed':'Unverified')+'">'+value(status)+'</b>'
const labels={live:'Development task',control:'Synthetic control',comparison:'Controlled comparison'}
export function history(root){
 const dir=join(root,'evidence/pilot')
 if(!existsSync(dir))return []
 return readdirSync(dir).filter(name=>/^[a-f0-9]{8}-[a-f0-9]{3}\.json$/.test(name)).map(name=>{
  const row=JSON.parse(readFileSync(join(dir,name)))
  if(row.id+'.json'!==name||!Object.hasOwn(labels,row.kind))throw Error('Unrecognized task')
  return row
 }).sort((a,b)=>b.time-a.time)
}
function observationLabel(label){
 const match=/^(live|resume-movies|resume-series)-(\d+)$/.exec(label)
 if(!match)return label==='carry'?'Rounding to the next hour':label
 const names={live:'Live TV','resume-movies':'Film','resume-series':'Episode'}
 const n=Number(match[2])
 return names[match[1]]+' · '+Math.floor(n/60)+' min '+n%60+' sec'
}
function finding(a,resolved){
 const missed=(a.observations??[]).filter(o=>!o.passed)
 const reason=missed.length?'<ul>'+missed.map(o=>'<li>'+e(observationLabel(o.label))+' showed “'+e(o.value)+'” instead of “'+e(o.want)+'”</li>').join('')+'</ul>':e(a.failure)
 const next=resolved?'Resolved on retry.':a.unclassified?.length?'Classify these files and rerun verification.':a.protected?.length?'Get separate review of protected changes.':a.reviews?.length?'Review the integration or shared contract.':a.blocked?'Correct the failure and verify the new snapshot.':''
 return (reason?(missed.length?reason:'<p><strong>'+reason+'</strong></p>'):'')+(next?'<p>'+next+'</p>':'')+
   (a.files?.length?'<details><summary>Changed files ('+a.files.length+')</summary><ul>'+a.files.map(f=>'<li><code>'+e(f)+'</code></li>').join('')+'</ul></details>':'')
}
function outcome(row){
 const last=row.attempts.at(-1)
 if(row.state==='No changes')return 'No source changes. Verification was unnecessary.'
 if(row.state==='Blocked'&&!last)return row.note||'Stopped before verification. This older record did not save a reason.'
 if(row.state==='Blocked')return last.failure||'Verification could not establish a pass.'
 if(row.state==='Passed'&&row.attempts.some(a=>a.blocked)){
  if(row.kind==='control')return 'Synthetic control passed after correction.'
   return row.continued&&row.attempts[0].sha256!==last.sha256?(row.initial===last.sha256?'Automatic repair passed. The original snapshot was restored.':'Automatic repair passed on changed code.'):'Passed on retry.'
 }
 if(row.state==='Passed')return 'All required checks passed for this snapshot.'
 return row.warning||'Waiting for the next event.'
}
function details(a,i,attempts){
 const checks=a.checks.map(c=>'<tr><td>'+e(c.id)+'</td><td>'+tag(c.status)+'</td><td>'+e(c.reason)+'</td><td>'+seconds(c.seconds*1000)+'</td></tr>').join('')
 const skips=a.skipped.map(c=>'<li>'+e(c.id)+' · '+e(c.reason)+'</li>').join('')
 return '<section class="section"><h3>'+(i?'Retry '+i:'First draft')+' · '+e(a.phase)+' · '+tag(a.status)+' · '+seconds(a.ms)+'</h3>'+
 '<p>'+(a.blocked?'Handoff blocked · ':a.repair?'Repair attempt · ':'')+value(a.direct)+(a.direct===1?' file':' files')+' changed since start · '+value(a.indirect)+' consumers</p>'+
 finding(a,a.blocked&&attempts.at(-1).status==='Passed')+
 (a.observations?.length?'<details><summary>Behavior observations</summary><ul>'+a.observations.map(o=>'<li>'+e(o.label)+' · '+e(o.value)+' · expected '+e(o.want)+' · '+tag(o.passed?'Passed':'Failed')+'</li>').join('')+'</ul></details>':'')+
 (a.revision?'<p>Commit <code>'+e(a.revision)+'</code></p>':'')+'<code>'+value(a.sha256)+'</code><div style="overflow:auto"><table style="width:100%;text-align:left;line-height:1.8"><thead><tr><th>Check</th><th>Result</th><th>Reason</th><th>Time</th></tr></thead><tbody>'+checks+'</tbody></table></div>'+
 '<details><summary>'+a.skipped.length+' skipped</summary><ul>'+skips+'</ul></details></section>'
}
function task(row,rows){
 const {attempts,usage,edits}=row
 const total=attempts.every(a=>Number.isFinite(a.ms))?attempts.reduce((sum,a)=>sum+a.ms,0):null
 const retry=attempts.length>1
 const same=retry&&attempts[0].sha256&&attempts[0].sha256===attempts.at(-1).sha256
 const tokens=usage.map(u=>[u.input,u.output,u.cached].map(value).join(' / ')).join(' + ')||'unknown'
 const previous=rows.find(r=>r.time<row.time&&r.state==='Blocked'&&r.attempts.at(-1)?.sha256===row.initial&&r.kind===row.kind)
 const link=previous?'<p>Continues from the blocked snapshot in <a href="#task-'+e(previous.id)+'">'+e(previous.id)+'</a>.</p>':''
 const topic=attempts.find(a=>a.topic&&a.topic!=='General')?.topic??row.topic??(row.state==='Running'?'Work in progress':undefined)??(row.state==='Blocked'&&!attempts.length?'Entry blocked':undefined)??attempts.at(-1)?.suites?.join(' + ')??'Unclassified'
 return '<details id="task-'+e(row.id)+'" class="card" data-kind="'+e(row.kind)+'"><summary>'+e(topic||'General')+' · '+e(row.id)+' &nbsp; '+(attempts.length&&attempts[0].status!==row.state?tag(attempts[0].status)+' → ':'')+tag(row.state)+'</summary>'+
 '<p class="quiet">'+e(labels[row.kind])+' · '+e(row.channel)+' · '+e(new Date(row.time).toLocaleString())+'</p>'+
 '<p><strong>'+e(outcome(row))+'</strong></p>'+
 (row.source?'<p>Start · '+e(row.source)+' · '+(row.events??[]).map(x=>e(x.name)+(x.count>1?' × '+e(x.count):'')).join(' → ')+'</p>':'')+
 (row.continued?'<p>Codex continued after the gate blocked the draft.</p>':'')+
 link+'<p>'+e(row.attempts.length?row.note:'')+'</p><div class="grid"><p>Setup <b>'+seconds(row.setupMs)+'</b><br>Verification <b>'+seconds(attempts.length?total:null)+'</b><br>Elapsed <b>'+seconds(row.totalMs)+'</b></p>'+
 '<p>Tokens · input / output / cached<br><b>'+tokens+'</b><br>Acceptance · '+(row.accepted===true?'Explicitly accepted':'Unknown')+'</p>'+
 '<p>Retries · '+(attempts.length?attempts.length-1:'unknown')+'<br>Flake · '+(same&&attempts[0].status!==attempts.at(-1).status?'Possible, same inputs':'Unknown')+'<br>User corrections · '+(row.corrections.map(c=>e(c.issue)).join(', ')||'None recorded')+'</p></div>'+
 '<p>Fast edit checks · '+(edits.map(c=>tag(c.status)+' '+seconds(c.ms)).join(' · ')||'None observed')+'</p>'+
 '<details><summary>Revision and workflow</summary><p>Git <code>'+value(row.revision)+'</code></p><p>Initial inputs <code>'+value(row.initial)+'</code></p><p>Workflow <code>'+value(row.workflow)+'</code></p></details>'+
 attempts.map(details).join('')+'</details>'
}
export function taskHistory(root){
 const all=history(root)
 const active=new Set()
 const dir=join(root,'evidence/pilot')
 if(existsSync(dir))for(const name of readdirSync(dir).filter(f=>/^[a-f0-9]{64}\.session$/.test(f))){
  active.add(JSON.parse(readFileSync(join(dir,name))))
 }
 const pending=all.filter(r=>r.state==='Running'&&r.channel==='Codex hook'&&
  (!active.has(r.id)||r.events?.every(x=>x.name==='UserPromptSubmit')))
 const rows=all.filter(r=>!pending.includes(r))
 const live=rows.filter(r=>r.kind==='live')
 const issues=new Map()
 for(const row of live)for(const c of row.corrections){
  if(!issues.has(c.issue))issues.set(c.issue,new Set())
  issues.get(c.issue).add(row.id)
 }
 const proposals=[...issues].filter(([,ids])=>ids.size>1).map(([issue,ids])=>'<p>'+e(issue)+' · '+e([...ids].join(', '))+' · Review prior, unseen and safe evidence before promotion.</p>').join('')
 const metrics=[['Live records',live.length],['Passed handoffs',live.filter(r=>r.state==='Passed'&&r.attempts.at(-1)?.phase==='handoff').length],
 ['Entry blocks',live.filter(r=>r.state==='Blocked'&&!r.attempts.length).length],
 ['Blocked attempts',live.flatMap(r=>r.attempts).filter(a=>a.blocked).length],
 ['Automatic repairs',live.filter(r=>r.continued&&r.state==='Passed'&&r.attempts.some(a=>a.blocked)&&r.attempts[0].sha256!==r.attempts.at(-1).sha256).length],
 ['No changes',live.filter(r=>r.state==='No changes').length],['Explicit acceptances',live.filter(r=>r.accepted===true).length]]
 const body='<div class="grid">'+metrics.map(([k,v])=>'<div class="card"><span class="quiet">'+k+'</span><h2>'+v+'</h2></div>').join('')+'</div>'+
 '<p>Select a record for evidence. Entry blocks happen before checks start. Blocked attempts include drafts that later passed.</p>'+
 '<div class="controls" id="group">'+Object.entries({all:'All',...labels}).map(([k,v])=>'<button data-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+v+'</button>').join('')+'<button id="reload">Refresh</button></div>'+
 (rows.map(r=>task(r,rows)).join('')||'<p>No local tasks recorded.</p>')+
 (pending.length?'<details class="section"><summary>Other hook events ('+pending.length+')</summary><p>These events have no separate handoff. They are excluded from the totals.</p><ul>'+pending.map(r=>'<li>'+e(r.id)+' · '+(active.has(r.id)?'Prompt only':'Earlier activity in the same session')+' · '+e(new Date(r.time).toLocaleString())+'</li>').join('')+'</ul></details>':'')+
 '<section class="section"><h2>Review</h2>'+proposals+'<p>Local verification does not merge changes. Check the exact GitHub revision and review artifact before approval.</p></section>'
 return [body,"document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelectorAll('[data-kind]').forEach(r=>r.hidden=b.dataset.filter!=='all'&&r.dataset.kind!==b.dataset.filter)});document.querySelectorAll('a[href^=\"#task-\"]').forEach(a=>a.onclick=()=>{document.getElementById(a.hash.slice(1)).open=true});document.querySelector('#reload').onclick=()=>location.reload();function revealTask(){const el=document.getElementById(location.hash.slice(1));if(el?.matches('details[data-kind]')){el.open=true;el.scrollIntoView()}}window.addEventListener('hashchange',revealTask);revealTask()"]
}
