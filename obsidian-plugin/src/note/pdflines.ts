// The PDFs written in a note or a Node's title, and writing one of their lines again (docs/design/read-pdf.md, step R4):
// Show pages, Show as card and Start at this page on a PDF in a note box or a Node. The same PDF may be there twice, so
// one is told by its file and its number among that file's, counted in the order they are drawn. Plain functions.

import { fileOfTarget, isPdf } from '../attach/pdfline';
import { blockStarts } from './linemarks';
import { readMarkdown } from './markdown';
import { type Embed, type EmbedAt, embedsIn, writeEmbedLine } from './syntax/embed';
import { escapeRowBars } from './syntax/table';
import { shownIn } from './titletext';

/**
 * How [text] is drawn: 'note' as a note box draws it (a PDF is one only on a line of its own), 'title' as a Node's title
 * (one written among words stands on a row of its own too).
 */
export type PdfText = 'note' | 'title';

export interface PdfLine { embed: Embed; /** The line it is in, from 0, and where in that line it is written. */ row: number; start: number; end: number; /** Right under a table, where a bar in a line would make it a row of the table. */ underTable: boolean }

/** The PDFs [text] shows, in the order they are drawn. */
export function pdfLines(text: string, how: PdfText): PdfLine[] {
  if (!text.includes('![')) return [];
  const rows = text.split('\n');
  const line = (row: number, at: Pick<EmbedAt, 'embed' | 'start' | 'end'>, underTable = false): PdfLine => ({ embed: at.embed, row, start: at.start, end: at.end, underTable });
  if (how === 'title') return rows.flatMap((r, row) => shownIn(r).filter((e) => isPdf(e.embed.target)).map((e) => line(row, e)));
  const { blocks } = readMarkdown(text), starts = blockStarts(text);
  return blocks.flatMap((b, i) => {
    if (b.type !== 'embed' || !isPdf(b.target)) return [];
    const row = starts[i], at = embedsIn(rows[row] ?? '')[0];
    return at ? [line(row, at, blocks[i - 1]?.type === 'table')] : [];
  });
}

/** The [nth] (from 0) of [file]'s PDFs in [text], or null. */
export function pdfLine(text: string, how: PdfText, file: string, nth: number): PdfLine | null {
  return pdfLines(text, how).filter((l) => fileOfTarget(l.embed.target) === file)[nth] ?? null;
}

/** [text] with that PDF written as [make] says, the rest as it is; null when it is not there or nothing changes. */
export function withPdfLine(text: string, how: PdfText, file: string, nth: number, make: (e: Embed) => Embed): string | null {
  const at = pdfLine(text, how, file, nth);
  if (!at) return null;
  const rows = text.split('\n'), row = rows[at.row];
  const was = row.slice(at.start, at.end);
  let now = row.slice(0, at.start) + writeEmbedLine(make(at.embed)) + row.slice(at.end);
  if (at.underTable || was.includes('\\|')) now = escapeRowBars(now);
  if (now === row) return null;
  rows[at.row] = now;
  return rows.join('\n');
}
