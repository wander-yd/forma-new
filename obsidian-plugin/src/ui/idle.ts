// Runs a function when the page has a moment to spare: the shell hands this to the stores, which pack older undo steps then
// (src/edit.ts History, docs/design/speed-review.md Q3). A page without requestIdleCallback (an iPhone's) gets a short timer.

import type { IdleDeadline } from '../edit';

export function idleCall(f: (deadline?: IdleDeadline) => void): void {
  const w = window as Window & { requestIdleCallback?: (f: (d: IdleDeadline) => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 2000 });
  else window.setTimeout(() => f(), 150);
}
