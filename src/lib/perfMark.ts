// Test copies only: labels what the app is doing right now ("switch to plans", "drag", "store update"),
// so the speed test's frame meter can say which activity the slow moments belong to. Costs nothing
// in real copies (the meter that reads it only exists in emulator test builds).
let label = 'idle';
let until = 0;

export function perfMark(what: string, ms = 1500) {
  label = what;
  until = Date.now() + ms;
}

export function perfLabel(): string {
  return Date.now() < until ? label : 'idle';
}

/** Test copies only: how many times a screen or part that reads the store has redrawn. */
export const renders = { n: 0 };
