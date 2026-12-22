import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs';
import { readRulePlan } from './rule-plan.mjs';
import { resolve, dirname, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const git = (...args) => execFileSync('git', args, {cwd:root, windowsHide:true, encoding:'utf8', maxBuffer:32*1024*1024}).trimEnd();
const read = f => readFileSync(resolve(root,f));
const hash = b => createHash('sha256').update(b).digest('hex');
const digest = obj => hash(JSON.stringify(obj));
const app = 'search-workflow-experiment/interaction-refinement/';
const split = s => s.split('\0').filter(Boolean);
export const baseline = process.env.IMMERSE_BASELINE || resolve(root,'evidence/task-base.json');

export function snapshot() {
  const files = {};
  for (const f of [...new Set(split(git('ls-files','-z','--cached','--others','--exclude-standard')))].sort()) {
    const path = resolve(root,f);
    const info = lstatSync(path,{throwIfNoEntry:false});
    if (!info) continue;
    if (!info.isFile()) throw Error('Unsupported input '+f);
    files[f] = hash(read(f));
  }
  const revision = git('rev-parse','HEAD');
  return { revision, files, sha256:digest([revision,files]) };
}

export function changes(now) {
  if (process.env.IMMERSE_BASE_SHA) {
    const base = process.env.IMMERSE_BASE_SHA;
    if (!/^[0-9a-f]{40}$/.test(base)) throw Error('Invalid comparison commit');
    return [...new Set([...split(git('diff','-z','--no-renames','--name-only',base,'--')),
      ...split(git('ls-files','-z','--others','--exclude-standard'))])].sort();
  }
  if (process.env.CI && !process.env.IMMERSE_BASE_DIGEST) throw Error('CI needs a trusted base commit');
  if(!process.env.IMMERSE_BASELINE && !process.env.IMMERSE_BASE_DIGEST) {
    return [...new Set([...split(git('diff','-z','--no-renames','--name-only','HEAD','--')),
      ...split(git('ls-files','-z','--others','--exclude-standard'))])].sort();
  }
  const prior = JSON.parse(readFileSync(baseline,'utf8'));
  if (!/^[0-9a-f]{40}$/.test(prior.revision)) throw Error('Invalid task revision');
  if (prior.revision!==now.revision) git('merge-base','--is-ancestor',prior.revision,now.revision);
  if (prior.sha256 !== digest([prior.revision,prior.files]) ||
      (process.env.IMMERSE_BASE_DIGEST && prior.sha256 !== process.env.IMMERSE_BASE_DIGEST)) throw Error('Invalid task baseline');
  return [...new Set([...Object.keys(prior.files),...Object.keys(now.files)])].filter(f=>prior.files[f]!==now.files[f]).sort();
}

export function select(changed, files, source = f=>read(f).toString()) {
  const impacted = new Set(changed);
  const unknown = [], protectedFiles = [], reviews = new Set(), suites = new Set();
  const all = () => { suites.add('player'); suites.add('navigation'); suites.add('catalogue'); };
  const edges = new Map();
  for (const file of Object.keys(files)) {
    if (!/\.[cm]?[jt]sx?$/.test(file) || !/^(search-workflow-experiment|brand-first-trial|src)\//.test(file)) continue;
    for (const [,path] of source(file).matchAll(/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
      const ref = relative(root,resolve(root,dirname(file),path)).replaceAll('\\','/').replace(/\.[cm]?[jt]sx?$/,'');
      for (const key of [ref,ref+'/index']) {
        if (!edges.has(key)) edges.set(key,new Set());
        edges.get(key).add(file);
      }
    }
  }
  for (const file of impacted) {
    const ref = file.replace(/\.[cm]?[jt]sx?$/,'');
    for (const owner of edges.get(ref) ?? []) impacted.add(owner);
  }
  for (const f of changed) {
    if (/^(\.workflowlab\/|\.codex\/|\.agents\/|\.github\/|verification\/|package(-lock)?\.json$|AGENTS.md$|\.gitignore$)|\/check-[^/]+$/.test(f)) {
      protectedFiles.push(f);
      reviews.add(f.startsWith('verification/acceptance/') ? 'acceptance' : 'workflow');
      all();
    } else if (/^src\/ui\/|\.css$|\/(entry\.tsx|index\.html)$/.test(f) && /^(src|brand-first-trial|search-workflow-experiment)\//.test(f)) {
      all();
      if (f.startsWith('src/ui/')) reviews.add('shared component');
    } else if (['src/prototypes/shared-homepages/ui-language.ts', 'src/prototypes/shared-homepages/ui-language-copy.ts',
      app+'programme-details.tsx', app+'geeta-catalogue.ts'].includes(f)) all();
    else if (f.startsWith(app) && /\/(player[-\w]*|full-player|geeta-host)\.[jt]sx?$/.test(f)) suites.add('player');
    else if (f===app+'home-catalogue.ts') suites.add('catalogue');
    else if (f.startsWith(app) && /\/(instant-search|search-[\w.-]+|recent-searches)\.tsx?$/.test(f)) suites.add('navigation');
    else if (f.startsWith(app) && /^[a-z][a-z0-9-]*\.tsx$/.test(f.slice(app.length))) all();
    else if (!/^(README\.md|docs\/[^/]+\.md)$/.test(f)) { unknown.push(f); all(); }
    if (/play(er|back)|geeta|record|auth|install|release|integration/i.test(f)) reviews.add('playback or integration');
  }
  for (const f of impacted) {
    if (/\/(player-|full-player|geeta-host)/.test(f)) suites.add('player');
    if (/\/(instant-search|search-|recent-searches)/.test(f)) suites.add('navigation');
  }
  if (!changed.length) all();
  return {changed, indirect:[...impacted].filter(f=>!changed.includes(f)).sort(), suites:[...suites].sort(),
    unknown, protectedFiles, reviews:[...reviews].sort()};
}

export function plan(now) {
  const selection=select(changes(now),now.files);
  if (process.env.CI==='true' && process.env.IMMERSE_BASE_SHA) {
    selection.suites=['catalogue','navigation','player'];
    selection.baseRevision=process.env.IMMERSE_BASE_SHA;
    selection.reviewOnly=[...selection.unknown,...selection.protectedFiles];
    if(selection.reviewOnly.length)selection.reviews.push('Manual review required for changes outside automatic scope');
  }
  return selection;
}

export function assertScope(p) {
  if (process.env.CI==='true' && process.env.IMMERSE_BASE_SHA && p.reviewOnly &&
      digest(p.reviewOnly)===digest([...p.unknown,...p.protectedFiles]) &&
      digest(p.suites)===digest(['catalogue','navigation','player'])) return;
  if (p.unknown.length || p.protectedFiles.length)
    throw Error('Separate review required for unknown or protected changes '+[...p.unknown,...p.protectedFiles].join(', '));
}

export function assertReceipt(proof,now,selection,phase) {
  assertScope(selection);
  const expected = readRulePlan(phase).checks.map(c=>c.id).sort();
  if (proof.passed!==true || proof.phase!==phase || proof.sha256!==now.sha256 ||
      proof.revision!==now.revision || proof.planHash!==digest(selection) ||
      digest(proof.selection)!==proof.planHash || !Array.isArray(proof.results) ||
      proof.results.some(r=>r.status!=='Passed') ||
      digest(proof.results.map(r=>r.id).sort())!==digest(expected)) {
    throw Error('Missing, failed, incomplete or stale verification');
  }
}

export function context(task) {
  const topics = /player|playback/i.test(task) ? ['ui.player-surface-and-seek','ui.tv-remote-navigation','ui.glass-finish-preference'] :
    /search/i.test(task) ? ['ui.search-recents-and-tv-keypad','ui.tv-remote-navigation'] : /minute|duration|runtime/i.test(task) ? ['ui.whole-minute-runtimes'] : [];
  const rules = JSON.parse(read('.workflowlab/rules.json')).rules.filter(r=>topics.includes(r.id));
  const files = topics.includes('ui.player-surface-and-seek') ? ['geeta-host.js','player-lab.tsx','entry.tsx'] : topics.includes('ui.whole-minute-runtimes') ? ['home-catalogue.ts'] : topics.length ? ['instant-search.tsx'] : [];
  return [...rules.map(r=>r.id+' '+r.explanation),...files.map(f=>app+f+'\n'+read(app+f).toString().split('\n')
    .flatMap((s,i)=>/restore\(|checkPlayerRoute|playerChrome =|playConnected\(|function ConnectedPlayer|player\.snapshot|player\.toggle|remoteKey\(|search-field|formatDuration/.test(s)?[(i+1)+' '+s.trim().slice(0,155)]:[]).join('\n'))].join('\n');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [cmd,...args] = process.argv.slice(2);
  if (cmd==='begin') {
    mkdirSync(dirname(baseline),{recursive:true});
    const now=snapshot();
    writeFileSync(baseline,JSON.stringify(now),{flag:'wx'});
    console.log(now.sha256);
  } else if (cmd==='context') console.log(context(args.join(' ')));
  else if (cmd==='check') {
    const now=snapshot();
    const proof=JSON.parse(read('evidence/exact.json'));
    assertReceipt(proof,now,plan(now),args[0] || 'handoff');
    console.log(proof.sha256);
  } else {
    const p=plan(snapshot());
    console.log(JSON.stringify(p,null,2));
    assertScope(p);
  }
}

export function evidence(now, selection, passed, phase, results) {
  mkdirSync(resolve(root,'evidence'),{recursive:true});
  const proof={revision:now.revision,sha256:now.sha256,planHash:digest(selection),selection,phase,passed,results};
  writeFileSync(resolve(root,'evidence/exact.json'),JSON.stringify(proof,null,2));
}
