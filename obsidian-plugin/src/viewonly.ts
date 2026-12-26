// What a look-only space still does (sharing, S2; docs/design/share-link.md §9.2): move about, fold and open, search,
// select, copy and pitch. Everything else a menu, a button or a key asks for is dropped, and a new kind of command is dropped
// until it is put on this list. The names only: what each does is where it always was. Only calculates.
import type { Command, MenuEntry } from './viewhost';

const LOOKS: ReadonlySet<Command['do']> = new Set<Command['do']>([
  'copy', 'copy-outline', 'copy-picture',
  'fold', 'fold-level', 'unfold-all', 'boundary-fold',
  'focus-branch', 'board-open', 'link-back', 'search', 'recentre', 'fit-all', 'fit-selection',
  'select', 'multi-select', 'show-note', 'more', 'done-editing', 'pitch',
]);

/** What a look-only space says of what is not in it (a door, a file, a Daywheel). */
export const NOT_SHARED = 'Not shared';

/** Does [c] only look? Of a box's own switches: finding a card in it, and folding or opening every card of it. */
export const looksOnly = (c: Command): boolean => LOOKS.has(c.do) || (c.do === 'door' && (c.act === 'open' || c.act === 'up')) || (c.do === 'box-switch' && (c.key === 'find' || c.key === 'fold-all'));

/** [entries] of a menu with what only looks: a submenu with nothing left goes, and so does a line with nothing on one side. */
export function lookEntries(entries: readonly MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const e of entries) {
    if (e === '-') { if (out.length > 0 && out[out.length - 1] !== '-') out.push(e); }
    else if ('sub' in e) { const sub = lookEntries(e.sub); if (sub.length > 0) out.push({ ...e, sub }); }
    else if (looksOnly(e.cmd)) out.push(e);
  }
  if (out[out.length - 1] === '-') out.pop();
  return out;
}
