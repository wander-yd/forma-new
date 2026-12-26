// Which shared space a file is (docs/design/share-link.md §9.5). The list on the server has the path and the central Node
// of each; the .forma file says nothing of being shared. A file that was renamed or moved is known again by that Node.
// A copy of the file has the same Nodes: it must not send itself under the link of the first one, so the first one has to
// be gone from its place (where it was moved to is remembered, sharing/desk.ts). Another file put at the same path has other Nodes, and is not taken for it either.
// Only calculates.

import type { Share } from '../share/send';

/** The share of the file at [path], whose Nodes [has] knows; null: it is not shared. [exists]: is there a file at a path? [at]: where the file of a share is now. */
export function shareOf(shares: readonly Share[], path: string, has: (node: string) => boolean, exists: (path: string) => boolean, at: (share: Share) => string = (s) => s.file): Share | null {
  const mine = shares.filter((s) => has(s.space) && (at(s) === path || !exists(at(s))));
  // (Two devices may each have made one: the file's own place first, then the one sent last. The others are in Settings.)
  return mine.sort((a, b) => Number(at(b) === path) - Number(at(a) === path) || Number(b.version > 0) - Number(a.version > 0) || (a.sent < b.sent ? 1 : a.sent > b.sent ? -1 : 0))[0] ?? null;
}
