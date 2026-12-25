// The one field that makes a Node a door to another Forma file (door.ts, design docs/design/map-levels.md). Kept apart
// from door.ts, with no imports but the map types, so files that only calculate (store/merge.ts) can read a door.
import type { RawTopic } from './xmind';

export const DOOR_KEY = 'formaDoor';

/** On a door: the ids of all that went to its file (connectors.ts, C5): a line to one of them is drawn to the door. */
export const ENDS_KEY = 'formaEnds';

/** Where a door leads: the file, and the id of its central Node. [seen]: the file's title last copied into the door's. */
export interface DoorRef { file: string; id: string; seen?: string }

/** The door of Node [t], or null when it is none (or what is stored there is not a door). */
export function doorOf(t: RawTopic | null | undefined): DoorRef | null {
  const d = t?.[DOOR_KEY] as Partial<DoorRef> | undefined;
  if (!d || typeof d !== 'object' || typeof d.file !== 'string' || d.file === '' || typeof d.id !== 'string' || d.id === '') return null;
  return typeof d.seen === 'string' ? { file: d.file, id: d.id, seen: d.seen } : { file: d.file, id: d.id };
}
