// A shared space as the friend's page holds it (docs/design/share-link.md §9.4): read from the server, all in memory
// (src/share/shown.ts). No page here, so a test can check it.

import { fileKind } from '../../src/attach/embed';
import type { SharedSpace } from '../../src/share/receive';
import { openedCopy, type Opened } from '../../src/share/shown';
import { Lanes } from '../../src/share/wire';

/**
 * All of [space] that is shown: the pictures are fetched now (a few at a time; [progress]: how many are there), the other
 * files are cards, each fetched when it is pressed. Throws 'newer' or 'gone' when the owner changed something meanwhile.
 */
export async function openSpace(space: SharedSpace, progress?: (done: number, of: number) => void): Promise<Opened> {
  const { copy } = space, opened = openedCopy(copy, space.version, space.sent), { files } = opened;
  const cards = new Set(copy.files.map((f) => f.name));
  // (A card can be had only when its file was sent.)
  opened.cards = new Set([...opened.cards].filter((n) => space.names.includes(n)));
  const pictures = space.names.filter((n) => !cards.has(n) && fileKind(n) === 'image'), lanes = new Lanes(4);
  let done = 0;
  progress?.(done, pictures.length);
  for (const name of pictures) {
    await lanes.run(async () => {
      const bytes = await space.file(name);
      if (bytes) files.set(name, { bytes, size: bytes.length });
      progress?.(++done, pictures.length);
    });
  }
  await lanes.done();
  return opened;
}
