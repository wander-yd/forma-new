// A Node's title drawn with the formatting its line had in the note: **bold**, *italic*, ~~strike~~, ==highlight==,
// underline, `code`, links and the check box of a to-do. The file keeps the line as typed (source.ts), so Back to note
// gives the same text; this only says what the map draws. Pure: no page, no canvas (space/measure.ts places the pieces).

import { RawTopic } from '../xmind';
import { fileKind } from '../attach/embed';
import { boxOf } from './checkbox';
import { Run, inlineText, readInline } from './markdown';
import { srcOf } from './source';
import { type Embed, parseEmbedLine, writeEmbedLine } from './syntax/embed';
import { linkAt } from './syntax/link';

/** A to-do's box: open `- [ ]`, WIP `- [/]` or done `- [x]`. */
export type Check = 'open' | 'wip' | 'done';

/** The glyph drawn before a to-do's words. */
export const CHECK_GLYPH: Record<Check, string> = { open: '☐', wip: '◪', done: '☑' };

/**
 * The check box of the line a Node was read from. The box is no part of the title (parse.ts keeps it with the line's
 * marker), so a Node made in the map has none, and one whose title is edited keeps it.
 */
export function checkOf(t: RawTopic): Check | undefined {
  const box = boxOf(srcOf(t)?.head ?? '');
  return box === null ? undefined : box === 'backlog' ? 'open' : box;
}

/**
 * One line of a title as pieces of formatted text, or null when it draws as it is typed (no marks, no links, nothing
 * escaped). A row of a table written in a title (starting with a bar) is no inline text.
 */
export function titleRuns(line: string): Run[] | null {
  if (line.trimStart().startsWith('|')) return null;
  const runs = readInline(line);
  const plain = runs.length <= 1 && !runs[0]?.marks?.length && runs[0]?.href === undefined && inlineText(runs) === line;
  return plain ? null : runs;
}

/** The pieces of [runs] from character [from] to [to] of their text. */
function slice(runs: Run[], from: number, to: number): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const r of runs) {
    const a = Math.max(from, at);
    const b = Math.min(to, at + r.text.length);
    if (a < b) out.push({ ...r, text: r.text.slice(a - at, b - at) });
    at += r.text.length;
  }
  return out;
}

/**
 * [runs] split into the [lines] that wrap.ts made of their text: each line takes its pieces. The lines are the text
 * in order with only spaces left out between them, so each is found after the one before.
 */
export function lineRuns(runs: Run[], lines: string[]): Run[][] {
  const plain = inlineText(runs);
  let at = 0;
  return lines.map((line) => {
    const from = line === '' ? at : plain.indexOf(line, at);
    const start = from < 0 ? at : from;
    at = start + line.length;
    return slice(runs, start, at);
  });
}

/** One piece of a title line that holds pictures: the words before or between them, or a picture. */
export type TitlePiece = { text: string } | { picture: Embed };

/** A picture written in a title line: where its `![[...]]` starts and ends in the line, and what it says. */
export interface TitlePictureAt { start: number; end: number; embed: Embed }

/** The pictures of a title line (an image embed, anywhere in the words), in order, with where each is written. Nothing for a table row. */
function picturesIn(line: string): TitlePictureAt[] {
  const out: TitlePictureAt[] = [];
  if (line.trimStart().startsWith('|') || !line.includes('![[')) return out;
  let at = 0;
  for (;;) {
    const i = line.indexOf('![[', at);
    if (i < 0) break;
    const l = linkAt(line, i + 1);
    const e = l ? parseEmbedLine(line.slice(i, l.end)) : null;
    if (!l || !e || fileKind(e.target) !== 'image') { at = i + 3; continue; }
    out.push({ start: i, end: l.end, embed: e });
    at = l.end;
  }
  return out;
}

/**
 * A title line cut at its pictures (an image embed, ![[pic.png|300x90]], anywhere in the words), in order, or null when
 * it holds none (it draws as before). Only pictures count: a note or another file written as an embed stays text, and
 * so does a row of a table written in a title. The words are kept as they are (spaces too); empty ones are left out.
 */
export function titlePieces(line: string): TitlePiece[] | null {
  const found = picturesIn(line);
  if (found.length === 0) return null;
  const out: TitlePiece[] = [];
  let from = 0;
  for (const p of found) {
    if (p.start > from) out.push({ text: line.slice(from, p.start) });
    out.push({ picture: p.embed });
    from = p.end;
  }
  if (from < line.length) out.push({ text: line.slice(from) });
  return out;
}

/** How many pictures a whole title draws (the layout numbers them in this order, line by line: Box.pictures). */
export function titlePictureCount(title: string): number {
  return title.split('\n').reduce((n, line) => n + picturesIn(line).length, 0);
}

/**
 * The title with some of its pictures written at a new size: [sizes] maps a picture's number (the order the layout
 * draws them in) to its width and height. Everything else, the words and the other pictures, stays as it was written;
 * a picture keeps its file and alias. The same title comes back when nothing changes.
 */
export function resizeTitlePictures(title: string, sizes: ReadonlyMap<number, { w: number; h: number }>): string {
  let n = 0;
  return title.split('\n').map((line) => {
    let out = '', from = 0;
    for (const p of picturesIn(line)) {
      const size = sizes.get(n++);
      if (!size) continue;
      out += line.slice(from, p.start) + writeEmbedLine({ ...p.embed, width: size.w, height: size.h });
      from = p.end;
    }
    return out + line.slice(from);
  }).join('\n');
}
