// A topic's priority, 1 (highest) to 3, kept as XMind's own marker (`markers: [{ markerId: 'priority-1' }]`), so a
// .xmind file shows and keeps it in XMind too (XMind's priority-4 to 9 are kept as they are, not shown), and an XMind file's priorities show here. Other markers on the
// topic are left alone. 0 means none.

import { RawTopic, attached, detachedOf } from '../xmind';

export type Priority = 0 | 1 | 2 | 3;
export const PRIORITIES: readonly Priority[] = [1, 2, 3];

const PREFIX = 'priority-';
const idOf = (m: unknown): string | null => {
  const id = m !== null && typeof m === 'object' ? (m as { markerId?: unknown }).markerId : null;
  return typeof id === 'string' ? id : null;
};
const markersOf = (t: RawTopic): unknown[] => (Array.isArray(t.markers) ? t.markers : []);
const parse = (id: string | null): Priority => (id === `${PREFIX}1` ? 1 : id === `${PREFIX}2` ? 2 : id === `${PREFIX}3` ? 3 : 0);

/** A topic's priority; 0 for none, and for damaged or unknown markers (a hand-edited file must never break the map). */
export function priorityOf(t: RawTopic): Priority {
  for (const m of markersOf(t)) { const p = parse(idOf(m)); if (p) return p; }
  return 0;
}

/** Sets a topic's priority, replacing any old one in place and keeping other markers. Returns whether it changed. */
export function setPriority(t: RawTopic, p: Priority): boolean {
  if (priorityOf(t) === p) return false;
  // Only 1 to 3 are ours: XMind's other priority-N markers (4 to 9) are left alone.
  const ours = (m: unknown): boolean => parse(idOf(m)) !== 0;
  const rest = markersOf(t).filter((m) => !ours(m));
  const old = markersOf(t).findIndex(ours);
  if (p !== 0) rest.splice(old < 0 ? rest.length : Math.min(old, rest.length), 0, { markerId: `${PREFIX}${p}` });
  if (rest.length === 0) delete t.markers;
  else t.markers = rest;
  return true;
}

/** The priority of every topic under [root] that has one (floating branches too), except the central topic. */
export function priorityMap(root: RawTopic): Map<string, Exclude<Priority, 0>> {
  const out = new Map<string, Exclude<Priority, 0>>();
  const walk = (t: RawTopic): void => {
    const p = priorityOf(t);
    if (p && t !== root) out.set(t.id, p);
    for (const c of attached(t)) walk(c);
    for (const f of detachedOf(t)) walk(f);
  };
  walk(root);
  return out;
}
