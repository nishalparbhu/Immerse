export function createPlaybackHandoff() {
  let current = { phase: 'idle' };
  let activeTicket;

  return {
    begin(selection) {
      activeTicket = Symbol('playback request');
      current = { phase: 'opening', selection };
      return activeTicket;
    },
    settle(ticket, outcome) {
      if (current.phase !== 'opening' || ticket !== activeTicket) return;
      current = { phase: outcome, selection: current.selection };
    },
    leave() {
      activeTicket = undefined;
      current = { phase: 'idle' };
    },
    snapshot() {
      return { ...current };
    },
  };
}
