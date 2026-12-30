// The app's side of putting attachments back (src/attach/putback.ts), as src/obsidian/putback.ts is the plugin's: which file
// a link means is asked of what the file list found, and the copy is made out of .trash, which keeps it. What is in the
// computer's recycle bin is out of reach. No page here.

import type { PutBackHost } from '../../src/attach/putback';
import { MAP_EXTENSIONS, readMap } from '../../src/forma';
import { Paths } from '../../src/moves/links';
import type { ShellFiles } from '../places';
import { extOf, isSystem, type Item, nameOf } from './tree';

export interface PutBackDesk {
  files: Pick<ShellFiles, 'readBytes' | 'stat' | 'walk' | 'exists'> & Required<Pick<ShellFiles, 'copy'>>;
  /** What is in the folder, by path, as read last. */
  items(): ReadonlyMap<string, Item>;
  attachmentPath(name: string, from: string): Promise<string>;
  /** The file is there again: the screens that show it are told. */
  restored(path: string): Promise<void>;
  tell: PutBackHost['tell'];
  later: PutBackHost['later'];
}

export function deskPutBackHost(desk: PutBackDesk): PutBackHost {
  const { files } = desk;
  let paths: { of: ReadonlyMap<string, Item>; size: number; all: Paths } | null = null;
  const there = (): Item[] => [...desk.items().values()].filter((i) => !i.dir && !isSystem(i.path));
  return {
    maps: () => there().map((i) => i.path).filter((p) => MAP_EXTENSIONS.includes(extOf(nameOf(p)))),
    async roots(path) { try { return readMap(await files.readBytes(path)).sheets.map((s) => s.rootTopic); } catch { return null; } },
    resolve(target, from) {
      const of = desk.items();
      if (paths?.of !== of || paths.size !== of.size) paths = { of, size: of.size, all: new Paths(there().map((i) => i.path)) };
      return paths.all.find(target, from);
    },
    trashFiles: async () => (await files.walk(true)).items.filter((i) => !i.dir && i.path.startsWith('.trash/')).map((i) => i.path),
    stat: (path) => files.stat(path).catch(() => null),
    async restore(from, to) {
      if (await files.exists(to)) return false;
      await files.copy(from, to);
      await desk.restored(to);
      return true;
    },
    folderExists: (path) => desk.items().get(path)?.dir === true,
    attachmentPath: (name, from) => desk.attachmentPath(name, from),
    tell: desk.tell,
    later: desk.later,
  };
}
