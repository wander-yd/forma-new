// Which buttons of a bar that is too narrow go behind its "⋯" button (design top-toolbar.md, point 4). Only numbers: the
// bar's own drawing is mapview/topbar.ts.

/**
 * The ids of the buttons to hide. [items] are the buttons on the bar and their widths, [room] the width the bar has,
 * [moreWidth] the width of the "⋯" button that appears as soon as any button is hidden. Buttons go in the order of
 * [dropOrder] (the ones to give up first come first) until the rest and the "⋯" button fit; a button that is not in
 * [dropOrder] is never hidden, so the bar may stay too wide when everything that may go has gone.
 */
export function overflow(items: readonly { id: string; w: number }[], room: number, moreWidth: number, dropOrder: readonly string[]): string[] {
  const width = new Map(items.map((i) => [i.id, i.w]));
  let total = items.reduce((sum, i) => sum + i.w, 0);
  if (total <= room) return [];
  const hidden: string[] = [];
  for (const id of dropOrder) {
    const w = width.get(id);
    if (w === undefined) continue;
    hidden.push(id);
    total -= w;
    if (total + moreWidth <= room) break;
  }
  return hidden;
}
