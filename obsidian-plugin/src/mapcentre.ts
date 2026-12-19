// A mind-map centre on a page (docs/design/page-space.md §5b, PG4a): a Node standing on a page with the mark
// `formaCentre: 1` is drawn and laid out like the central Node of a mind map (a dark box, its branches split on both sides,
// the left side bottom to top), only placed where its `position` puts it instead of at the origin. Only "Turn into page"
// (PG4b) makes one. While a page has exactly one, its branches are what the page's tabs, Sprint areas and quick capture
// call branches, as on the mind map it came from. The mark counts only on a Node standing on a page: anywhere else (a
// mind map, under another Node) the Node is an ordinary Node. Only calculates.

import { RawTopic, detachedOf } from './xmind';
import { isPage } from './page';
import { isNoteBox } from './note/model';

/** The field that makes a Node standing on a page a mind-map centre. */
export const CENTRE_KEY = 'formaCentre';

/** Does [t] carry the centre mark (1, or true from a hand-edited file)? Where it stands is not checked: see isCentreOn. */
export function hasCentreMark(t: RawTopic | null | undefined): boolean {
  const v = t?.[CENTRE_KEY];
  return v === 1 || v === true;
}

/** The mind-map centres of page [root]: its floating Nodes with the mark (not a note box). None on a mind map. */
export function centresOf(root: RawTopic | null | undefined): RawTopic[] {
  if (!root || !isPage(root)) return [];
  return detachedOf(root).filter((t) => hasCentreMark(t) && !isNoteBox(t, true));
}

/** Is [t] (or the Node with id [t]) a mind-map centre of page [root]? */
export function isCentreOn(root: RawTopic | null | undefined, t: RawTopic | string): boolean {
  const id = typeof t === 'string' ? t : t.id;
  return centresOf(root).some((c) => c.id === id);
}

/**
 * The one mind-map centre of page [root], or null (a mind map, a page with none, or with several: then the Nodes standing
 * on the page are its branches, as for any page).
 */
export function soleCentre(root: RawTopic | null | undefined): RawTopic | null {
  const all = centresOf(root);
  return all.length === 1 ? all[0] : null;
}

/** Is [t] the central Node of what it is drawn in: the root of a mind map, or a mind-map centre on a page? */
export function isHub(root: RawTopic, t: RawTopic | string): boolean {
  const id = typeof t === 'string' ? t : t.id;
  return (id === root.id && !isPage(root)) || isCentreOn(root, id);
}
