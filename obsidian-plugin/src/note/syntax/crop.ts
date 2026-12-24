// The crop of a picture in a note's text (docs/design/picture-tools.md §6): a hidden comment right after the embed,
// ![[pic.png|400x200]]<!--crop:l,t,r,b-->. It comes AFTER the picture: a line that starts with "<!--" is HTML to
// Markdown, and Obsidian would not show the picture. Plain strings only.

/** How much of the picture is cut away on each side, as a fraction of the whole picture (0 to 1). The file is never changed. */
export interface Crop { l: number; t: number; r: number; b: number }
export const NO_CROP: Crop = { l: 0, t: 0, r: 0, b: 0 };

export const isCropped = (c: Crop): boolean => c.l > 0 || c.t > 0 || c.r > 0 || c.b > 0;

const fraction = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1;

/** [c] when it is a crop that leaves something to show, else null (damaged: a side below 0, or nothing left). */
export function validCrop(c: unknown): Crop | null {
  if (!c || typeof c !== 'object') return null;
  const { l, t, r, b } = c as Partial<Crop>;
  return fraction(l) && fraction(t) && fraction(r) && fraction(b) && l + r < 1 && t + b < 1 ? { l, t, r, b } : null;
}

const NUMBER = String.raw`(\d+(?:\.\d+)?|\.\d+)`;
/** The mark as written, for a pattern that has to step over one (embed.ts). */
export const CROP_MARK = String.raw`<!--crop:${NUMBER},${NUMBER},${NUMBER},${NUMBER}-->`;
const AT = new RegExp(CROP_MARK, 'y');

/**
 * The mark that starts at [i] of [s]: what it cuts (none when it cuts nothing) and where it ends. Null when there is no
 * mark there, or a damaged one, which then stays words of the line.
 */
export function cropMarkAt(s: string, i: number): { crop?: Crop; end: number } | null {
  AT.lastIndex = i;
  const m = AT.exec(s);
  if (!m) return null;
  const crop = validCrop({ l: Number(m[1]), t: Number(m[2]), r: Number(m[3]), b: Number(m[4]) });
  return crop ? { ...(isCropped(crop) ? { crop } : undefined), end: AT.lastIndex } : null;
}

/** The mark for [c]; nothing when nothing is cut. */
export const writeCropMark = (c: Crop | undefined): string => (c && isCropped(c) ? `<!--crop:${c.l},${c.t},${c.r},${c.b}-->` : '');

const BEHIND = new RegExp(String.raw`(!\[\[[^\]\n]*\]\])` + CROP_MARK, 'g');
/** [text] without the marks behind its pictures: words for other apps (share.ts). */
export const stripCropMarks = (text: string): string => text.replace(BEHIND, '$1');
