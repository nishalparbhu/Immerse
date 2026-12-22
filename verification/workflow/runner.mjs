import { spawnSync, execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { snapshot, select, assertScope, assertReceipt, context } from '../impact.mjs'
import { readRulePlan } from '../rule-plan.mjs'

const root=resolve(import.meta.dirname,'../..')
const git=(...args)=>execFileSync('git',args,{cwd:root,windowsHide:true,maxBuffer:32*1024*1024})
const head=()=>git('rev-parse','HEAD').toString().trim()
const dir=join(root,'evidence','pilot')
const hash=b=>createHash('sha256').update(b).digest('hex')
const read=f=>JSON.parse(readFileSync(f))
const save=(f,data)=>{
  const tmp=f+'.'+randomUUID()
  writeFileSync(tmp,JSON.stringify(data,null,2),{flag:'wx'})
  renameSync(tmp,f)
}
const file=id=>join(dir,id+'.json')
const version=()=>hash(['workflow/runner.mjs','impact.mjs','rule-plan.mjs','handoff.mjs','codex-verify.mjs'].map(f=>hash(readFileSync(join(root,'verification',f)))).join(''))
const changed=(a,b)=>[...new Set([...Object.keys(a.files),...Object.keys(b.files)])].filter(f=>a.files[f]!==b.files[f]).sort()
function headSnapshot(){
  const now=snapshot()
  const files={...now.files}
  const tracked=new Set(git('ls-tree','-rz','--name-only',now.revision).toString().split('\0').filter(Boolean))
  for(const f of Object.keys(files))if(!tracked.has(f))delete files[f]
  for(const f of git('diff','-z','--no-renames','--name-only',now.revision,'--').toString().split('\0').filter(Boolean)){
    if(tracked.has(f))files[f]=hash(git('show',now.revision+':'+f))
  }
  const sorted=Object.fromEntries(Object.keys(files).sort().map(key=>[key,files[key]]))
  return {revision:now.revision,files:sorted,sha256:hash(JSON.stringify([now.revision,sorted]))}
}
const policy=()=>({start:{sha256:head()},runner:version()})
function validate(now,row){
  if(hash(row.revision+version())!==row.workflow)throw Error('Workflow changed. Request separate review.')
  if(now.revision!==row.revision)git('merge-base','--is-ancestor',row.revision,now.revision)
  const files=git('diff','-z','--no-renames','--name-only',row.revision,'--').toString().split('\0').filter(Boolean)
  const untracked=git('ls-files','-z','--others','--exclude-standard').toString().split('\0').filter(Boolean)
  const selection=select([...files,...untracked],now.files)
  assertScope(selection)
  if(selection.reviews.length)throw Error('Human review required for '+selection.reviews.join(', '))
}
export function begin(channel,kind='live',source='Worker'){
  const time=Date.now()
  const base=policy()
  mkdirSync(dir,{recursive:true})
  const id=randomUUID().slice(0,12)
  const start=source.startsWith('Checkpoint')?latestBase():snapshot()
  const row={id,kind,channel,source,time,workflow:hash(base.start.sha256+base.runner),revision:start.revision,
    initial:start.sha256,setupMs:Date.now()-time,attempts:[],edits:[],usage:[],accepted:null,corrections:[],state:'Running'}
  save(file(id),row)
  try{
    if(source==='Worker')validate(start,row)
    save(join(dir,id+'.base'),start)
    return row
  }catch(e){
    row.state='Blocked'
    row.note=e.message
    row.totalMs=Date.now()-time
    save(file(id),row)
    throw e
  }
}
function execute(args,env={},timeout=440000){
  return spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout,maxBuffer:4194304,
    env:{...process.env,CI:'',IMMERSE_BASE_SHA:'',IMMERSE_SELECTION:'',IMMERSE_PLAYWRIGHT:join(root,'node_modules/playwright'),...env}})
}
export function edit(row){
  const now=snapshot()
  const last=row.edits.at(-1)
  if(now.sha256===(last?.sha256??row.initial)&&last?.status!=='Failed')return
  const time=Date.now()
  validate(now,row)
  const r=execute(['verification/verify.mjs'],{},55000)
  const passed=r.status===0&&now.sha256===snapshot().sha256
  row.edits.push({sha256:now.sha256,status:passed?'Passed':'Failed',ms:Date.now()-time})
  save(file(row.id),row)
  if(!passed)return (r.stderr||r.stdout||'Fast checks unavailable').slice(-1600)
}
export function submit(row,phase='handoff'){
  if(row.attempts.length>=2)throw Error('Repair limit reached')
  const time=Date.now()
  const attempt={phase,status:'Unverified',checks:[],skipped:[],repair:row.attempts.length>0}
  row.attempts.push(attempt)
  let message=''
  try{
    if(!['handoff','ci'].includes(phase))throw Error('Unknown phase')
    const path=join(dir,row.id+'.base')
    const base=read(path)
    if(base.sha256!==row.initial||base.sha256!==hash(JSON.stringify([base.revision,base.files])))throw Error('Stale baseline')
    const start=snapshot()
    attempt.sha256=start.sha256
    attempt.revision=start.revision
    const selection=select(changed(base,start),start.files)
    attempt.files=selection.changed
    attempt.reviews=selection.reviews
    attempt.unclassified=selection.unknown
    attempt.protected=selection.protectedFiles
    validate(start,row)
    assertScope(selection)
    if(selection.reviews.length)throw Error('Human review required for '+selection.reviews.join(', '))
    attempt.suites=selection.suites
    attempt.topic=selection.changed.some(f=>f.endsWith('/instant-search.tsx'))?'TV Search':selection.changed.some(f=>f.endsWith('/home-catalogue.ts'))?'Catalogue time labels':'General'
    row.topic=row.topic??attempt.topic
    attempt.direct=selection.changed.length
    attempt.indirect=selection.indirect.length
    const {checks,skipped}=readRulePlan(phase)
    attempt.skipped=skipped
    for(const suite of ['navigation','player','catalogue']){
      if(!selection.suites.includes(suite))attempt.skipped.push({id:suite,reason:'No changed input or consumer selected this suite'})
    }
    const env={IMMERSE_BASELINE:path,IMMERSE_BASE_DIGEST:row.initial}
    if(phase==='ci'){
      env.CI='true'
      if(process.platform==='win32')env.IMMERSE_CHROMIUM=join(process.env['ProgramFiles(x86)'],'Google/Chrome/Application/chrome.exe')
    }
    const fastStart=Date.now()
    const fast=execute(['verification/verify.mjs'],env,60000)
    attempt.checks.push({id:'verify',seconds:(Date.now()-fastStart)/1000,status:fast.status===0?'Passed':'Failed',reason:'Fast checks before '+phase})
    if(fast.status!==0)attempt.status=fast.status===1?'Failed':'Unverified'
    if(fast.status!==0)throw Error(fast.stderr||fast.stdout||'Fast checks unavailable')
    const r=execute(['verification/review.mjs','--portable',...(phase==='ci'?['--ci']:[])],env)
    const report=read(join(root,'evidence/handoff-checks.json'))
    if(report.sha256!==start.sha256||report.phase!==phase)throw Error('Missing or stale report')
    for(const {id} of checks){
      const c=report.results.find(item=>item.id===id)
      attempt.checks.push({id,status:c?.status??'Unverified',seconds:c?.seconds,
        reason:id==='ui.changed-interactions'?selection.suites.join(', ')||'No affected suites':phase+' schedule'})
      if(c?.status!=='Passed')message+=id+' '+(c?.detail??'Missing result')+'\n'
    }
    attempt.observations=report.results.flatMap(c=>c.detail.split('\n').flatMap(line=>{
      try{
        const {label,value,want}=JSON.parse(line)
        if(!/^(filter-|keypad-|live-|completed-|resume-|carry$|on-demand$)[a-z0-9-]*$/.test(label))return []
        const safe=v=>/^(search-[a-z0-9-]+|nav-home|none|Completed|Original description|Less than a minute left|[0-9 hminleft]+)$/.test(String(v))?v:'other'
        return [{label,value:safe(value),want:safe(want),passed:value===want}]
      }catch{return []}
    }))
    const end=snapshot()
    validate(end,row)
    if(end.sha256!==start.sha256)throw Error('Source changed during review')
    if(r.status!==0||report.passed!==true){
      if(attempt.checks.some(c=>c.status==='Failed'))attempt.status='Failed'
      throw Error(message||r.stderr||'Review unavailable')
    }
    assertReceipt(read(join(root,'evidence/exact.json')),end,selection,phase)
    if(execute(['verification/impact.mjs','check',phase],env).status!==0)throw Error('Receipt recheck failed')
    attempt.status='Passed'
    if(row.kind==='live')attempt.verified=true
  }catch(error){
    message=error.message.slice(-2600)||'Unknown verification failure'
    attempt.failure=attempt.checks.filter(c=>c.status!=='Passed').map(c=>c.id).join(', ')||(/^(Separate review|Human review|Revision changed|Stale baseline|Missing or stale|Source changed)/.test(message)?message.slice(0,800):'Scope, setup or receipt was not verified')
  }
  attempt.blocked=attempt.status!=='Passed'
  attempt.ms=Date.now()-time
  row.state=attempt.blocked?'Blocked':'Passed'
  row.totalMs=Date.now()-row.time
  save(file(row.id),row)
  if(attempt.verified){
    const final=snapshot()
    if(final.sha256===attempt.sha256)save(join(dir,'last-verified.base'),{workflow:hash(final.revision+version()),id:row.id,snapshot:final})
  }
  return message
}
function latestBase(){
  const base=policy()
  const checkpoint=join(dir,'last-verified.base')
  if(!existsSync(checkpoint))return headSnapshot()
  const previous=read(checkpoint)
  if(previous.workflow!==hash(base.start.sha256+base.runner))return headSnapshot()
  const receipt=read(file(previous.id))
  const last=receipt.attempts.at(-1)
  if(receipt.workflow!==previous.workflow||receipt.state!=='Passed'||last?.status!=='Passed'||last.sha256!==previous.snapshot.sha256||
     hash(JSON.stringify([previous.snapshot.revision,previous.snapshot.files]))!==last.sha256)throw Error('Invalid previous handoff')
  return previous.snapshot
}

function recordEvent(row,event){
  row.events??=[]
  const name=event.hook_event_name
  const last=row.events.at(-1)
  if(last?.name===name)last.count++
  else row.events.push({name,count:1,at:Date.now()})
  if(event.turn_id&&(!row.turn||event.hook_event_name==='UserPromptSubmit'||event.hook_event_name==='Stop'))row.turn=hash(event.turn_id)
  save(file(row.id),row)
}

function readOnly(row){
  row.state='No changes'
  row.topic='Read-only request'
  row.note='No tracked or new source files changed. No handoff checks required.'
  row.totalMs=Date.now()-row.time
  save(file(row.id),row)
  return {systemMessage:'Workflow Lab - no changes - '+row.id}
}

export function needsCheckpoint(current,turn){
  if(!current)return true
  if(current.state==='Running'||current.repairPending||current.continued&&current.state==='Blocked'&&current.attempts?.length===1)return false
  return !turn||turn!==current.turn
}

export function hook(event){
  if(event.permission_mode==='plan')return {}
  if(!event.session_id)throw Error('Missing session identity')
  if(resolve(event.cwd)!==root)throw Error('Use the Immerse checkout root')
  const key=join(dir,hash(event.session_id)+'.session')
  let current=existsSync(key)?read(file(read(key))):null
  const hookEventName=event.hook_event_name
  const start=source=>{
    const row=begin('Codex hook','live',source)
    save(key,row.id)
    return row
  }
  if(hookEventName==='UserPromptSubmit'){
    if(current?.repairPending&&current.diagnostic===hash(event.prompt??'')){
      current.repairPending=false
      current.continued=true
    }else if(!event.turn_id||current?.turn!==hash(event.turn_id)){
      current=start('Prompt')
    }
    recordEvent(current,event)
    return {hookSpecificOutput:{hookEventName,additionalContext:context(event.prompt??'').slice(0,3000)+'\nWorkflow Lab checks this handoff. Leave acceptance and policy unchanged. For implementation work, start a task/<slug> branch from a clean development base or detached worktree unless already on a task branch. Preserve pending work. For authorized PR delivery, review and commit only the requested files, run npm run publish:task to push and open or update the GitHub draft PR, then report its URL and checks. Never merge automatically.'}}
  }
  if(!['PostToolUse','Stop'].includes(hookEventName))throw Error('Unknown hook')
  if(needsCheckpoint(current,event.turn_id&&hash(event.turn_id))){
    current=start('Checkpoint at '+hookEventName)
  }
  if(current.repairPending){
    current.repairPending=false
    current.continued=true
  }
  recordEvent(current,event)
  if(hookEventName==='PostToolUse'){
    try{
      const reason=edit(current)
      return reason?{decision:'block',reason}:{}
    }catch(error){
      current.warning=error.message.slice(0,800)
      save(file(current.id),current)
      return {decision:'block',reason:current.warning}
    }
  }
  if(current.attempts.length===0&&current.edits.length===0&&snapshot().sha256===current.initial){
    const baseline=read(join(dir,current.id+'.base'))
    if(hash(JSON.stringify([baseline.revision,baseline.files]))===current.initial)return readOnly(current)
  }
  if(current.attempts.length>=2)return {continue:false,stopReason:'Repair limit reached. See Workflow Lab '+current.id}
  const reason=submit(current)
  current.repairPending=false
  if(!reason){
    save(file(current.id),current)
    return {systemMessage:'Workflow Lab passed '+current.id}
  }
  if(!event.stop_hook_active&&current.attempts.length===1&&current.attempts[0].status==='Failed'){
    const diagnostic='Workflow Lab blocked the draft. Fix the failing product behavior only, preserving the request. Do not edit checks or policy. Return your updated result for automatic verification.\n'+reason
    current.repairPending=true
    current.diagnostic=hash(diagnostic)
    save(file(current.id),current)
    return {decision:'block',reason:diagnostic}
  }
  save(file(current.id),current)
  return {continue:false,stopReason:reason,systemMessage:'Workflow Lab blocked '+current.id+' - '+current.attempts.at(-1).failure}
}
