// The one field that makes a floating Node a free picture or file (docs/design/free-attachments.md). Kept apart from
// free.ts, with no imports, so the task rules (board/model.ts, viewmenu.ts) can leave it out without a cycle.
import type { RawTopic } from './xmind';

/** On a floating Node: this Node is a picture (later also a file) put straight on the Forma space, with no note box. */
export const FILE_KEY = 'formaFile';

/**
 * Does [t] carry the mark? Such a Node is no task: no status, priority, Reference, Sprint pin or board, and nothing is
 * dropped into it. Damaged lines or a hand-edited title do not change that, so the Node never turns into a task.
 */
export function hasFileKey(t: RawTopic | null | undefined): boolean {
  const v = t?.[FILE_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
