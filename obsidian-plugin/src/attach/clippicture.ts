// A picture on the clipboard (copy out of Forma): what the clipboard HTML needs of a picture file. No Obsidian, no page:
// the view reads the file (src/mapscreen.ts) and gives it here already read.

import { baseName, fileKind } from './embed';
import { parseEmbedLine } from '../note/syntax/embed';

/** A picture ready for the clipboard. */
export interface ClipPicture {
  /** data: URL of the file (HTML pasted into another app carries the picture itself, not a path it cannot open). */
  src: string;
  mime: string;
  bytes: Uint8Array;
}

/** What [clipHtml] asks for a picture: null when its file cannot be read (or is too big): the name stays as text. */
export type ClipPictures = (target: string) => ClipPicture | null;

/** A picture bigger than this stays a name: the clipboard (and the pages that read it) cannot carry a huge data URL. */
export const MAX_CLIP_PICTURE = 8_000_000;

export const pictureFits = (bytes: number): boolean => bytes <= MAX_CLIP_PICTURE;

const MIMES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  svg: 'image/svg+xml', avif: 'image/avif',
};

/** The MIME type of picture file [target] by its extension, or null when it is not a picture. */
export function imageMime(target: string): string | null {
  const name = baseName(target);
  return MIMES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? null;
}

/** The base64 data: URL of [bytes]. */
export function dataUrl(bytes: Uint8Array, mime: string): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

/** The picture files a title or note text [lines] names (whole-line embeds only, as everywhere), in order, once each. */
export function pictureTargetsIn(lines: Iterable<string>): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const e = parseEmbedLine(line);
    if (e && fileKind(e.target) === 'image' && !out.includes(e.target)) out.push(e.target);
  }
  return out;
}
