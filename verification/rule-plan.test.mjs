import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRulePlan } from './rule-plan.mjs';

const baseline = { id: 'repo.handoff-verification', enforcer: { command: 'node verification/verify.mjs --acceptance' } };
const policy = { version: 1, rulePlan: 'verification/rule-plan.mjs', requiredChecks: [baseline.id], existingReviewRules: [] };
const theme = { id: 'ui.frosted-material', appliesTo: 'Comparable neutral controls in Frosted mode',
  enforcer: { command: 'node verification/check-frosted-material.mjs', automatic: ['handoff', 'ci'] } };
const selected = (stage, ...rules) =>
  buildRulePlan(policy, [baseline, ...rules], stage, () => true).checks.map(check => check.id);

test('a scheduled rule is discovered by handoff and CI without a second registration', () => {
  assert.deepEqual(selected('handoff', theme), [baseline.id, theme.id]);
  assert.deepEqual(selected('ci', theme), [baseline.id, theme.id]);
  assert.deepEqual(selected('edit', theme), []);
});

test('a notes-only rule cannot become active', () => {
  assert.throws(() => selected('handoff', { id: theme.id, title: 'Neutral Frosted material' }), /executable automatic schedule/);
  assert.deepEqual(selected('handoff', { id: theme.id, status: 'proposed' }), [baseline.id]);
});

test('activation requires a runnable entry point and CI coverage', () => {
  assert.throws(() => buildRulePlan(policy, [baseline, theme], 'ci', file => file === 'verification/verify.mjs'),
    /existing Node check entry point/);
  assert.throws(() => selected('handoff', { ...theme, enforcer: { ...theme.enforcer, automatic: ['handoff'] } }),
    /phases including CI/);
});
