// What a Sprint box reads from the file, as one text (docs/design/incremental-redraw.md, I5). A box is built again only when
// this text changes, so an edit anywhere else in the map (another branch, a note, a board) does not cost a rebuild. The
// text holds every place the box's drawing looks at (cards.ts: sprintVisits, cardOf, subsOf, foldedCards, sprintBoxRows,
// recordOf; the card drawing in cards/sprintcard.ts and cards/phonecard.ts):
//   - the Sprint list (names, days, goal, record; which Sprint is current),
//   - each Node pinned to the Sprint, with all that is under it (title, status, priority, tags, notes, tasks), where it is
//     (a main branch, by its place in the central Node's list, or floating) and the titles of the Nodes above it (its path),
//   - each card a note box kept for the Sprint (formaKeep), with the note's title,
//   - the Nodes its line names (PP2: P1 not in the Sprint that runs, P2 not in the next), by id and title,
//   - not what is under Reference material, a Sprint box or a picture: the box does not draw those.
// What it does not hold: a box whose Add cards column is open lists Nodes that are no card yet, so it reads the whole file
// (mapview/sprintboxes.ts). This file only calculates.

import { type RawSheet, type RawTopic, attached, detachedOf } from '../xmind';
import { isReference } from '../board/model';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { keptOf } from '../note/keep';
import { SPRINTS_KEY, openSprints, sprintOf } from './model';
import { lineFor, waitingNode, waits } from './cards';
import { areasOf } from '../areas';
import { isPage } from '../page';
import { isCentre } from '../centre';

/** What a box reads of a Node above a card: its words, and its time (a card's time label turns red outside it). */
const worded = (a: RawTopic): unknown => (a.formaDate === undefined ? a.title ?? '' : [a.title ?? '', a.formaDate]);

/**
 * For each of [ids] (Sprint ids), what a box of that Sprint reads from [sheet], as text: equal texts mean the box draws
 * the same. Read in one walk of the map, in the order the box lists its cards, so the walk is paid once for all boxes.
 */
export function sprintReads(sheet: RawSheet, ids: readonly string[]): Map<string, string> {
  const parts = new Map<string, string[]>();
  for (const id of ids) parts.set(id, [JSON.stringify(sheet[SPRINTS_KEY] ?? null)]);
  if (ids.length === 0) return new Map();
  const root = sheet.rootTopic;
  const open = openSprints(sheet);
  const lines = ids.flatMap((id) => lineFor(open, id) ?? []);
  const above: RawTopic[] = [];
  // [area]: the place of the main branch the Node is in (its colour), -1 for a floating one; [pinned]: the Sprints a Node above
  // is pinned to (it is that card's); [named]: the Sprints whose line names a Node above.
  const walk = (t: RawTopic, area: number, floating: boolean, pinned: ReadonlySet<string>, named: ReadonlySet<string>): void => {
    // The same Nodes the box walks (cards.ts visits): Reference material, Sprint boxes and pictures are not drawn.
    if (isReference(t) || isViewBox(t) || hasFileKey(t)) return;
    const pin = sprintOf(t);
    let inner = pinned, held = named;
    const at = (id: string): string[] | undefined => (pinned.has(id) ? undefined : parts.get(id));
    if (pin !== null) {
      const mine = at(pin);
      if (mine) {
        // A Node, all that is under it, where it is, and the words above it.
        mine.push(JSON.stringify([area, above[0]?.id ?? null, above.map(worded), above.length === 0 && floating, t]));
      }
      if (parts.has(pin) && !pinned.has(pin)) inner = new Set(pinned).add(pin);
    }
    for (const { sprint: s, priority } of lines) {
      if (pinned.has(s.id) || named.has(s.id) || !waits(t, s, priority, open, floating && above.length === 0)) continue;
      parts.get(s.id)!.push(JSON.stringify(['waits', waitingNode(t)]));
      held = new Set(held).add(s.id);
    }
    // What a note kept for a Sprint: a card of the Sprint, its words on the note's path.
    const kept = keptOf(t)?.lines;
    if (kept) {
      for (const line of kept) {
        const sprint = line.task?.sprint;
        const mine = typeof sprint === 'string' && sprint !== pin ? at(sprint) : undefined;
        if (mine) mine.push(JSON.stringify([area, above[0]?.id ?? null, above.map(worded), t.title ?? '', line]));
      }
    }
    above.push(t);
    for (const c of attached(t)) walk(c, area, floating, inner, held);
    above.pop();
  };
  attached(root).forEach((c, i) => walk(c, i, false, new Set(), new Set()));
  // On a page a Node standing on it is an area, at its place among them (rows and colours follow it).
  const areas = isPage(root) ? areasOf(root) : [];
  // The central Node of a map turned into a page (src/centre.ts) is the central Node still: its main branches are the areas.
  for (const f of detachedOf(root)) {
    if (isPage(root) && isCentre(f)) attached(f).forEach((c) => walk(c, areas.indexOf(c), false, new Set(), new Set()));
    else walk(f, areas.indexOf(f), true, new Set(), new Set());
  }
  return new Map(ids.map((id) => [id, parts.get(id)!.join('\n')]));
}
