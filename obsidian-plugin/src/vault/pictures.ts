// The attachments of a text (attach/shown.ts Pictures) from the vault: which file a link means, where to load it from,
// and the sizes learned when a picture without a stored size has loaded. A link is read from the file its text is in:
// the open map ([source]), or another one ([of]: a card behind a door). Through the platform (core/platform.ts).

import type { VaultFile, VaultPlatform } from '../core/platform';
import type { Frame, Pictures } from '../attach/shown';

/** What the pictures of every file share. */
interface Known {
  /** Files saved a moment ago: the app's link index may not know them yet. Name or path → path. */
  recent: Map<string, string>;
  /** Links that found no file at their last look (so the view looks again when the vault or its index changes). */
  missing: Set<string>;
  /** The same pictures as seen from other files, by path. */
  others: Map<string, VaultPictures>;
  /** Where the first frames of videos come from (the view's: none, videos are drawn as cards). */
  frames?: (target: string, pics: VaultPictures) => Frame;
}

export class VaultPictures implements Pictures {
  private sizes = new Map<string, { w: number; h: number }>();
  /** Sets the links of another file apart in what is missing ('' for the open one). */
  private at = '';

  /** [source]: the file the text is in, whose links these are. */
  constructor(private platform: VaultPlatform, private source: () => string, private known: Known = { recent: new Map(), missing: new Set(), others: new Map() }) {}

  /** The attachments of a text in the file at [path] (null: the open one). */
  of(path: string | null): VaultPictures {
    if (path === null || path === this.source()) return this;
    let there = this.known.others.get(path);
    if (!there) {
      this.known.others.set(path, there = new VaultPictures(this.platform, () => path, this.known));
      there.at = `${path}\0`;
    }
    return there;
  }

  get missing(): Set<string> { return this.known.missing; }

  /** The videos of these texts are drawn as their first frames, which [source] reads. */
  useFrames(source: (target: string, pics: VaultPictures) => Frame): void {
    this.known.frames = source;
  }

  get frame(): Pictures['frame'] {
    const read = this.known.frames;
    return read && ((target) => read(target, this));
  }

  private find(target: string): VaultFile | null {
    const link = target.split('#')[0];
    const { vault, links } = this.platform;
    const path = links.resolve(link, this.source()) ?? this.known.recent.get(link) ?? link;
    return vault.get(path);
  }

  /** The file [target] means; one that is not there is remembered as missing. */
  private look(target: string): VaultFile | null {
    const file = this.find(target);
    if (file) this.missing.delete(this.at + target);
    else this.missing.add(this.at + target);
    return file;
  }

  /** The path of the vault file [target] means, or null. */
  path(target: string): string | null {
    return this.find(target)?.path ?? null;
  }

  url(target: string): string | null {
    const file = this.look(target);
    return file && this.platform.vault.url(file.path);
  }

  /** The size of the file [target] means, or null (and the vault is looked at again when files change) when it has none. */
  info(target: string): { size: number } | null {
    const file = this.look(target);
    return file && { size: file.size };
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
    this.known.recent.set(path.slice(path.lastIndexOf('/') + 1), path);
    this.known.recent.set(path, path);
  }
}
