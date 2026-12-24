// An attachment in a note is one line, Obsidian's embed: ![[file]], ![[file|300]], ![[file|300x200]], ![[file|alias]],
// ![[folder/file.pdf#page=2]]. It is a link (link.ts) with "!" in front, so its bars may be written \| as well (a
// line right under a table). A cropped picture has a hidden mark right after it (crop.ts), which is part of the
// reference: whatever takes the picture takes its mark. What a file name says about the file is in attach/embed.ts.

import { CROP_MARK, type Crop, cropMarkAt, writeCropMark } from './crop';
import { linkAt } from './link';

/** What an embed line says. Only the keys that are there are set. */
export interface Embed {
  /** The file as written: a name or a path, with a #page=2 or #heading part if it has one. */
  target: string;
  alias?: string;
  /** Pixels as shown; a height only goes with a width. */
  width?: number;
  height?: number;
  /** What is cut away (crop.ts). Then [width] and [height] are the WHOLE picture's, so Obsidian shows it unharmed. */
  crop?: Crop;
}

const SIZE = /^(\d+)(?:x(\d+))?$/;

/** The embed a whole line is, or null (other text on the line, a link without "!", an empty or open one). */
export function parseEmbedLine(line: string): Embed | null {
  const t = line.trim();
  if (t[0] !== '!') return null;
  const l = linkAt(t, 1, t.length);
  if (!l) return null;
  const { embed, end } = withMark(withWords(l.target.trim(), l.text), t, l.end);
  return end === t.length ? embed : null;
}

/** [e] with the crop mark that follows it at [at] of [s], if one does, and where the whole reference ends. */
function withMark(e: Embed, s: string, at: number): { embed: Embed; end: number } {
  const mark = cropMarkAt(s, at);
  // (The crop is the last key, so a read embed compares equal to one built by hand.)
  return mark ? { embed: { ...e, ...(mark.crop ? { crop: mark.crop } : undefined) }, end: mark.end } : { embed: e, end: at };
}

/** The embed of [target] with the words written beside it: "300", "300x200", "alias" or "alias|300x200". */
function withWords(target: string, text: string | undefined): Embed {
  if (text === undefined) return { target };
  const pieces = text.split('|');
  const size = SIZE.exec(pieces[pieces.length - 1].trim());
  const width = size ? Number(size[1]) : 0;
  if (width > 0) {
    pieces.pop();
    const height = Number(size![2] ?? 0);
    // Key order is the order writeEmbedLine uses, so a read embed compares equal to one built by hand.
    const alias = pieces.join('|').trim();
    return { target, ...(alias !== '' ? { alias } : {}), width, ...(height > 0 ? { height } : {}) };
  }
  const alias = pieces.join('|').trim();
  return alias !== '' ? { target, alias } : { target };
}

/** An attachment written in a line of text: where it starts and ends there, what it says, and how it is written. */
export interface EmbedAt { start: number; end: number; embed: Embed; form: 'wiki' | 'markdown' }

// ![alt](path), ![alt|300x200](path "title"), ![](<a path with spaces.png>): a path may hold one level of brackets.
const MARKDOWN = /^!\[([^[\]\n]*)\]\([ \t]*(?:<([^<>\n]+)>|((?:[^\s()<>]|\([^\s()]*\))+))(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)/;
/** An address of the web or of another app (https:, data:, //host): no file of the vault. */
const OUTSIDE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

function markdownEmbedAt(line: string, start: number): EmbedAt | null {
  const m = MARKDOWN.exec(line.slice(start));
  let target = (m?.[2] ?? m?.[3] ?? '').trim();
  if (!m || target === '' || OUTSIDE.test(target)) return null;
  try { target = decodeURIComponent(target); } catch { /* a bare "%" in the name: as written */ }
  return { start, end: start + m[0].length, embed: withWords(target, m[1] === '' ? undefined : m[1]), form: 'markdown' };
}

/**
 * The attachments written in [line], anywhere among its words, in order: Obsidian's ![[file|300x200]] and standard
 * Markdown's ![alt](path) to a file of the vault (a picture from the web is none).
 */
export function embedsIn(line: string): EmbedAt[] {
  const out: EmbedAt[] = [];
  for (let i = line.indexOf('!['); i >= 0; i = line.indexOf('![', i)) {
    const l = linkAt(line, i + 1);
    const found: EmbedAt | null = l ? { start: i, ...withMark(withWords(l.target.trim(), l.text), line, l.end), form: 'wiki' } : markdownEmbedAt(line, i);
    if (found) out.push(found);
    i = found?.end ?? i + 2;
  }
  return out;
}

/**
 * The line for [e]: ![[target|alias|WxH]] and its crop mark, the parts that are there. A size of 0 or less is left out, and so is an
 * alias that looks like a size ("300"): it would read back as a width, as Obsidian reads it.
 */
export function writeEmbedLine(e: Embed): string {
  let s = `![[${e.target}`;
  if (e.alias && !SIZE.test(e.alias.trim())) s += `|${e.alias}`;
  if (e.width !== undefined && e.width > 0) s += `|${e.width}${e.height !== undefined && e.height > 0 ? `x${e.height}` : ''}`;
  return `${s}]]${writeCropMark(e.crop)}`;
}

/** [text] with every ![[...]] written inside it (among other words) replaced by what [to] says of it. */
export function replaceEmbeds(text: string, to: (e: Embed) => string): string {
  let out = '';
  let from = 0;
  for (let i = text.indexOf('![['); i >= 0; i = text.indexOf('![[', i)) {
    const l = linkAt(text, i + 1);
    if (!l) { i++; continue; }
    const { embed, end } = withMark(withWords(l.target.trim(), l.text), text, l.end);
    out += text.slice(from, i) + to(embed);
    from = i = end;
  }
  return out + text.slice(from);
}

// One picture or file: ![[file...]] (Obsidian) or ![alt](url) (Markdown).
const PICTURE = String.raw`(?:!\[\[[^\]]+\]\](?:${CROP_MARK})?|!\[[^\]]*\]\([^)]*\))`;
const PICTURES_ONLY = new RegExp(String.raw`^\s*${PICTURE}(?:\s*${PICTURE})*\s*$`);

/** Is [line] only pictures or files, one or more (spaces between)? Such a line is no outline (note/parse.ts). */
export const picturesOnly = (line: string): boolean => PICTURES_ONLY.test(line);
