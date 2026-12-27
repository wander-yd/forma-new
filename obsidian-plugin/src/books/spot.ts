// A place in a book that a link names (docs/design/read-books.md §3, §6): "Book.epub#chapter=OPS/c3.xhtml&at=0.42".
// [at] is how far in the chapter's words the quoted words begin (quote.ts), so it means the same at every window size.
// Only calculates.

import type { MarkColour } from './marks';

export interface BookSpot {
  /** The chapter's path in the zip. */
  chapter: string;
  /** 0 to 1. */
  at: number;
}

/** Words taken from a book. */
export interface BookQuote extends BookSpot {
  /** A line a paragraph. */
  lines: string[];
  /** The book's title and the chapter's name; either can be ''. */
  title: string;
  name: string;
}

/** A highlight as it goes to a space (marksout.ts). */
export interface MarkQuote {
  /** A line a paragraph. */
  lines: string[];
  colour: MarkColour;
  /** What the person wrote about it; '' when nothing. */
  note: string;
  title: string;
  name: string;
  /** Where a link leads; null when the words are not found in this copy of the book. */
  spot: BookSpot | null;
}

/** The highlights of a book, under the names of their chapters ('' when a chapter has none). */
export interface MarkedQuotes {
  title: string;
  groups: { name: string; marks: MarkQuote[] }[];
}

/** What a drag of words out of a book carries besides its plain text: the same text (mapview/quotedrop.ts). */
export const QUOTE_TYPE = 'application/x-forma-quote';

const MARK = '#chapter=';
/** What would end the link, or be read as something else in it. */
const UNSAFE = /[%[\]|#&^\\\n\r]/g;
const coded = (c: string): string => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`;
const decoded = (s: string): string => s.replace(/(?:%[0-9a-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch { return run; } });

/** What follows the file's name in a link to [spot]. */
export const spotPart = (spot: BookSpot): string => `${MARK}${spot.chapter.replace(UNSAFE, coded)}&at=${Number(spot.at.toFixed(6))}`;

/** A link's target taken apart: the file, and the place in it (null: none named). Also reads "#chapter=…" alone. */
export function parseSpot(link: string): { file: string; spot: BookSpot | null } {
  const i = link.indexOf(MARK);
  const m = i < 0 ? null : /^#chapter=([^&]+)(?:&at=(\d*\.?\d+))?$/.exec(link.slice(i).trim());
  if (!m) return { file: link, spot: null };
  return { file: link.slice(0, i).trim(), spot: { chapter: decoded(m[1]), at: Math.min(1, Number(m[2] ?? 0)) } };
}

/** The book or Word file [link] names, by [resolve] (a link's name to the vault's path), and the place in it; null when it is neither, or not there. */
export function bookLink(link: string, resolve: (name: string) => string | null): { path: string; spot: BookSpot | null } | null {
  const { file, spot } = parseSpot(link);
  if (!/\.(?:epub|docx)$/i.test(file)) return null;
  // (A name with "#" or "[" is in an ordinary Markdown link, which still writes some of it as %23.)
  const path = resolve(file) ?? (spot && file.includes('%') ? resolve(decoded(file)) : null);
  return path === null ? null : { path, spot };
}
