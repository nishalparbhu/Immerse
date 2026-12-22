import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const phases = new Set(['edit', 'handoff', 'ci']);
const nodeCheck = /^node ((?:[\w-]+\/)+[\w-]+\.mjs)(?: --[\w-]+)*$/;
const validId = id => typeof id === 'string' && /^[a-z][\w.-]+$/.test(id);
const uniqueIds = value => Array.isArray(value) && value.every(validId) && new Set(value).size === value.length;

export function buildRulePlan(policy, catalog, phase, fileExists) {
  if (!phases.has(phase)) throw new Error(`Unknown verification phase: ${phase}.`);
  const required = policy.requiredChecks;
  const grandfathered = policy.existingReviewRules;
  if (policy.version !== 1 || policy.rulePlan !== 'verification/rule-plan.mjs' ||
      !uniqueIds(required) || !required.includes('repo.handoff-verification') || !uniqueIds(grandfathered)) {
    throw new Error('Invalid review policy. Keep the required repository verification and rule plan active.');
  }
  if (!uniqueIds(catalog.map(rule => rule.id))) throw new Error('Rule IDs must be unique.');
  const rules = new Map(catalog.map(rule => [rule.id, rule]));
  const selected = new Set(phase === 'edit' ? [] : required);
  const skipped = [];
  for (const id of [...required, ...grandfathered]) {
    if (!rules.has(id)) throw new Error(`Unknown rule in the workflow policy: ${id}.`);
  }
  function commandFor(rule) {
    const command = rule.enforcer?.command;
    const entry = nodeCheck.exec(command ?? '')?.[1];
    if (!entry || !fileExists(entry)) throw new Error(`${rule.id}: register an existing Node check entry point.`);
    return command.split(' ').slice(1);
  }
  for (const rule of catalog) {
    const stages = rule.enforcer?.automatic;
    const core = required.includes(rule.id);
    if (rule.status === 'proposed') {
      if (core || stages !== undefined) throw new Error(`${rule.id}: proposed rules cannot run as required checks.`);
      skipped.push({ id: rule.id, reason: 'Proposed rule' });
    } else if (stages !== undefined) {
      if (!Array.isArray(stages) || new Set(stages).size !== stages.length ||
          !stages.every(stage => phases.has(stage)) || !stages.includes('ci') || core) {
        throw new Error(`${rule.id}: choose explicit automatic phases including CI, outside the legacy required list.`);
      }
      if (typeof rule.appliesTo !== 'string' || !rule.appliesTo.trim()) {
        throw new Error(`${rule.id}: specify the surfaces or behavior this check covers.`);
      }
      commandFor(rule);
      if (/^node verification\/(?:verify|review|rule-plan|codex-verify)\.mjs\b/.test(rule.enforcer.command)) {
        throw new Error(`${rule.id}: use a check entry point instead of a verification runner.`);
      }
      if (stages.includes(phase)) selected.add(rule.id);
      else skipped.push({ id: rule.id, reason: `Scheduled for ${stages.join(', ')}` });
    } else if (core) {
      commandFor(rule);
      if (phase === 'edit') skipped.push({ id: rule.id, reason: 'Scheduled for handoff and CI' });
    } else if (grandfathered.includes(rule.id)) {
      skipped.push({ id: rule.id, reason: 'Existing catalogue entry without a dedicated automatic schedule' });
    } else {
      throw new Error(`${rule.id}: add an executable automatic schedule or mark the rule proposed.`);
    }
  }
  return { phase, checks: [...selected].map(id => ({ id, args: commandFor(rules.get(id)) })), skipped };
}

export function readRulePlan(phase) {
  const read = file => JSON.parse(readFileSync(resolve(root, '.workflowlab', file), 'utf8'));
  return buildRulePlan(read('workflow.json'), read('rules.json').rules, phase, path => existsSync(resolve(root, path)));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    console.log(JSON.stringify(readRulePlan(process.argv[2])));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
