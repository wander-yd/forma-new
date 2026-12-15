// Copying a picture out of Forma: a picture is a Node (or a note box) whose whole text is one embed line
// (![[pic.png|300x169]]), so the text of a copy is that line. Other apps want the picture itself: this says which copied
// Nodes are pictures and what the copy puts on the system clipboard besides the line. Plain functions: the file is read by the view
// (mapscreen.ts), the picture is made by src/pictureclip.ts.

import type { RawTopic } from '../xmind';
import { noteText } from '../note/model';
import { type Crop, cropOf, pictureLine } from './free';

/** The one picture a copy holds: the file [target] means (link text, as in the embed line), cut as [crop] says. */
export interface CopiedPicture { target: string; crop: Crop }

/** Has [t] any Node under it, attached or floating? */
const hasChildren = (t: RawTopic): boolean => !!t.children && Object.values(t.children).some((l) => Array.isArray(l) && l.length > 0);

/**
 * The pictures of a copy of [topics] (top-level Nodes, as copied): one for each, or null when something in the copy is
 * not just a picture (a Node with words, a note with text, a branch), so a mixed copy stays text. A free picture, a note
 * box that holds only a picture and a plain Node whose title is only a picture all count: what is copied is what shows.
 */
export function copiedPictures(topics: RawTopic[]): CopiedPicture[] | null {
  if (topics.length === 0) return null;
  const out: CopiedPicture[] = [];
  for (const t of topics) {
    const e = hasChildren(t) ? null : pictureLine(noteText(t).trim());
    if (!e) return null;
    out.push({ target: e.target, crop: cropOf(t) });
  }
  return out;
}

/** The picture a copy puts on the system clipboard: only when the copy is exactly one picture (the clipboard takes one picture). */
export function pictureToCopy(topics: RawTopic[]): CopiedPicture | null {
  const all = copiedPictures(topics);
  return all && all.length === 1 ? all[0] : null;
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  svg: 'image/svg+xml', avif: 'image/avif',
};

/** The type of the picture file [name] by its extension (any case), or null when it is not one a page can show. */
export function pictureMime(name: string): string | null {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? null : MIME[name.slice(dot + 1).toLowerCase()] ?? null;
}
