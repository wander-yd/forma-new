// The top-level Nodes of a page (docs/design/page-space.md section 3): a page has no central Node and no main branches,
// so what the code treats as "a branch" is the Nodes that stand on the page by themselves (not notes, boards, Sprint
// boxes or pictures), top to bottom as the map shows them. A mind map keeps its main branches. The branch tabs read it
// now (PG3a); the Sprint rows and quick capture will (PG3b). Only calculates.

import { RawTopic, attached } from './xmind';
import { isPage } from './page';
import { floatKind, floatingInOrder } from './floating';
import { soleCentre } from './mapcentre';

/** The Nodes standing on page [root] by themselves, in map order (top to bottom, then left to right). A mind map has none. */
export function topNodes(root: RawTopic): RawTopic[] {
  return isPage(root) ? floatingInOrder(root).filter((t) => floatKind(t) === 'node') : [];
}

/**
 * What the tabs, rows and capture call a branch: a mind map's main branches; a page's top-level Nodes, or, while the page
 * has exactly one mind-map centre (src/mapcentre.ts, PG4a), that centre's main branches, as on the mind map it came from.
 */
export function areasOf(root: RawTopic): RawTopic[] {
  if (!isPage(root)) return attached(root);
  const hub = soleCentre(root);
  return hub ? attached(hub) : topNodes(root);
}

/** The areas that a tab can show alone: every main branch (of a mind map, or of a page's one centre); on a page without one, its Nodes with branches. */
export function tabAreas(root: RawTopic): RawTopic[] {
  if (!isPage(root) || soleCentre(root)) return areasOf(root);
  return topNodes(root).filter((t) => attached(t).length > 0);
}
