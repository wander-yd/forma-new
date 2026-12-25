// Is a line of a text the same card reworded, or another one? Asked where a line stands in the place of another: when two
// versions of a text are merged (store/linemerge.ts) and when what was kept for lines goes back to them (note/keep.ts).

/** What [line] says, without how far in it stands, its marker and its box: a card that was moved keeps it. '' when it has no words. */
export const said = (line: string): string => { const w = line.trim().replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''); return /[\p{L}\p{N}]/u.test(w) ? w : ''; };
/** The words of [line]; of Chinese, each character, also right after a number or a Latin word. */
const tokens = (line: string): string[] => said(line).toLowerCase().match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu) ?? [];

/** What [line] says, as reworded asks it: made once for a line that is asked about many times. */
export const wordsIn = (line: string): ReadonlySet<string> => new Set(tokens(line));

/**
 * Does [now] say most of what [was] said, or all of it and more, or less? Then it is the same card reworded, else another
 * one. [most]: only the first counts; asked of a line that is somewhere else now, where one shared word is too little.
 */
export function sameWords(a: ReadonlySet<string>, b: ReadonlySet<string>, most = false): boolean {
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both > 0 && ((!most && both === Math.min(a.size, b.size)) || both * 2 > Math.max(a.size, b.size));
}

export const reworded = (was: string, now: string): boolean => sameWords(wordsIn(was), wordsIn(now));
