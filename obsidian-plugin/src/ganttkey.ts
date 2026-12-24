// The one field that makes a Node a Gantt (docs/design/planner-levels.md section 7, step G1): its branch is drawn in place as
// bars over time. Kept apart from src/gantt/, with no imports from the boards, so the board's own rules (board/display.ts: a
// Node is a board or a Gantt, never both) can read and close it without a cycle. Only what differs from the default is
// written; a Forma that does not know the field keeps it.
import type { RawTopic } from './xmind';

/** On a Node: { open, scale? }. Where a Gantt is scrolled to and what is folded in it stay out of the file. */
export const GANTT_KEY = 'formaGantt';

/** How much time a Gantt shows: its columns are days under weeks, weeks under months, or months under quarters. */
export const SCALES = ['weeks', 'months', 'quarters'] as const;
export type Scale = (typeof SCALES)[number];

export interface GanttLook {
  /** The Node is shown as a Gantt. */
  open: boolean;
  scale: Scale;
}

const fieldOf = (t: RawTopic): Record<string, unknown> => {
  const v = t[GANTT_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
};

/** What the file says of Node [t] as a Gantt; the defaults for none, and for damaged data. */
export function ganttOf(t: RawTopic): GanttLook {
  const v = fieldOf(t);
  return { open: v.open === true, scale: SCALES.find((s) => s === v.scale) ?? 'months' };
}

/** Writes [change] over it. What a newer Forma keeps in the field stays. Returns whether the file's data changed. */
export function setGantt(t: RawTopic, change: Partial<GanttLook>): boolean {
  const before = JSON.stringify(t[GANTT_KEY] ?? null);
  const next = { ...ganttOf(t), ...change };
  const { open: _open, scale: _scale, ...rest } = fieldOf(t);
  const out = { ...(next.open ? { open: true } : {}), ...(next.scale === 'months' ? {} : { scale: next.scale }), ...rest };
  if (Object.keys(out).length === 0) delete t[GANTT_KEY];
  else t[GANTT_KEY] = out;
  return JSON.stringify(t[GANTT_KEY] ?? null) !== before;
}
