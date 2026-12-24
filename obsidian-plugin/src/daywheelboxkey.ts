// The one field that makes a floating Node a Daywheel box (docs/design/planner-levels.md section 2). Kept apart from
// planner/box.ts, with no imports, so viewbox.ts (which the task rules ask) can count it without a cycle.
import type { RawTopic } from './xmind';

/** On a floating Node of the master map: this Node is drawn as a Daywheel. */
export const DAYWHEEL_BOX_KEY = 'formaDaywheel';

/** Is [t] a Daywheel box? It is no task (viewbox.ts). A field with nothing in it, or only unknown words, still counts. */
export function isDaywheelBox(t: RawTopic | null | undefined): boolean {
  const v = t?.[DAYWHEEL_BOX_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
