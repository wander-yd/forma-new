// What the search box made of the open map is kept until the map changes, so opening the box again (and typing in it)
// does not read every Node a second time. Pure calculation. Q7, docs/design/speed-review.md.

import type { RawTopic } from '../xmind';
import { entriesIn, type SearchEntry } from './entries';

/**
 * The search entries of a document. [revision] is the count the document's store keeps (it moves with every edit, undo,
 * redo, outside edit and reload); the same count with the same root gives the same array, so the lower-case words kept
 * for it in match.ts stay too.
 */
export class EntriesCache {
  private rev = -1;
  private root: RawTopic | null = null;
  private made: SearchEntry[] = [];

  get(revision: number, root: RawTopic): SearchEntry[] {
    if (this.root !== root || this.rev !== revision) {
      this.made = entriesIn(root);
      this.root = root;
      this.rev = revision;
    }
    return this.made;
  }
}
