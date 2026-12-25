// Makes the clean copy (share/copy.ts) of a Forma file of this vault, as it is now, unsaved changes too: from the one
// document every tab of the file shares, with the words of its .md files in it and nothing of the files behind its doors.
// It reads; nothing is written or sent.

import { fileKind } from '../attach/embed';
import { type Size, imageSize } from '../attach/imagesize';
import type { Files } from '../core/files';
import type { Links, Vault } from '../core/platform';
import { type ShareCopy, makeCopy } from '../share/copy';
import type { MapStore } from '../store/mapstore';
import { indexTopics } from '../xmind';
import { type Print, printOf } from './changes';

export interface MakeFrom {
  /** The document of the file at a path, and giving it back (store/registry.ts openWhole). */
  stores: { openWhole(path: string): Promise<Pick<MapStore, 'doc'>>; release(store: Pick<MapStore, 'doc'>): void };
  files: Pick<Files, 'readBytes'>;
  vault: Pick<Vault, 'get'>;
  links: Pick<Links, 'resolve'>;
}

export interface Made extends ShareCopy {
  /** The path of the .forma file, and the id of its central Node. */
  file: string;
  space: string;
  /** The ids of all its Nodes, those that stay here too. */
  ids: ReadonlySet<string>;
  /** To compare it with what was sent. */
  print: Print;
}

export class CopyMaker {
  /** The own size of each picture, by path, change and length. Reading it needs the file, so it is kept. */
  private readonly sizes = new Map<string, Size | null>();

  constructor(private readonly from: MakeFrom) {}

  async make(path: string): Promise<Made> {
    const { stores, files, vault, links } = this.from;
    const store = await stores.openWhole(path);
    try {
      for (;;) {
        // The copy says how large each picture is drawn, also where its line does not: with a size missing the first time
        // and there the next, the same space would look changed. So all are read before the copy counts.
        const wanted = new Map<string, string>(), bytes = new Map<string, number>();
        const sheet = store.doc.sheets[0], made = makeCopy({
          sheet, file: path, otherSheets: store.doc.sheets.length - 1,
          look: (link, from) => {
            const f = vault.get(links.resolve(link, from ?? path) ?? link);
            if (!f) return null;
            const key = `${f.path}\n${f.mtime}\n${f.size}`;
            if (fileKind(f.path) === 'image' && !this.sizes.has(key)) wanted.set(key, f.path);
            bytes.set(f.path, f.size);
            return { path: f.path, size: f.size, natural: this.sizes.get(key) ?? null };
          },
        });
        if (wanted.size === 0) {
          // (A picture is told from another by its length and what is cut off it: a new name or place is no change.)
          const pictures = new Map(made.pictures.map((p) => [p.name, `${bytes.get(p.path)} ${JSON.stringify(p.crop)}`]));
          return { ...made, file: path, space: sheet.rootTopic.id, ids: new Set(indexTopics(sheet.rootTopic).topics.keys()), print: printOf(made.copy, { pictures, missing: made.report.missing }) };
        }
        for (const [key, picture] of wanted) this.sizes.set(key, await files.readBytes(picture).then(imageSize, () => null));
      }
    } finally { stores.release(store); }
  }
}
