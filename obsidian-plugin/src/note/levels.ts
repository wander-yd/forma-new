// How a numbered list shows its number at each depth, like OneNote: 1. a. i. 1) a) i) One. First.
// (eight levels, then the pattern starts again). It is only how the note looks: the Markdown keeps the number as
// typed ("1."), so nothing is rewritten and the text in the file is the same. A list typed with letters, roman
// numerals or "1)" keeps that shape: the author chose it.

import { alpha, roman } from './source';

const CARDINAL = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];
const ORDINAL = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh',
  'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth'];

/** The number [n] (1 and up) as the list level [depth] (0 and up) shows it: "1.", "b.", "iii.", "2)", "Two.", "Third.". */
export function levelMark(n: number, depth: number): string {
  if (n < 1) return `${n}.`;
  switch (depth % 8) {
    case 0: return `${n}.`;
    case 1: return `${alpha(n)}.`;
    case 2: return `${roman(n)}.`;
    case 3: return `${n})`;
    case 4: return `${alpha(n)})`;
    case 5: return `${roman(n)})`;
    case 6: return `${CARDINAL[n] ?? n}.`; // One. Two. Three.
    default: return `${ORDINAL[n] ?? n}.`; // First. Second. Third.
  }
}

/** Is [head] (a marker as typed, e.g. "1.") the plain "number and a dot" that takes the level's shape? */
export const isPlainNumber = (head: string): boolean => /^\d+\.$/.test(head.trim());
