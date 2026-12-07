// A finite specification of what the viewer may observe. Each request is fresh.
export const requestIds = ['a', 'b'];
export const initial = { used: 0, owner: null, phase: 'idle' };

export function* next(state) {
  yield [{ type: 'back' }, { ...state, owner: null, phase: 'idle' }];

  for (const [index, id] of requestIds.entries()) {
    const bit = 1 << index;
    if (!(state.used & bit)) {
      yield [{ type: 'watch', id }, { used: state.used | bit, owner: id, phase: 'opening' }];
      continue;
    }

    for (const result of ['playing', 'failed']) {
      const action = { type: 'complete', id, result };
      const canComplete = state.owner === id && state.phase === 'opening';
      yield [action, canComplete ? { ...state, phase: result } : state];
    }
  }
}

export function visibleState({ owner, phase }) {
  return owner === null ? { phase } : { phase, selection: owner };
}
