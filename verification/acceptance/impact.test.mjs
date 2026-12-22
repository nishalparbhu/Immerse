import { test } from 'node:test';
import assert from 'node:assert/strict';
import { select, assertScope, assertReceipt } from '../impact.mjs';
import { createHash } from 'node:crypto';
import { readRulePlan } from '../rule-plan.mjs';
import { pool } from '../handoff.mjs';

const app='search-workflow-experiment/interaction-refinement/';
const map={
  [app+'player-lab.tsx']:"import { control } from './helpers';",
  [app+'helpers.ts']:"export { control } from './search-query';",
};
test('a changed file, phase, command result or selection invalidates a receipt',()=>{
  const selection=select(['docs/demo.md'],{});
  const planHash=createHash('sha256').update(JSON.stringify(selection)).digest('hex');
  const now={revision:'rev',sha256:'source'};
  const results=readRulePlan('ci').checks.map(({id})=>({id,status:'Passed'}));
  const proof={...now,planHash,selection,results,passed:true,phase:'ci'};
  assertReceipt(proof,now,selection,'ci');
  for(const change of [{sha256:'other'},{phase:'handoff'},{passed:false},{results:results.slice(1)},
    {results:results.map(r=>({...r,status:'Unavailable'}))},{selection:{...selection,suites:['player']}}]) {
    assert.throws(()=>assertReceipt({...proof,...change},now,selection,'ci'),/stale/);
  }
});
test('changed transitive dependency selects both owners even on deletion',()=>{
  const p=select([app+'search-query.ts'],map,f=>map[f]);
  assert.deepEqual(p.suites,['navigation','player']);
  assert(p.indirect.includes(app+'player-lab.tsx'));
  assertScope(p);
});
test('uncertain, policy and acceptance changes cannot self-certify',()=>{
  for (const f of ['unknown.js','verification/acceptance/a.test.mjs','.github/CODEOWNERS','.workflowlab/rules.json']) {
    assert.throws(()=>assertScope(select([f],{})),/Separate review/);
  }
  assert.deepEqual(select(['docs/notes.md'],{}).suites,[]);
});
test('folder imports reach indirect consumers',()=>{
  const files={[app+'full-player.tsx']:"import './controls'"};
  const p=select([app+'controls/index.ts'],files,f=>files[f]);
  assert(p.indirect.includes(app+'full-player.tsx'));
  assert.throws(()=>assertScope(p),/Separate review/);
});
test('two independent workers preserve result order and propagate errors',async()=>{
  let active=0, peak=0;
  assert.deepEqual(await pool([1,2,3,4],async n=>{
    peak=Math.max(peak,++active);
    await new Promise(ok=>setTimeout(ok,6-n));
    active--;
    return n;
  }),[1,2,3,4]);
  assert.equal(peak,2);
  await assert.rejects(pool([1],async()=>{throw Error('Unavailable');}),/Unavailable/);
});

test('known translation, details and catalogue edits select real suites while integrations retain review',()=>{
  for(const file of ['src/prototypes/shared-homepages/ui-language.ts','src/prototypes/shared-homepages/ui-language-copy.ts',app+'programme-details.tsx',app+'geeta-catalogue.ts']){
    const p=select([file],{});
    assertScope(p);
    assert.deepEqual(p.suites,['catalogue','navigation','player']);
    assert.equal(p.reviews.includes('playback or integration'),file.endsWith('geeta-catalogue.ts'));
  }
  assert.throws(()=>assertScope(select([app+'unknown-catalogue.ts'],{})),/Separate review/);
});
