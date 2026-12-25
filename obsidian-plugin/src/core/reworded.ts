// Is a line of a text the same card reworded, or another one? Asked where a line stands in the place of another: when two
// versions of a text are merged (store/linemerge.ts) and when what was kept for lines goes back to them (note/keep.ts).

/** What [line] says, without how far in it stands, its marker and its box: a card that was moved keeps it. '' when it has no words. */
export const said = (line: string): string => { const w = line.trim().replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''); return /[\p{L}\p{N}]/u.test(w) ? w : ''; };
/** The words of [line]; of Chinese, each character, also right after a number or a Latin word. */
const tokens = (line: string): string[] => said(line).toLowerCase().match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu) ?? [];

/** What [line] says, as sameWords asks it: a link's address is one word, so that two links are not alike for their "https". */
export const wordsIn = (line: string): ReadonlySet<string> => new Set(tokens(line.replace(/https?:\/\/[^\s)\]>]+/g, (url) => url.replace(/[^\p{L}\p{N}]/gu, ''))));

/** Does [now] say most of what [was] said, or all of it and more, or less? Then it is the same card reworded, else another one. */
export function reworded(was: string, now: string): boolean {
  const [a, b] = [new Set(tokens(was)), new Set(tokens(now))], both = shared(a, b);
  return both > 0 && (both === Math.min(a.size, b.size) || both * 2 > Math.max(a.size, b.size));
}

const shared = (a: ReadonlySet<string>, b: ReadonlySet<string>): number => [...a].filter((w) => b.has(w)).length;

/**
 * The same asked where the words are all there is to go by. [near]: between the same two lines as it was, most of them are
 * the same, or all of the shorter one where that is half of the longer one ("Report" is not "Report draft v2") and no other
 * card there could be the line ([rival]: its words are not known). Somewhere else, the line still says all it said,
 * three words at least (a Chinese character is one), and has not much more.
 */
export function sameWords(was: ReadonlySet<string>, now: ReadonlySet<string>, near: boolean, rival = false): boolean {
  const both = shared(was, now), [min, max] = [Math.min(was.size, now.size), Math.max(was.size, now.size)];
  if (!near) return both === was.size && both >= 3 && both * 2 > now.size;
  return both > 0 && (both * 2 > max || (!rival && both === min && both * 2 === max));
}
