// Obsidian's side of the vault and of links (core/platform.ts Vault, Links): the files as plain data, where a new
// attachment goes, what changed, and opening a file or a link. Obsidian's own types only (`import type`): this file has
// no run time import of Obsidian (no entry in the OBSIDIAN_RUNTIME whitelist), and a test serves it with a stand-in app.

import type { App, EventRef, TFile, WorkspaceLeaf } from 'obsidian';
import { uniqueName } from '../attach/names';
import type { Links, Vault, VaultEvent, VaultFile } from '../core/platform';

type FileLike = Pick<TFile, 'path' | 'name' | 'basename' | 'extension' | 'stat'>;

const plain = (f: FileLike): VaultFile => ({
  path: f.path, name: f.name, basename: f.basename, extension: f.extension, mtime: f.stat.mtime, size: f.stat.size,
});

export function obsidianVault(app: App): Vault {
  return {
    list: (extensions) => app.vault.getFiles().filter((f) => !extensions || extensions.includes(f.extension.toLowerCase())).map(plain),
    get: (path) => { const f = app.vault.getFileByPath(path); return f ? plain(f) : null; },
    url: (path) => { const f = app.vault.getFileByPath(path); return f ? app.vault.getResourcePath(f) : null; },

    /**
     * The user's "Default location for new attachments" setting, with a free name; Obsidian makes the folder. Obsidian
     * 1.5.7 (the least Forma supports) has that call; a host without it gets the file next to the map, under a free name.
     */
    attachmentPath(name, from) {
      const fm = app.fileManager;
      if (typeof fm.getAvailablePathForAttachment === 'function') return fm.getAvailablePathForAttachment(name, from);
      const slash = from.lastIndexOf('/');
      const dir = slash < 0 ? '' : from.slice(0, slash + 1);
      return Promise.resolve(dir + uniqueName(name, (n) => app.vault.getAbstractFileByPath(dir + n) !== null));
    },

    watch(on) {
      const fire = (event: VaultEvent) => (f?: { name: string; path?: string }): void => on(event, f);
      const refs: Array<[{ offref?(ref: EventRef): void }, EventRef]> = [
        [app.vault, app.vault.on('create', fire('create'))],
        [app.vault, app.vault.on('delete', fire('delete'))],
        [app.vault, app.vault.on('rename', fire('rename'))],
        [app.vault, app.vault.on('modify', fire('modify'))],
        [app.metadataCache, app.metadataCache.on('resolved', fire('index'))],
      ];
      // Obsidian removes a listener with offref; a page without it (a test page) has nothing to take away.
      return () => { for (const [source, ref] of refs) source.offref?.(ref); };
    },
  };
}

/** [leaf]: the tab the view is in, where a link that does not ask for a new tab opens. */
export function obsidianLinks(app: App, leaf: () => WorkspaceLeaf | null): Links {
  return {
    open(target, newTab) {
      const file = app.vault.getFileByPath(target.path);
      if (!file) return;
      const where = newTab ? app.workspace?.getLeaf?.('tab') : leaf();
      void where?.openFile(file, target.anchor === undefined ? undefined : { eState: { subpath: `#^${target.anchor}` } });
    },
    follow(link, from, newTab) { void app.workspace?.openLinkText(link, from, newTab); },
    resolve: (text, from) => app.metadataCache.getFirstLinkpathDest?.(text, from)?.path ?? null,
    textFor(path, from) {
      const file = app.vault.getFileByPath(path);
      if (!file) return (path.slice(path.lastIndexOf('/') + 1)).replace(/\.md$/, '');
      return app.metadataCache.fileToLinktext?.(file, from, true) ?? file.basename;
    },
    // getTags is in Obsidian's index but not in its typings
    tags: () => Object.keys((app.metadataCache as { getTags?(): Record<string, number> }).getTags?.() ?? {}),
    linksTo: (path) => Object.entries(app.metadataCache.resolvedLinks ?? {}).filter(([, to]) => path in to).map(([from]) => from),
    placeLinks() {
      const out: { path: string; link: string }[] = [];
      for (const f of app.vault.getFiles()) {
        if (f.extension.toLowerCase() !== 'md') continue;
        for (const l of app.metadataCache.getFileCache(f)?.links ?? []) if (l.link.includes('#^')) out.push({ path: f.path, link: l.link });
      }
      return out;
    },
  };
}

