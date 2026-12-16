// Obsidian's side of the search copies (src/search/copies.ts): which Forma files the vault has, what is in the copy folder,
// and the timer. Obsidian's own types only (`import type`): no run time import of Obsidian here.

import type { App, TAbstractFile } from 'obsidian';
import type { Files } from '../core/files';
import type { CopyHost } from '../search/copies';
import { COPY_FOLDER } from '../search/copy';

/** Every file below [folder] (a folder has `children`; a file does not). */
function filesBelow(folder: TAbstractFile | null): string[] {
  const children = (folder as { children?: TAbstractFile[] } | null)?.children;
  if (!children) return [];
  return children.flatMap((c) => ('children' in c ? filesBelow(c) : [c.path]));
}

export function obsidianCopyHost(app: App, files: Files & Required<Pick<Files, 'trash' | 'modified'>>, enabled: () => boolean, tell: (message: string) => void): CopyHost {
  return {
    files,
    enabled,
    sources: () => app.vault.getFiles().filter((f) => f.extension === 'forma').map((f) => f.path),
    inCopyFolder: () => filesBelow(app.vault.getFolderByPath(COPY_FOLDER)),
    later: (job, ms) => { window.setTimeout(job, ms); },
    tell,
  };
}
