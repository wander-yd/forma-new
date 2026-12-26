// Between the page of a chapter and its cleaned tree (clean.ts): draw.ts makes one node of the page for each piece of the
// tree, in the same order, so a place in one is a place in the other.

import type { Spot } from './find';

/** The words of the page [root] from one place to another; null when it has no such places. */
export function rangeBetween(root: Node, from: Spot, to: Spot): Range | null {
  const nodeAt = (path: number[]): Node | null => path.reduce<Node | null>((n, i) => n?.childNodes[i] ?? null, root);
  const start = nodeAt(from.path), end = nodeAt(to.path);
  if (!start || !end) return null;
  const range = root.ownerDocument!.createRange();
  try { range.setStart(start, from.offset); range.setEnd(end, to.offset); } catch { return null; }
  return range;
}

/** The place ([node], [offset]) of a range on the page [root]; null when it is not in it. */
export function spotAt(root: Node, node: Node, offset: number): Spot | null {
  const path: number[] = [];
  for (let n: Node = node; n !== root; n = n.parentNode) {
    if (!n.parentNode) return null;
    let i = 0;
    for (let s = n.previousSibling; s; s = s.previousSibling) i++;
    path.unshift(i);
  }
  // (In an element it is before one of its children: the start of that.)
  return node.nodeType === 3 ? { path, offset } : { path: [...path, offset], offset: 0 };
}
