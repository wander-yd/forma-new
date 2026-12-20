// The top-level Nodes of a page (docs/design/page-space.md section 3): a page has no central Node and no main branches,
// so what the code treats as "a branch" is the Nodes that stand on the page by themselves (not notes, boards, Sprint
// boxes or pictures), top to bottom as the map shows them. A mind map keeps its main branches. The branch tabs read it
// now (PG3a); the Sprint rows and quick capture will (PG3b). A page made from a mind map (src/centre.ts, PG4b) has its
// central Node on it: its main branches are the areas, as they were. Only calculates.

import { RawTopic, attached } from './xmind';
import { isPage } from './page';
import { floatKind, floatingInOrder } from './floating';
import { isCentre } from './centre';

/** The Nodes standing on page [root] by themselves, in map order (top to bottom, then left to right). A mind map has none. */
export function topNodes(root: RawTopic): RawTopic[] {
  return isPage(root) ? floatingInOrder(root).filter((t) => floatKind(t) === 'node') : [];
}

/**
 * What the tabs, rows and capture call a branch: a mind map's main branches, a page's top-level Nodes (a central Node
 * made by "Turn into page" is not one: its main branches are, in its place).
 */
export function areasOf(root: RawTopic): RawTopic[] {
  return isPage(root) ? topNodes(root).flatMap((t) => (isCentre(t) ? attached(t) : [t])) : attached(root);
}

/** The areas that have branches of their own (a Node with something under it): what a tab can show alone. */
export function tabAreas(root: RawTopic): RawTopic[] {
  return areasOf(root).filter((t) => isPage(root) ? attached(t).length > 0 : true);
}
