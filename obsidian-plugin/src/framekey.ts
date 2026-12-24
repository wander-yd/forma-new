// The one field that makes a floating Node a free frame, the Boundary round note boxes, pictures, boards and whole trees
// (docs/design/boundary-summary.md section 11). Kept apart from src/frame.ts, with no imports, so viewbox.ts (which the
// task rules ask) and floating.ts can count it without a cycle.
import type { RawTopic } from './xmind';

/** On a floating Node: { width, height, color?, folded? }. Its `position` is the frame's top-left corner, its title the name. */
export const FRAME_KEY = 'formaFrame';

/**
 * Is [t] a free frame? A field with nothing in it, or only unknown words, still counts. With Nodes under it (an older Forma or
 * a hand put them there) it is drawn as the plain Node it then is, so that they can be seen.
 */
export function isFreeFrame(t: RawTopic | null | undefined): boolean {
  const v = t?.[FRAME_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !Object.values(t!.children ?? {}).some((l) => Array.isArray(l) && l.length > 0);
}
