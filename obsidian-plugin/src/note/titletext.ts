// A Node's title drawn with the formatting its line had in the note: **bold**, *italic*, ~~strike~~, ==highlight==,
// underline, `code`, links and the check box of a to-do. The file keeps the line as typed (source.ts), so Back to note
// gives the same text; this only says what the map draws. Pure: no page (titlehtml.ts makes what is drawn of it).

import { RawTopic } from '../xmind';
import { fileKind } from '../attach/embed';
import { isAttachment } from '../attach/inuse';
import { markedEmbed } from '../attach/crop';
import { boxOf } from './checkbox';
import { Run, inlineText, readInline } from './markdown';
import { srcOf } from './source';
import { type Embed, embedsIn, writeEmbedLine } from './syntax/embed';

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

/** One piece of a title line that holds pictures: the words before or between them, or a picture. */
export type TitlePiece = { text: string } | { picture: Embed };

/** A picture written in a title line: where its `![[...]]` starts and ends in the line, and what it says. */
export interface TitlePictureAt { start: number; end: number; embed: Embed }

/** Does a title show [target] as a picture or a file card? Not a note (![[Plan]]), nor a name with an ending that is no known file's. */
export const isTitleFile = (target: string): boolean => isAttachment(target.split('#')[0]);

/** The attachments a title line shows, with where each is written. */
export const shownIn = (line: string): TitlePictureAt[] => titleEmbedsIn(line, isTitleFile);

/** A character that stands for an embed while the words around it are read: one that is not in [line]. */
export function standIn(line: string): string {
  let c = 0xe000;
  while (line.includes(String.fromCharCode(c))) c++;
  return String.fromCharCode(c);
}

/** [line] with each of [at] replaced by [mark]. */
export function marked(line: string, at: readonly TitlePictureAt[], mark: string): string {
  let out = '', from = 0;
  for (const e of at) { out += line.slice(from, e.start) + mark; from = e.end; }
  return out + line.slice(from);
}

/**
 * The ![[...]] of a title line that [show] takes, in order, with where each is written: anywhere among the words, but not
 * in `code` or after a backslash (those are what was typed). Nothing for a row of a table.
 */
export function titleEmbedsIn(line: string, show: (target: string) => boolean): TitlePictureAt[] {
  if (!line.includes('![[') || line.trimStart().startsWith('|')) return [];
  // (A picture in standard Markdown, ![alt](path), is still words, in a title as in a note box: embedded-markdown.md, EM3.)
  const found = embedsIn(line).filter((e) => e.form === 'wiki' && show(e.embed.target));
  if (found.length === 0 || !/[`\\]/.test(line)) return found;
  const mark = standIn(line);
  const typed = readInline(marked(line, found, mark)).flatMap((r) => Array.from(r.text).filter((c) => c === mark).map(() => !!r.marks?.includes('code')));
  const escaped = (at: number): boolean => { let n = 0; while (line[at - 1 - n] === '\\') n++; return n % 2 === 1; };
  return found.filter((e, i) => !typed[i] && !escaped(e.start));
}

/** The words of [line] around the embeds [at] (one more than there are embeds), formatted: a mark may go across an embed. */
export function runsAround(line: string, at: readonly TitlePictureAt[]): Run[][] {
  const mark = standIn(line), out: Run[][] = [[]];
  for (const r of readInline(marked(line, at, mark))) {
    r.text.split(mark).forEach((text, i) => {
      if (i > 0) out.push([]);
      if (text === '') return;
      // An address typed right before an embed ends there.
      const { href, ...words } = r, cut = href?.indexOf(mark) ?? -1;
      out[out.length - 1].push({ ...words, text, ...(href === undefined || (cut >= 0 && i > 0) ? {} : { href: cut < 0 ? href : href.slice(0, cut) }) });
    });
  }
  if (out.length === at.length + 1) return out;
  // An embed in a place that is not shown (the address of a link): each piece of words on its own.
  return [...at.map((e, i) => line.slice(i === 0 ? 0 : at[i - 1].end, e.start)), line.slice(at[at.length - 1].end)].map((x) => readInline(x));
}

/** The pictures of a title line (an image embed, anywhere in the words), in order, with where each is written. */
const picturesIn = (line: string): TitlePictureAt[] => titleEmbedsIn(line, (t) => fileKind(t) === 'image');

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

/** Picture number [index] of the title (the order the layout draws them in) as its line says it, or null. */
export function titlePictureEmbed(title: string, index: number): Embed | null {
  let n = 0;
  for (const line of title.split('\n')) {
    for (const p of picturesIn(line)) if (n++ === index) return p.embed;
  }
  return null;
}

/**
 * The title with picture number [index] written as [next], or taken out ([next] null): then the spaces it stood between
 * become one, and a line it was alone on goes. Everything else stays as it was written.
 */
export function setTitlePicture(title: string, index: number, next: Embed | null): string {
  let n = 0;
  const out: string[] = [];
  for (const line of title.split('\n')) {
    let done = line, gone = false;
    for (const p of picturesIn(line)) {
      if (n++ !== index) continue;
      let before = line.slice(0, p.start), after = line.slice(p.end);
      if (next) done = before + writeEmbedLine(next) + after;
      else {
        if (/\s$/.test(before) && /^\s/.test(after)) after = after.replace(/^\s+/, '');
        if (!after) before = before.trimEnd(); // no space is left at an end of the line
        if (!before) after = after.trimStart();
        done = before + after;
        if (done.trim() === '') gone = true;
      }
    }
    if (!gone) out.push(done);
  }
  return out.join('\n');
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
      // [size] is the size shown; a cropped picture's line says the whole picture's.
      const e = { ...p.embed, width: size.w, height: size.h }, crop = p.embed.crop;
      out += line.slice(from, p.start) + writeEmbedLine(crop ? markedEmbed({ ...e, crop: undefined }, crop) : e);
      from = p.end;
    }
    return out + line.slice(from);
  }).join('\n');
}
