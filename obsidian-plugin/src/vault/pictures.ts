// The pictures of notes (src/note/html.ts Pictures) from the vault: which file a link means, where to load it from,
// and the sizes learned when a picture without a stored size has loaded. Through the platform (core/platform.ts).

import type { VaultFile, VaultPlatform } from '../core/platform';
import type { Pictures } from '../note/html';

export class VaultPictures implements Pictures {
  private sizes = new Map<string, { w: number; h: number }>();
  /** Files saved a moment ago: the app's link index may not know them yet. Name or path → path. */
  private recent = new Map<string, string>();
  /** Links that found no file at their last look (so the view looks again when the vault or its index changes). */
  readonly missing = new Set<string>();

  constructor(private platform: VaultPlatform, private source: () => string) {}

  private find(target: string): VaultFile | null {
    const link = target.split('#')[0];
    const { vault, links } = this.platform;
    const path = links.resolve(link, this.source()) ?? this.recent.get(link) ?? link;
    return vault.get(path);
  }

  /** The path of the vault file [target] means, or null. */
  path(target: string): string | null {
    return this.find(target)?.path ?? null;
  }

  url(target: string): string | null {
    const file = this.find(target);
    if (!file) { this.missing.add(target); return null; }
    this.missing.delete(target);
    return this.platform.vault.url(file.path);
  }

  /** The size of the file [target] means, or null (and the vault is looked at again when files change) when it has none. */
  info(target: string): { size: number } | null {
    const file = this.find(target);
    if (!file) { this.missing.add(target); return null; }
    this.missing.delete(target);
    return { size: file.size };
  }

  natural(target: string): { w: number; h: number } | null {
    return this.sizes.get(target) ?? null;
  }

  /** Remembers the size of [target]'s file. True when that is news (a note has to be drawn again). */
  learn(target: string, size: { w: number; h: number }): boolean {
    const old = this.sizes.get(target);
    if (old && old.w === size.w && old.h === size.h) return false;
    this.sizes.set(target, size);
    return true;
  }

  /** A file just saved at [path]: the name it is linked by finds it at once. */
  remember(path: string): void {
    this.recent.set(path.slice(path.lastIndexOf('/') + 1), path);
    this.recent.set(path, path);
  }
}
