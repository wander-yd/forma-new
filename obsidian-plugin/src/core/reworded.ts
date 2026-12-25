// Is a line of a text the same card reworded, or another one? Asked where a line stands in the place of another: when two
// versions of a text are merged (store/linemerge.ts) and when what was kept for lines goes back to them (note/keep.ts).

/** What [line] says, without how far in it stands, its marker and its box: a card that was moved keeps it. '' when it has no words. */
export const said = (line: string): string => { const w = line.trim().replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[.\]\s+)?/, ''); return /[\p{L}\p{N}]/u.test(w) ? w : ''; };
/** The words of [line]; of Chinese, each character, also right after a number or a Latin word. */
const tokens = (line: string): string[] => said(line).toLowerCase().match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu) ?? [];

/** Does [now] say most of what [was] said, or all of it and more, or less? Then it is the same card reworded, else another one. */
export function reworded(was: string, now: string): boolean {
  const [a, b] = [new Set(tokens(was)), new Set(tokens(now))], both = [...a].filter((w) => b.has(w)).length;
  return both > 0 && (both === Math.min(a.size, b.size) || both * 2 > Math.max(a.size, b.size));
}
