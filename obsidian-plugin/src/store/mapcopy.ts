// Small helpers of the saving code: the parts of a path, and whether two maps (or two files' bytes) are the same.
// Calculations only.

import type { RawSheet, XmindDoc } from '../xmind';
import { canon } from './merge';

export const extOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();
/** The same bytes? A plain loop: Array.every is about eight times slower on a 50 KB file. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  const n = a.length;
  if (n !== b.length) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}
/** A size in words, for the speed report. */
export const kb = (n: number): string => `${(n / 1024).toFixed(0)} KB`;
export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** The same map: the same sheets (whatever order keys were written in) and the same other files (the sheets' own file and forma.json aside). */
export function sameDoc(a: XmindDoc, b: XmindDoc): boolean {
  if (canon(a.sheets) !== canon(b.sheets)) return false;
  const names = new Set([...Object.keys(a.entries), ...Object.keys(b.entries)]);
  names.delete('forma.json');
  names.delete('content.json');
  for (const n of names) {
    const x = a.entries[n], y = b.entries[n];
    if (!x || !y || !sameBytes(x, y)) return false;
  }
  return true;
}

/** The id of the central Node of the first sheet (null when there is none). */
export const rootIdOf = (doc: XmindDoc): string | null => doc.sheets[0]?.rootTopic?.id ?? null;

export const copySheets = (sheets: RawSheet[]): RawSheet[] => JSON.parse(JSON.stringify(sheets)) as RawSheet[];
/** A copy of [doc] that edits to the map do not reach. */
export const copyDoc = (doc: XmindDoc): XmindDoc => ({ sheets: copySheets(doc.sheets), entries: { ...doc.entries } });
