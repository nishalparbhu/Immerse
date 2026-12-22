import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readRulePlan } from './rule-plan.mjs';
import { surfaceCoverage } from './glass-surface-coverage.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));

export function rules({ requiredOnly = false } = {}) {
  const read = file => readFileSync(resolve(root, file), 'utf8');
  const { rules: policy } = JSON.parse(read('.workflowlab/rules.json'));
  const required = requiredOnly ? readRulePlan('handoff').checks.map(check => check.id) : [];
  const selected = requiredOnly
    ? policy.filter(rule => required.includes(rule.id) || rule.id === 'ui.liquid-glass-first')
    : policy;
  const { catalogue } = JSON.parse(read('src/ui/component-policy.json'));
  const shared = [...read('src/ui/liquid-glass.ts').matchAll(/export\s+(?:\{\s*(\w+)\s*\}|function\s+(Glass\w+)\s*\()/g)]
    .map(([, reexport, sharedFunction]) => reexport ?? sharedFunction);
  return [
    ...selected.map(rule => `${rule.title}. ${rule.explanation}`),
    `Shared controls in src/ui/liquid-glass.ts include ${shared.join(', ')}.`,
    `Use npm run ui:component -- <control> to check a control against the upstream catalogue at ${catalogue}.`,
    requiredOnly ? 'Use npm run verify for fast checks during edits.' : 'Use npm run verify:handoff to check readiness.',
  ].join('\n');
}

export function verify({ capture = false, acceptance = false } = {}) {
  let edit;
  try {
    edit = readRulePlan('edit');
    if (!acceptance) {
      const { failures } = surfaceCoverage();
      if (failures.length) return { passed: false, detail: failures.join('\n') };
    }
  } catch (error) {
    return { passed: false, detail: error.message };
  }
  const steps = [
    ['--test', 'verification/ui-components.test.mjs', 'verification/rule-plan.test.mjs'],
    ['verification/check-ui-components.mjs'],
    ['verification/check-playback.mjs'],
    ['verification/check-shell.mjs'],
    ...(acceptance ? [] : edit.checks.map(check => check.args)),
  ];
  const tests = acceptance ? globSync('verification/acceptance/**/*.test.mjs', { cwd: root }).sort() : [];
  if (tests.length) steps.push(['--test', ...tests]);
  for (const args of steps) {
    const result = spawnSync(process.execPath, args, {cwd:root, encoding:'utf8', stdio:capture ? 'pipe' : 'inherit', windowsHide:true});
    if (result.status !== 0) return {
      passed:false,
      detail:[result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n').trim().slice(0,2500) || `Check failed: ${args.at(-1)}`,
    };
  }
  return {passed:true};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv[2] === '--rules') console.log(rules());
  else {
    const result = verify({ acceptance: process.argv.includes('--acceptance') });
    if (!result.passed) {
      console.error(result.detail);
      process.exitCode = 1;
    }
  }
}
