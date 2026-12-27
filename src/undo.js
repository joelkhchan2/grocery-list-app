// One-step undo, held in memory only. `reserve()` is taken when the user taps, so a slow write
// (an add) that finishes late can't displace an action taken after it.
export function createUndo() {
  let seq = 0;
  let last = null;
  return {
    reserve: () => ++seq,
    record(listId, run, order = ++seq) {
      const entry = { listId, run, order, used: false };
      if (!last || order > last.order) last = entry;
      return entry;
    },
    has: (listId) => !!last && !last.used && last.listId === listId,
    // Claim an entry (default: the latest). Returns its run() once, then null, so the top-bar
    // button and the "Deleted … Undo" bar can't both restore the same row.
    take(entry = last) {
      if (!entry || entry.used) return null;
      entry.used = true;
      return entry.run;
    },
    clear: () => { last = null; },
  };
}
