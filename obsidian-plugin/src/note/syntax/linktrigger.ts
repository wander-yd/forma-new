// A link while it is being typed: "[[" and the words after it, up to the caret. A Chinese keyboard types ［［ or 【【 for
// "[[", and those count too. Plain strings only: no Obsidian, no DOM.

/** A link being typed: [start] is its "[[", [end] the caret, [query] the words between. */
export interface LinkTrigger { start: number; end: number; query: string }

// The sign, then no bracket, bar, line break or backtick.
const OPEN = /(?:\[\[|［［|【【)([^[\]［］【】|｜\n`]{0,80})$/;

/** The link the caret is typing in [text], null when there is none. */
export function findLinkTrigger(text: string, caret: number): LinkTrigger | null {
  if (caret < 2 || caret > text.length) return null;
  const m = OPEN.exec(text.slice(0, caret));
  if (!m) return null;
  const before = text.slice(0, m.index);
  // "![[" is a picture or file line, "\[[" is meant as written, and `code` keeps its brackets.
  if (/[!\\]$/.test(before) || (before.split('`').length - 1) % 2 === 1) return null;
  return { start: m.index, end: caret, query: m[1] };
}

/** How many characters after [caret] close the link already (they go with the words the link replaces). */
export function closeAfter(text: string, caret: number): number {
  return /^(?:\]\]|］］|】】)/.exec(text.slice(caret))?.[0].length ?? 0;
}
