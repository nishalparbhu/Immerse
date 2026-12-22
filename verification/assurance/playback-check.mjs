import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createPlaybackHandoff } from '../../src/playback-handoff.mjs';

const cli = fileURLToPath(new URL('node_modules/spock-cli/bin/spock', import.meta.url));
const spec = fileURLToPath(new URL('spec/playback-handoff.spock', import.meta.url));
const evidence = new URL('../../evidence/assurance/', import.meta.url);
mkdirSync(evidence, { recursive: true });

function spock(args) {
  const execution = spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:20000,windowsHide:true});
  assert.ifError(execution.error);
  if (execution.signal) throw new Error('Spock terminated with '+execution.signal);
  return execution;
}

const states = { idle:'Idle', opening:'Opening', playing:'Playing', failed:'Failed' };
const player = createPlaybackHandoff();
const visible = () => {
  const {phase, selection} = player.snapshot();
  return { phase:states[phase], owner:selection ?? 0 };
};
const trace = [{state:visible()}];
function step(action,args) {
  trace.push({action,...(args.length ? {args} : {}),state:visible()});
}
const first = player.begin(1);
step('watch',[1]);
const second = player.begin(2);
step('watch',[2]);
player.settle(first,'playing');
step('complete',[1,'Playing']);
player.settle(second,'playing');
step('complete',[2,'Playing']);
player.leave();
step('back',[]);
player.settle(second,'failed');
step('complete',[2,'Failed']);

function saveTrace(name,rows) {
  const file = new URL(name,evidence);
  writeFileSync(file,rows.map(row=>JSON.stringify(row)).join('\n')+'\n');
  return fileURLToPath(file);
}

const observed = saveTrace('playback-observed.jsonl',trace);
const wrong = structuredClone(trace);
wrong[3].state.phase = 'Playing';
const corrupted = saveTrace('playback-stale-control.jsonl',wrong);
const model = spock(['check',spec,'--no-gpu','--json']);
const traceArgs = path => ['trace',spec,path,'--model','latest_request','--require-actions','watch,complete,back','--require-fields','owner,phase','--json'];
const conformance = spock(traceArgs(observed));
const control = spock(traceArgs(corrupted));
for (const [name,result] of Object.entries({ model, conformance, control })) {
  writeFileSync(new URL('spock-'+name+'.jsonl',evidence),result.stdout);
  if (result.status!==0 && name!=='control') console.error(result.stderr || result.stdout);
}
assert.equal(model.status,0,'Both Spock models must meet their expected outcomes.');
assert.equal(conformance.status,0,'The trace from the production handoff must conform to the model.');
assert.equal(control.status,14,'Spock must reject the corrupted trace as a divergence.');
console.log('Spock: expected stale-request counterexample found; real handoff trace conformed; corrupted trace rejected.');
