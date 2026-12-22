import { spawnSync } from 'node:child_process';
import { assertScope, plan, snapshot } from './impact.mjs';
const p=process.env.IMMERSE_SELECTION ? JSON.parse(process.env.IMMERSE_SELECTION) : plan(snapshot());
assertScope(p);
console.log(JSON.stringify(p));
const jobs=[];
const rendered=p.suites.filter(s=>s!=='catalogue');
if (rendered.length) jobs.push(['verification/check-interactions.mjs',...rendered]);
if (p.suites.includes('navigation')) jobs.push(['verification/check-local.mjs','focus']);
if (p.suites.includes('catalogue')) jobs.push(['verification/check-local.mjs','catalogue']);
for (const args of jobs) {
  const child=spawnSync(process.execPath,args,{stdio:'inherit',windowsHide:true,timeout:75000});
  if (child.status!==0) throw child.error ?? Error('Failed '+args[0]);
}
