// Obsidian's side of putting attachments back (src/attach/putback.ts): the Forma files, the vault's trash folder and
// the copy out of it. The notice is handed in (main.ts). Obsidian's own types only: no run time import of Obsidian here.

import type { App } from 'obsidian';
import type { PutBackHost } from '../attach/putback';
import { MAP_EXTENSIONS, readMap } from '../forma';

/** Obsidian's own trash folder ("Move to Obsidian trash"). The system's recycle bin is out of reach. */
const TRASH = '.trash';

export function obsidianPutBackHost(app: App, tell: PutBackHost['tell']): PutBackHost {
  const adapter = app.vault.adapter;
  const below = async (folder: string): Promise<string[]> => {
    const { files, folders } = await adapter.list(folder);
    for (const f of folders) files.push(...await below(f));
    return files;
  };
  return {
    maps: () => app.vault.getFiles().filter((f) => MAP_EXTENSIONS.includes(f.extension.toLowerCase())).map((f) => f.path),
    async roots(path) {
      const file = app.vault.getFileByPath(path);
      if (!file) return null;
      try { return readMap(new Uint8Array(await app.vault.readBinary(file))).sheets.map((s) => s.rootTopic); } catch { return null; }
    },
    resolve: (target, from) => app.metadataCache.getFirstLinkpathDest(target, from)?.path ?? null,
    trashFiles: async () => (await adapter.exists(TRASH) ? below(TRASH) : []),
    stat: async (path) => { const s = await adapter.stat(path); return s ? { size: s.size, mtime: s.mtime } : null; },
    async restore(from, to) {
      if (app.vault.getAbstractFileByPath(to)) return false;
      const parts = to.split('/').slice(0, -1);
      for (let i = 1; i <= parts.length; i++) {
        const folder = parts.slice(0, i).join('/');
        if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
      }
      await app.vault.createBinary(to, await adapter.readBinary(from));
      return true;
    },
    folderExists: (path) => app.vault.getFolderByPath(path) !== null,
    attachmentPath: (name, from) => app.fileManager.getAvailablePathForAttachment(name, from),
    tell,
    later: (job, ms) => { window.setTimeout(job, ms); },
  };
}
