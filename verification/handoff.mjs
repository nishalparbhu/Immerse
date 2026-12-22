import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readRulePlan } from './rule-plan.mjs';
import { assertScope, evidence, plan, snapshot } from './impact.mjs';

const root=resolve(import.meta.dirname,'..');
export async function pool(checks, run) {
  let next=0;
  const results=[];
  async function worker(slot) {
    while(next<checks.length) {
      const i=next++;
      results[i]=await run(checks[i],slot);
    }
  }
  await Promise.all([worker(1),worker(2)]);
  return results;
}
function run({id,args},slot) {
  const start=Date.now();
  return new Promise(done=>execFile(process.execPath,args,{
    cwd:root,windowsHide:true,timeout:120000,maxBuffer:1024*1024
  },(error,stdout,stderr)=>{
    const status=!error?'Passed':error.code===1 && !error.killed?'Failed':'Unavailable';
    const detail=[error?.message,stderr,stdout].filter(Boolean).join('\n').trim().slice(-4000);
    console.log(status,id);
    if (error) console.error(detail);
    done({id,status,slot,started:start,seconds:(Date.now()-start)/1000,detail});
  }));
}
export async function portableReview(phase) {
  const {checks,skipped}=readRulePlan(phase);
  const concurrent=new Set(['ui.settings-shared-frame','ui.shared-header-brand','ui.changed-interactions']);
  const results=[];
  for (const check of checks.filter(x=>!concurrent.has(x.id))) results.push(await run(check,1));
  results.push(...await pool(checks.filter(x=>concurrent.has(x.id)),run));
  const passed=results.length===checks.length && results.every(r=>r.status==='Passed');
  return {results,skipped,phase,passed};
}
export async function attest(phase, verify) {
  mkdirSync(resolve(root,'evidence'),{recursive:true});
  const file=resolve(root,'evidence/handoff-checks.json');
  const pending={phase,passed:false,results:[],skipped:[]};
  writeFileSync(file,JSON.stringify(pending));
  evidence({},null,false,phase,[]);
  const start=snapshot();
  const selection=plan(start);
  evidence(start,selection,false,phase,[]);
  assertScope(selection);
  process.env.IMMERSE_SELECTION=JSON.stringify(selection);
  const report=await verify();
  const end=snapshot();
  if (start.sha256!==end.sha256 || !isDeepStrictEqual(selection,plan(end))) throw Error('Inputs changed during verification');
  const final={...report,revision:start.revision,sha256:start.sha256,selection};
  writeFileSync(file,JSON.stringify(final,null,2));
  evidence(start,selection,report.passed,phase,report.results.map(({id,status})=>({id,status})));
  if (!report.passed) process.exitCode=1;
  return final;
}
