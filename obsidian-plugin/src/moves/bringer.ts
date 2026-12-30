// Files and folders dropped on the app's file list from elsewhere on the computer (docs/design/standalone-app.md §13, A3d):
// written into the folder as they are, never over one that is there. A Forma file whose central Node has the id of one that
// is there already (the same space, copied) gets an id of its own, or a door would not know which of the two is meant.
// No page: what was dropped and the files are handed in.

import { newId } from '../edit';
import { readMap, writeMap } from '../forma';
import { copyPage } from '../store/pagemarks';
import { type CopyGroup, type Found, type Refused, nameOf } from './plan';

export interface BringerHost {
  /** What was dropped, by its path there. */
  read(from: string): Promise<Uint8Array>;
  /** What the file is called where it was (two of one name dropped together have a number in their paths). */
  called(from: string): string;
  /** A new file; fails when there is one. */
  make(path: string, bytes: Uint8Array): Promise<void>;
  mkdir(path: string): Promise<void>;
}

/** The Forma file [bytes] as it is to be at [to]; [ids]: the central Nodes' ids that are taken, this one's from now on too. */
function asOwn(bytes: Uint8Array, called: string, to: string, ids: Set<string>): Uint8Array {
  let doc: ReturnType<typeof readMap>;
  try { doc = readMap(bytes); } catch { return bytes; } // (one that cannot be read is no other page either)
  const root = doc.sheets[0]?.rootTopic;
  if (!root) return bytes;
  const taken = ids.has(root.id);
  if (!taken && called === nameOf(to)) { ids.add(root.id); return bytes; }
  const id = taken ? newId() : root.id;
  copyPage(doc, to, id, null, () => undefined);
  ids.add(id);
  return writeMap(doc, 'forma');
}

/** Brings in [groups] (planBring): what is new in the folder they went into, and what was not brought in and why. */
export async function bringFiles(groups: readonly CopyGroup[], taken: Iterable<string>, host: BringerHost): Promise<{ made: Found[]; left: Refused[] }> {
  const made: Found[] = [], left: Refused[] = [], ids = new Set(taken);
  for (const g of groups) {
    let any = false;
    try {
      for (const dir of g.folders) { await host.mkdir(dir); any = true; }
    } catch (e) {
      left.push({ path: nameOf(g.tops[0].path), why: (e as Error).message });
      if (any) made.push(...g.tops);
      continue;
    }
    for (const m of g.files) {
      try {
        const bytes = await host.read(m.from);
        await host.make(m.to, /\.forma$/i.test(m.to) ? asOwn(bytes, host.called(m.from), m.to, ids) : bytes);
        any = true;
      } catch (e) {
        left.push({ path: m.from, why: (e as Error).message });
      }
    }
    if (any) made.push(...g.tops);
  }
  return { made, left };
}
