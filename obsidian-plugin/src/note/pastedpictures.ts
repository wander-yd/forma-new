// Pictures in OneNote's copy. Each is written into the HTML itself (a data address), which makes the copy many
// megabytes: too long to be read as it is (pasted.ts, MAX_HTML). They are taken out first, a marker left where each
// stood, so the rest reads like any copy; once they are saved as files, their lines go back in at the markers.
// The bitmap that stands beside the HTML on the clipboard is one picture of the whole selection, not these.

import { isOneNote } from './pasted';

export interface PastedPicture { type: string; base64: string }

/** A picture this small is one of OneNote's tag icons (a To Do box, a star), not a picture. */
const ICON = 32;

// (an attribute may hold a ">": a picture's alt text is what OneNote read in it)
const IMG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const SRC = /\ssrc\s*=\s*(["'])data:(image\/(?:png|jpeg|gif|bmp|webp));base64,([^"']*)\1/i;
const sizeOf = (tag: string, name: string): number => Number(new RegExp(`\\s${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(tag)?.[1] ?? Infinity);

const OPEN = '\uE000', CLOSE = '\uE001';
const MARK = /\uE000(\d+)\uE001/g;

/** [html] with its pictures taken out (a marker for each), or null: not OneNote's, or it holds no picture. */
export function liftPictures(html: string | null | undefined): { html: string; pictures: PastedPicture[] } | null {
  if (!html || !isOneNote(html)) return null;
  const pictures: PastedPicture[] = [];
  const rest = html.replace(IMG, (tag) => {
    // The address is cut out before the sizes are looked for: it is megabytes long.
    const src = SRC.exec(tag);
    if (!src) return tag;
    const around = tag.slice(0, src.index) + tag.slice(src.index + src[0].length);
    if (sizeOf(around, 'width') <= ICON && sizeOf(around, 'height') <= ICON) return tag;
    pictures.push({ type: src[2].toLowerCase(), base64: src[3] });
    return `${OPEN}${pictures.length - 1}${CLOSE}`;
  });
  return pictures.length ? { html: rest, pictures } : null;
}

/** Is [text] (read from lifted HTML) pictures and nothing else? */
export const onlyPictures = (text: string): boolean => text.replace(MARK, '').replace(/[\s\u200b]/g, '') === '';

/**
 * [text] with each marker turned into its picture's line ([lines] in the pictures' order; '' or none: the picture
 * could not be saved and leaves nothing). In a table row the line's bars are escaped, or they would end the cell.
 */
export function placePictures(text: string, lines: readonly string[]): string {
  return text.split('\n').map((row) => {
    const cell = row.trimStart().startsWith('|');
    return row.replace(MARK, (_, i: string) => { const line = lines[Number(i)] ?? ''; return cell ? line.replace(/\|/g, '\\|') : line; });
  }).join('\n');
}

export function pictureFiles(pictures: readonly PastedPicture[]): File[] {
  return pictures.map((p) => new File([Uint8Array.from(atob(p.base64), (c) => c.charCodeAt(0))], `image.${p.type.slice(6)}`, { type: p.type }));
}

/** Saves [pictures] one at a time, so each keeps its own line ('' when it could not be saved). */
export async function savePictures(pictures: readonly PastedPicture[], save: (files: File[]) => Promise<string[]>): Promise<string[]> {
  const lines: string[] = [];
  for (const file of pictureFiles(pictures)) lines.push((await save([file]))[0] ?? '');
  return lines;
}
