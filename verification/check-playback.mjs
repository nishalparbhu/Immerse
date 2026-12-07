import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { createPlaybackHandoff } from '../src/playback-handoff.mjs';
import { initial, next, requestIds, visibleState } from './playback-model.mjs';

function replay(create, trace) {
  const handoff = create();
  const tickets = new Map();
  for (const action of trace) {
    switch (action.type) {
      case 'watch':
        tickets.set(action.id, handoff.begin(action.id));
        break;
      case 'complete':
        handoff.settle(tickets.get(action.id), action.result);
        break;
      case 'back':
        handoff.leave();
        break;
    }
  }
  return handoff.snapshot();
}

function checkModel(create) {
  const queue = [{ state: initial, trace: [] }];
  const visited = new Set([JSON.stringify(initial)]);
  let transitions = 0;
  for (const { state, trace } of queue) {
    for (const [action, after] of next(state)) {
      const path = [...trace, action];
      const expected = visibleState(after);
      const actual = replay(create, path);
      transitions++;
      if (!isDeepStrictEqual(expected, actual)) {
        return { passed: false, trace: path, expected, actual };
      }
      const key = JSON.stringify(after);
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ state: after, trace: path });
      }
    }
  }
  return { passed: true, states: visited.size, transitions };
}

function checkHistories(create, maxSteps) {
  let count = 0;
  function visit(state, trace) {
    if (trace.length === maxSteps) return null;
    for (const [action, after] of next(state)) {
      const history = [...trace, action];
      const expected = visibleState(after);
      const actual = replay(create, history);
      if (!isDeepStrictEqual(expected, actual)) return { trace: history, expected, actual };
      count++;
      const failure = visit(after, history);
      if (failure) return failure;
    }
    return null;
  }
  const failure = visit(initial, []);
  return { count, maxSteps, failure };
}

function withoutRequestIdentity() {
  const handoff = createPlaybackHandoff();
  let latestTicket;
  return {
    ...handoff,
    begin(selection) {
      latestTicket = handoff.begin(selection);
      return latestTicket;
    },
    settle(_ticket, outcome) {
      handoff.settle(latestTicket, outcome);
    },
  };
}

const start = performance.now();
assert.deepEqual(createPlaybackHandoff().snapshot(), visibleState(initial));
const conformance = checkModel(createPlaybackHandoff);
const negativeControl = checkModel(withoutRequestIdentity);
const [firstWatch, secondWatch, completion] = negativeControl.trace ?? [];
const caughtStaleCompletion =
  firstWatch?.type === 'watch' && secondWatch?.type === 'watch' &&
  completion?.type === 'complete' && completion.id === firstWatch.id &&
  firstWatch.id !== secondWatch.id && negativeControl.expected.phase === 'opening' &&
  negativeControl.expected.selection === secondWatch.id &&
  negativeControl.actual.phase === completion.result && negativeControl.actual.selection === secondWatch.id;
const histories = conformance.passed ? checkHistories(createPlaybackHandoff, 6) : null;
const sameSelection = createPlaybackHandoff();
const oldTicket = sameSelection.begin('same-programme');
const newTicket = sameSelection.begin('same-programme');
sameSelection.settle(oldTicket, 'playing');
const afterOldTicket = sameSelection.snapshot();
sameSelection.settle(newTicket, 'playing');
const afterNewTicket = sameSelection.snapshot();
const sameSelectionRetry =
  isDeepStrictEqual(afterOldTicket, { phase: 'opening', selection: 'same-programme' }) &&
  isDeepStrictEqual(afterNewTicket, { phase: 'playing', selection: 'same-programme' });

const passed = conformance.passed && !histories?.failure && caughtStaleCompletion && sameSelectionRetry;
const report = {
  passed,
  scope: `Finite spec with up to ${requestIds.length} distinct Watch attempts, any order of completion, duplicates and Back`,
  conformance,
  negativeControl,
  histories,
  sameSelectionRetry: { passed: sameSelectionRetry, afterOldTicket, afterNewTicket },
  checkMs: Math.round(performance.now() - start),
};
mkdirSync('evidence', { recursive: true });
writeFileSync('evidence/playback-model.json', JSON.stringify(report, null, 2) + '\n');
const summary = [
  '## Playback handoff', '',
  passed ? 'Passed' : 'Failed', '',
  report.scope + '.', '',
  conformance.passed
    ? `Explored ${conformance.states} abstract states and matched ${conformance.transitions} transitions against the module.`
    : `Conformance failure: ${JSON.stringify(conformance)}.`,
  histories?.failure
    ? `History failure: ${JSON.stringify(histories.failure)}.`
    : histories && `Replayed all ${histories.count} non-empty histories of up to ${histories.maxSteps} steps.`,
  '',
  !caughtStaleCompletion
    ? 'The negative control did not demonstrate a stale completion taking over a newer request.'
    : `Caught a stale callback after ${negativeControl.trace.map(({ type, id }) => id ? `${type} ${id}` : type).join(' → ')}.`,
  '',
  sameSelectionRetry
    ? 'Retrying the same programme leaves the new attempt in control.'
    : 'Retrying the same programme did not leave the new attempt in control.', '',
  `Check time: ${report.checkMs} ms.`, '',
];
writeFileSync('evidence/summary.md', summary.join('\n'));
console.log(summary.join('\n'));
if (!passed) process.exitCode = 1;
