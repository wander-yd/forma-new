// The field that makes a Node a door to another Forma file (src/door.ts; design docs/design/map-levels.md, LV2), on its
// own so that files which only calculate can read it (src/joined.ts): door.ts itself reaches the Markdown code. Only calculates.

import type { RawTopic } from './xmind';

export const DOOR_KEY = 'formaDoor';

/** Where a door leads: the file, and the id of its central Node. [seen]: the file's title last copied into the door's. */
export interface DoorRef { file: string; id: string; seen?: string }

/** The door of Node [t], or null when it is none (or what is stored there is not a door). */
export function doorOf(t: RawTopic | null | undefined): DoorRef | null {
  const d = t?.[DOOR_KEY] as Partial<DoorRef> | undefined;
  if (!d || typeof d !== 'object' || typeof d.file !== 'string' || d.file === '' || typeof d.id !== 'string' || d.id === '') return null;
  return typeof d.seen === 'string' ? { file: d.file, id: d.id, seen: d.seen } : { file: d.file, id: d.id };
}
