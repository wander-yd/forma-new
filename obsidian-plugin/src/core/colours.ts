// The one set of branch colours: the map draws each main branch in one, a board's lanes use the same ones in the same order.
export const BRANCH_COLOURS = ['#e05a47', '#f0a030', '#3c9a5f', '#3d7fd6', '#8a5cd0', '#d0508a'];
/** Direct tasks (cards under no lane) stay grey. */
export const DIRECT_COLOUR = '#8a8f98';
/** The colour of the [index]th branch (or lane), starting at 0. */
export const branchColour = (index: number): string => BRANCH_COLOURS[Math.max(0, index) % BRANCH_COLOURS.length];

/** Anything that can carry its own colour: a Node of the file (the optional `formaColour` is the palette index it keeps). */
export interface Coloured { formaColour?: unknown; [k: string]: unknown }

/** The index a Node keeps, or null (an old file, or a Node nobody has pinned yet). A bad value counts as none. */
export const storedColour = (t: Coloured): number | null => {
  const n = t.formaColour;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null;
};

/**
 * The colour index of each of [items] (the branches of one Node, or the lanes of one board, in order). A Node that keeps
 * one has it; the others take the lowest index nobody else has, in order. With nothing kept this is 0, 1, 2 ... as the
 * colours always were, so an old file shows the same colours; a new branch takes the next unused one.
 */
export function colourIndexes(items: Coloured[]): number[] {
  const used = new Set<number>();
  for (const t of items) { const c = storedColour(t); if (c !== null) used.add(c); }
  let next = 0;
  return items.map((t) => {
    const c = storedColour(t);
    if (c !== null) return c;
    while (used.has(next)) next++;
    used.add(next);
    return next;
  });
}

/** Writes the colour each of [items] shows now into it, so a later move, delete or reorder of its neighbours cannot change it. */
export function pinColours(items: Coloured[]): void {
  colourIndexes(items).forEach((c, i) => { items[i].formaColour = c; });
}
