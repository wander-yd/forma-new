// A Node's title drawn with the formatting its line had in the note: **bold**, *italic*, ~~strike~~, ==highlight==,
// underline, `code`, links and the check box of a to-do. The file keeps the line as typed (source.ts), so Back to note
// gives the same text; this only says what the map draws. Pure: no page, no canvas (space/measure.ts places the pieces).

import { RawTopic } from '../xmind';
import { Run, inlineText, readInline } from './markdown';
import { srcOf } from './source';

/** A to-do's box: open `- [ ]` or done `- [x]`. */
export type Check = 'open' | 'done';

/** The glyph drawn before a to-do's words. */
export const CHECK_GLYPH: Record<Check, string> = { open: '☐', done: '☑' };

/**
 * The check box of the line a Node was read from. The box is no part of the title (parse.ts keeps it with the line's
 * marker), so a Node made in the map has none, and one whose title is edited keeps it.
 */
export function checkOf(t: RawTopic): Check | undefined {
  const m = /\[([ xX])\]\s*$/.exec(srcOf(t)?.head ?? '');
  return m ? (m[1] === ' ' ? 'open' : 'done') : undefined;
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
