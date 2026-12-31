// The numbers Nodes show when they came from a numbered list (decided 2026-12-23). The switch is on the parent
// (formaNumbers: true shows them, false is turned off by hand); the numbers are never part of a title and never
// saved: they are counted from the Nodes' order, the way "Back to note" would write them (write.ts), and take the
// same shape at each depth as in a note box (levels.ts).

import { RawTopic, attached, detachedOf } from '../xmind';
import { isPlainNumber, levelMark } from './levels';
import { NUMBERS_KEY, ORDERED, Style, markFor, srcOf } from './source';
import { childLines } from './write';

/** Was [t] read from a numbered line ("1.", "a)", "ii.")? */
const fromNumberedLine = (t: RawTopic): boolean => ORDERED.has(srcOf(t)?.style as Style);

/**
 * A note just became Nodes ([tops] and everything under them): every parent of a numbered line shows numbers,
 * unless the switch was already set (turned off before, and kept through "Back to note").
 */
export function markNumbered(tops: RawTopic[]): void {
  for (const t of tops) {
    if (t[NUMBERS_KEY] === undefined && attached(t).some(fromNumberedLine)) t[NUMBERS_KEY] = true;
    markNumbered(attached(t));
  }
}

/**
 * Before [tops] are written as text that is read again (Turn into Markdown file): a parent of numbered lines that shows
 * no numbers (made before Forma showed them) has the switch set off, so reading the lines again does not set it on.
 */
export function holdNumbersOff(tops: RawTopic[]): void {
  for (const t of tops) {
    if (t[NUMBERS_KEY] === undefined && attached(t).some(fromNumberedLine)) t[NUMBERS_KEY] = false;
    holdNumbersOff(attached(t));
  }
}

/** Has the menu of [t] "Show numbers": it has children, and they are numbered or were before. */
export function canShowNumbers(t: RawTopic | null): t is RawTopic {
  return !!t && attached(t).length > 0 && (t[NUMBERS_KEY] !== undefined || attached(t).some(fromNumberedLine));
}

export const showsNumbers = (t: RawTopic): boolean => t[NUMBERS_KEY] === true;

/** "Show numbers" on or off; false if nothing changes. Off is remembered, not forgotten. */
export function setNumbers(t: RawTopic, on: boolean): boolean {
  if (t[NUMBERS_KEY] === on) return false;
  t[NUMBERS_KEY] = on;
  return true;
}

/** The marker as drawn for number [n]: a plain "1." takes the shape of its depth, a typed "a)" or "(i)" keeps its own. */
function label(style: Style, head: string, n: number, depth: number): string {
  const m = /^(\(?)(?:\d+|[a-zA-Z]+)([.)])/.exec(head.trim());
  if (style === 'num' && (!m || isPlainNumber(m[0]))) return levelMark(n, depth);
  return m ? `${m[1]}${markFor(n, style)}${m[2]}` : `${markFor(n, style)}.`;
}

/** The number each Node under [root] shows, by its id (Nodes with none are not in it). */
export function numberLabels(root: RawTopic): Map<string, string> {
  const out = new Map<string, string>();
  // [depth]: how many list items the children of [t] stand inside.
  const walk = (t: RawTopic, depth: number): void => {
    const kids = attached(t);
    const lines = showsNumbers(t) ? childLines(t, true) : null;
    // With no line of its own, a Node is written as a list item, unless its siblings are all headings or paragraphs.
    const prose = kids.some((k) => srcOf(k) && !srcOf(k)!.style) && !kids.some((k) => srcOf(k)?.style);
    kids.forEach((k, i) => {
      const line = lines?.[i];
      if (line && line.n !== null) out.set(k.id, label(line.style!, line.head, line.n, depth));
      const own = srcOf(k);
      const item = line ? line.style !== undefined : own ? own.style !== undefined : !prose;
      walk(k, item ? depth + 1 : 0);
    });
    for (const [list, kids] of Object.entries(t.children ?? {})) {
      if (list !== 'attached' && list !== 'detached' && Array.isArray(kids)) for (const k of kids as RawTopic[]) walk(k, 0);
    }
    for (const k of detachedOf(t)) walk(k, 0);
  };
  walk(root, 0);
  return out;
}
