// What the open Forma file needs of the vault to follow and make links to notes: which file a link names, the places
// of the other Forma files (read once per version of a file, linkindex.ts), the search list of the Ctrl+K box and
// finding a note again by its id. Design 2026-12-14, docs/design/internal-links.md. The vault is reached through the
// small shapes below, so the smoke test's stand-in can serve them.

import { MAP_EXTENSIONS } from '../forma';
import { randomId } from '../core/ids';
import { FormaIndex, LineClaim, LinkHit, LinkPlace, LinkSource, hitsFor, placesIn } from '../note/linkindex';
import { newLineId } from '../note/syntax/lineid';
import { WikiParts, parseWiki } from '../note/wikilink';
import type { RawTopic } from '../xmind';

interface FileLike { path: string; extension: string; basename: string; stat: { mtime: number; size: number } }

export interface LinkApp {
  vault: { getFiles(): FileLike[]; getFileByPath(path: string): unknown; readBinary(f: never): Promise<ArrayBuffer> };
  metadataCache: {
    getFirstLinkpathDest?(link: string, from: string): FileLike | null;
    fileToLinktext?(file: never, from: string, omitExtension?: boolean): string;
  };
}

const isForma = (f: { extension: string }): boolean => MAP_EXTENSIONS.includes(f.extension.toLowerCase());
const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export class LinkFiles implements LinkSource {
  private readonly index: FormaIndex;

  /** [own]: the open file's path; [sheet]: its root topic as it is now (null when nothing is open). */
  constructor(
    private readonly app: LinkApp,
    private readonly own: () => string,
    private readonly sheet: () => RawTopic | null,
    /** Writes the id into the line of a link that was just made to it (the view does: the note may be open in an editor). */
    private readonly claimLine: (c: LineClaim) => void = () => undefined,
  ) {
    this.index = new FormaIndex({
      files: () => this.app.vault.getFiles().filter(isForma).map((f) => ({ path: f.path, mtime: f.stat.mtime, size: f.stat.size })),
      read: async (path) => new Uint8Array(await this.app.vault.readBinary(this.app.vault.getFileByPath(path) as never)),
    });
  }

  /** The file a link names (Obsidian's own rule: the nearest of that name, or the path), null when there is none. */
  resolve(parts: WikiParts): FileLike | null {
    if (parts.file === '') return null;
    return this.app.metadataCache.getFirstLinkpathDest?.(parts.file, this.own()) ?? null;
  }

  /** Is [file] a Forma file? */
  isForma(file: { extension: string }): boolean { return isForma(file); }

  /** The places of the open file as they are now ([allLines]: every line of its notes, for the search). */
  here(allLines = false): LinkPlace[] {
    const root = this.sheet();
    return root ? placesIn(root, allLines) : [];
  }

  /** The id a link to a line was made with is written into the line (it had none). */
  claim(c: LineClaim): void { this.claimLine(c); }

  /** Does the Forma file [path] have the note or node [id]? Null when the file cannot be read. */
  async has(path: string, id: string): Promise<boolean | null> {
    const places = await this.index.places(path);
    return places ? places.some((p) => p.id === id) : null;
  }

  /** The place [id] in any Forma file but [except]: where a note went when its file was renamed or moved ([prefer]: the file name the link had, for copies of a file). */
  locate(id: string, except?: string, prefer?: string): Promise<{ path: string; place: LinkPlace } | null> {
    return this.index.find(id, except, prefer);
  }

  /** The title a link to [parts] leads to now ("Day 1", "Japan.forma › Hotels"), null when there is no such place. */
  async titleOf(parts: WikiParts): Promise<string | null> {
    if (parts.id === null) return null;
    const own = this.own();
    const file = parts.file === '' ? null : this.resolve(parts);
    if (parts.file === '' || file?.path === own) return this.here().find((p) => p.id === parts.id)?.title ?? null;
    if (!file || !isForma(file)) return null;
    const place = (await this.index.places(file.path))?.find((p) => p.id === parts.id);
    return place ? `${place.title} (${baseName(file.path)})` : null;
  }

  async search(query: string): Promise<LinkHit[]> {
    const own = this.own();
    const q = query.trim();
    const files = q === '' ? [] : await this.index.all();
    const notes = q === '' ? [] : this.app.vault.getFiles().filter((f) => f.extension.toLowerCase() === 'md').map((f) => ({
      path: f.path,
      link: this.app.metadataCache.fileToLinktext?.(f as never, own, true) ?? f.basename,
    }));
    const here = this.here(true);
    const taken = new Set(here.filter((p) => p.line && p.id !== '' || p.alias).map((p) => p.id));
    return hitsFor(query, { here, files, notes }, own, () => newLineId(taken, randomId));
  }

  async ready(target: string): Promise<void> {
    const parts = parseWiki(target);
    const file = parts.id === null || parts.file === '' ? null : this.resolve(parts);
    if (file && isForma(file)) await this.index.places(file.path);
  }

  label(target: string): string | null {
    const parts = parseWiki(target);
    if (parts.id === null) return null;
    const own = this.own();
    const file = parts.file === '' ? null : this.resolve(parts);
    if (parts.file === '' || file?.path === own) return this.here().find((p) => p.id === parts.id)?.title ?? null;
    if (!file || !isForma(file)) return null;
    const place = this.index.peek(file.path)?.find((p) => p.id === parts.id);
    return place ? `${baseName(file.path)} › ${place.title}` : null;
  }
}
