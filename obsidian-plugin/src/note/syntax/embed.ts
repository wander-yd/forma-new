// An attachment in a note is one line, Obsidian's embed: ![[file]], ![[file|300]], ![[file|300x200]], ![[file|alias]],
// ![[folder/file.pdf#page=2]]. It is a link (link.ts) with "!" in front, so its bars may be written \| as well (a
// line right under a table). What a file name says about the file is in attach/embed.ts.

import { linkAt } from './link';

/** What an embed line says. Only the keys that are there are set. */
export interface Embed {
  /** The file as written: a name or a path, with a #page=2 or #heading part if it has one. */
  target: string;
  alias?: string;
  /** Pixels as shown; a height only goes with a width. */
  width?: number;
  height?: number;
}

const SIZE = /^(\d+)(?:x(\d+))?$/;

/** The embed a whole line is, or null (other text on the line, a link without "!", an empty or open one). */
export function parseEmbedLine(line: string): Embed | null {
  const t = line.trim();
  if (t[0] !== '!') return null;
  const l = linkAt(t, 1, t.length);
  if (!l || l.end !== t.length) return null;
  const target = l.target.trim();
  const out: Embed = { target };
  if (l.text === undefined) return out;
  const pieces = l.text.split('|');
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
  return alias !== '' ? { target, alias } : out;
}

/**
 * The line for [e]: ![[target|alias|WxH]], the parts that are there. A size of 0 or less is left out, and so is an
 * alias that looks like a size ("300"): it would read back as a width, as Obsidian reads it.
 */
export function writeEmbedLine(e: Embed): string {
  let s = `![[${e.target}`;
  if (e.alias && !SIZE.test(e.alias.trim())) s += `|${e.alias}`;
  if (e.width !== undefined && e.width > 0) s += `|${e.width}${e.height !== undefined && e.height > 0 ? `x${e.height}` : ''}`;
  return `${s}]]`;
}

/** [text] with every ![[...]] written inside it (among other words) replaced by what [to] says of it. */
export function replaceEmbeds(text: string, to: (e: Embed) => string): string {
  let out = '';
  let from = 0;
  for (let i = text.indexOf('![['); i >= 0; i = text.indexOf('![[', i)) {
    const l = linkAt(text, i + 1);
    const e = l && parseEmbedLine(text.slice(i, l.end));
    if (!l || !e) { i++; continue; }
    out += text.slice(from, i) + to(e);
    from = i = l.end;
  }
  return out + text.slice(from);
}

// One picture or file: ![[file...]] (Obsidian) or ![alt](url) (Markdown).
const PICTURE = String.raw`(?:!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]*\))`;
const PICTURES_ONLY = new RegExp(String.raw`^\s*${PICTURE}(?:\s*${PICTURE})*\s*$`);

/** Is [line] only pictures or files, one or more (spaces between)? Such a line is no outline (note/parse.ts). */
export const picturesOnly = (line: string): boolean => PICTURES_ONLY.test(line);
