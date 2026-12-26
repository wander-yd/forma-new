// How far a book is read, counted as Reading Log counts it (github.com/wander-yd/reading, src/progress.ts and src/epub.ts
// at 14088af), so that Forma and the log say the same number (the phone counts in its own way): by characters, without
// the thanks and sources after the last chapter. What it counts must stay the same to the character; how it is written
// differs, because a book can be made so that the log's patterns take forever.

/** A file in the reading order. */
export interface Chapter {
  /** Its path in the zip: what progress files call href. */
  path: string;
  /** Its place in the reading order from 1, files that are missing in the zip counted too (KOReader's number). */
  spine: number;
  /** false for what is not read in passing, such as notes that pop up. */
  linear: boolean;
  chars: number;
  /** As the log reads it (epub.ts has the name to show). */
  heading: string;
}

/** A place in a book: a chapter (its index), and how far in it, from 0 to 1. */
export interface Place { chapter: number; at: number }

const BACK_MATTER = [
  /^(致\s*[謝谢]|鳴謝|鸣谢|參考(文獻|書目|資料)|参考(文献|书目|资料)|註\s*釋|注\s*释|註解|注解|尾註|尾注|附錄|附录|版權|版权|索引)/,
  /^(acknowledge?ments?|references|bibliography|(end|foot)?notes|index|glossary|about the authors?|also by\b.*|copyright|appendix\b.*|appendices)\s*[:：]?$/i,
];
const NUMBERED = /^(第\s*[0-9一二三四五六七八九十百零〇兩两]+\s*[章回節节部卷]|chapter\s+\S+|\d{1,3}([\s.、:：]|$))/i;
/** What comes after the book itself is only looked for after this much of it. */
const EARLIEST = 0.4;

/** The first chapter that is no longer the book itself, or how many there are. */
export function bodyEnd(chapters: Chapter[]): number {
  const total = chapters.reduce((sum, c) => sum + c.chars, 0);
  let numbered = -1, before = 0;
  chapters.forEach((c, i) => { if (NUMBERED.test(c.heading)) numbered = i; });
  for (let i = 0; i < chapters.length; i++) {
    if (i > numbered && before >= total * EARLIEST && BACK_MATTER.some((p) => p.test(chapters[i].heading))) return i;
    before += chapters[i].chars;
  }
  return chapters.length;
}

const sizeOf = (c: Chapter): number => (c.linear ? c.chars : 0);
const within = (n: number): number => Math.min(1, Math.max(0, n));

/** How much of the book is read at [place], from 0 to 1; null when the book has no words to count. */
export function readTo(chapters: Chapter[], place: Place): number | null {
  if (!chapters[place.chapter] || chapters.every((c) => c.chars === 0)) return null;
  const end = bodyEnd(chapters);
  if (place.chapter >= end) return 1;
  const total = chapters.slice(0, end).reduce((sum, c) => sum + sizeOf(c), 0);
  if (total === 0) return null;
  const read = chapters.slice(0, place.chapter).reduce((sum, c) => sum + sizeOf(c), 0) + sizeOf(chapters[place.chapter]) * within(place.at);
  return Math.min(1, read / total);
}

/** The number that is shown and written: 0 to 100. */
export function percentAt(chapters: Chapter[], place: Place): number | null {
  const read = readTo(chapters, place);
  return read === null ? null : Math.round(read * 100);
}

/** Characters for each picture that a book of pictures may have beside them. */
const CAPTION = 200;

/** The chapter a book ends with: after its last page only thanks, sources and a closing picture come. -1 when nothing is read in passing. */
export function lastChapter(chapters: Chapter[]): number {
  const read = chapters.map((c, i) => ({ c, i })).filter((x) => x.c.linear), pictures = read.filter((x) => x.c.chars === 0);
  const end = bodyEnd(chapters), words = read.filter((x) => x.c.chars > 0 && x.i < end), last = words[words.length - 1]?.i ?? -1;
  // (A book of pictures, with a page of words here and there, does not end before the last of them. A novel with a plate
  // before each chapter is none.)
  const comic = pictures.length > read.length / 2 && read.reduce((sum, x) => sum + x.c.chars, 0) < pictures.length * CAPTION;
  return comic ? Math.max(last, pictures[pictures.length - 1].i) : last;
}

/** Whether the last page of [chapter] is an end of the book: its last chapter, or a closing picture after it. */
export const endsWith = (chapters: Chapter[], chapter: number): boolean =>
  !!chapters[chapter]?.linear && (chapter === lastChapter(chapters) || (chapter > lastChapter(chapters) && chapter < bodyEnd(chapters)));

/** The place where [read] (0 to 1) of the book is read. */
export function placeAt(chapters: Chapter[], read: number): Place {
  const end = bodyEnd(chapters);
  const total = chapters.slice(0, end).reduce((sum, c) => sum + sizeOf(c), 0);
  let left = within(read) * total, last = 0;
  for (let i = 0; i < end; i++) {
    const size = sizeOf(chapters[i]);
    if (size === 0) continue;
    if (left < size) return { chapter: i, at: left / size };
    left -= size;
    last = i;
  }
  return { chapter: last, at: total === 0 ? 0 : 1 };
}

// ---------------------------------------------------------------- counting

/** [text] without what [start] opens and [stop] closes. One that is never closed stays. */
function without(text: string, start: string, stop: string): string {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const open = text.indexOf(start, from), close = open < 0 ? -1 : text.indexOf(stop, open + start.length);
    if (close < 0) break; // (when this one is not closed, no later one is)
    out.push(text.slice(from, open));
    from = close + stop.length;
  }
  return out.length === 0 ? text : out.join('') + text.slice(from);
}

/** [text] without its elements [tags], and what is in them. One that is never closed stays. */
function withoutElements(text: string, tags: string[]): string {
  const out: string[] = [], open = new RegExp(`<(${tags.join('|')})\\b`, 'gi');
  const ends = new Map(tags.map((t) => [t, new RegExp(`</${t}>`, 'gi')]));
  let from = 0;
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const tag = m[1].toLowerCase(), end = ends.get(tag);
    if (!end) continue; // no end was found for one before it, so there is none for this one
    end.lastIndex = open.lastIndex;
    if (!end.test(text)) { ends.delete(tag); continue; }
    out.push(text.slice(from, m.index));
    from = open.lastIndex = end.lastIndex;
  }
  return out.length === 0 ? text : out.join('') + text.slice(from);
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const withoutComments = (html: string): string => without(html, '<!--', '-->');
/** The text of a file as the log reads it: always as UTF-8, also when the book says it is something else. */
export const asLogged = (b: Uint8Array): string => utf8.decode(b);
const utf8 = new TextDecoder();
/** The words of [html] as the log sees them: for counting and comparing, not to show (it writes ? for a character whose name it does not know). */
export function countedText(html: string): string {
  return without(withoutElements(withoutComments(html), ['head', 'script', 'style']), '<', '>').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? '?';
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  }).replace(/\s+/g, ' ').trim();
}

/** What is in the first h1, h2 or h3 of [html], as it is written; '' when there is none. */
export function headingMarkup(html: string): string {
  const open = /<h[1-3]\b/i.exec(html), from = open ? html.indexOf('>', open.index) : -1;
  if (from < 0) return '';
  const close = /<\/h[1-3]>/gi;
  close.lastIndex = from + 1;
  const m = close.exec(html);
  return m ? html.slice(from + 1, m.index) : '';
}
