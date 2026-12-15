// Obsidian side of attachments (src/attach/store.ts): where a new attachment goes, and which file a link means.

import { App } from 'obsidian';
import { uniqueName } from '../attach/names';
import { AttachHost } from '../attach/store';

export class ObsidianAttachHost implements AttachHost {
  constructor(private app: App) {}

  /**
   * The user's "Default location for new attachments" setting, with a free name; Obsidian makes the folder. Before
   * Obsidian 1.5.7 (manifest says 1.4.0) there is no such call: the file goes next to the map, under a free name.
   */
  available(name: string, sourcePath: string): Promise<string> {
    const fm = this.app.fileManager as { getAvailablePathForAttachment?: (n: string, s?: string) => Promise<string> };
    if (typeof fm.getAvailablePathForAttachment === 'function') return fm.getAvailablePathForAttachment(name, sourcePath);
    const slash = sourcePath.lastIndexOf('/');
    const dir = slash < 0 ? '' : sourcePath.slice(0, slash + 1);
    return Promise.resolve(dir + uniqueName(name, (n) => this.app.vault.getAbstractFileByPath(dir + n) !== null));
  }

  find(target: string, sourcePath: string): string | null {
    return this.app.metadataCache.getFirstLinkpathDest(target.split('#')[0], sourcePath)?.path ?? null;
  }
}
