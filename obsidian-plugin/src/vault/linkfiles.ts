// What the open Forma file needs of the vault to follow and make links to notes: which file a link names, the places
// of the other Forma files (read once per version of a file, linkindex.ts), the search list of the Ctrl+K box and
// finding a note again by its id. Design 2026-12-14, docs/design/internal-links.md. The vault is reached through the
// platform (core/platform.ts), so any app can serve it (S4 of the standalone plan).

import { MAP_EXTENSIONS } from '../forma';
import type { Files } from '../core/files';
import type { Vault, VaultFile, VaultPlatform } from '../core/platform';
import { randomId } from '../core/ids';
import type { Others, NoteRef } from '../note/backlinks';
import { FormaIndex, LineClaim, LinkHit, LinkPlace, LinkSource, firstPlaces, hitsFor, placesIn } from '../note/linkindex';
import { linkPath } from '../attach/inuse';
import { linkedNow } from '../note/filelinks';
import type { LinkRules } from '../note/movelinks';
import { newLineId } from '../note/syntax/lineid';
import type { SearchEntry } from '../search/entries';
import { WikiParts, parseWiki } from '../note/wikilink';
import type { RawTopic } from '../xmind';

/** A file as a link sees it. */
type FileLike = VaultFile;

const isForma = (f: { extension: string }): boolean => MAP_EXTENSIONS.includes(f.extension.toLowerCase());
const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** Lets the page draw and answer before the index reads the next file (a timer, so a frame can come between). */
export const restAWhile = (): Promise<void> => new Promise((done) => { window.setTimeout(done, 0); });

/** So many ms from now. */
export const later = (ms: number): Promise<void> => new Promise((done) => { window.setTimeout(done, ms); });

/**
 * The index of the Forma files of a vault (links, who links here, search): the app makes one and every tab uses it
 * (ScreenShell.index), so a file is read once per version for all of them.
 */
export function newVaultIndex(files: Pick<Files, 'readBytes' | 'read'>, vault: Pick<Vault, 'list' | 'get'>, rest?: () => Promise<void>): FormaIndex {
  return new FormaIndex({
    rest,
    wait: later,
    files: () => vault.list(MAP_EXTENSIONS).map((f) => ({ path: f.path, mtime: f.mtime, size: f.size })),
    read: (path) => files.readBytes(path),
    note: { version: (path) => { const f = vault.get(path); return f && `${f.mtime}:${f.size}`; }, at: (path) => vault.get(path)?.mtime ?? 0, read: (path) => files.read(path) },
  });
}

const shared = new WeakMap<object, FormaIndex>();

/** The one index of the vault [key] (the app's vault object): made by the first screen that asks, the same for the others. */
export function sharedVaultIndex(key: object, files: Pick<Files, 'readBytes' | 'read'>, vault: Pick<Vault, 'list' | 'get'>, rest?: () => Promise<void>): FormaIndex {
  let index = shared.get(key);
  if (!index) { index = newVaultIndex(files, vault, rest); shared.set(key, index); }
  return index;
}

/**
 * The "[[" list of quick capture (master map [path]): no file is open there, so every place names its file, and with
 * nothing typed it lists the master map's first ones.
 */
export function captureLinks(platform: VaultPlatform, index: FormaIndex, path: string): LinkSource {
  const files = new LinkFiles(platform, () => '', () => null, undefined, index);
  return {
    search: async (q) => (q.trim() === '' ? firstPlaces(path, (await index.places(path)) ?? []) : files.search(q)),
    label: (target) => files.label(target),
    ready: (target) => files.ready(target),
  };
}

export class LinkFiles implements LinkSource {
  readonly index: FormaIndex;

  /** [own]: the open file's path; [sheet]: its root topic as it is now (null when nothing is open). [index]: the app's one index of the vault's Forma files (left out: this one makes its own). */
  constructor(
    private readonly platform: VaultPlatform,
    private readonly own: () => string,
    private readonly sheet: () => RawTopic | null,
    /** Writes the id into the line of a link that was just made to it (the view does: the note may be open in an editor). */
    private readonly claimLine: (c: LineClaim) => void = () => undefined,
    index?: FormaIndex,
  ) {
    this.index = index ?? newVaultIndex(platform.files, platform.vault);
  }

  /** Finding a file by a link's words and writing a link to one, for words that move to another file (note/movelinks.ts). */
  readonly rules: LinkRules = {
    resolve: (name, from) => this.resolvePath(name, from),
    textFor: (path, from) => this.platform.links.textFor(path, from),
    exists: (path) => this.platform.vault.get(path) !== null,
  };

  /** What the search finds in the other Forma files (read once per version of a file, with the links: note/linkindex.ts). */
  searchEntries(): Promise<{ path: string; entries: SearchEntry[] }[]> {
    return this.index.searchEntries(this.own());
  }

  /** The tags of the vault's notes as the app lists them ("#idea"): offered in Forma's tag list too (C2). */
  vaultTags(): string[] {
    return this.platform.links.tags();
  }

  /**
   * The file a link names (Obsidian's own rule: the nearest of that name, or the path; else a Forma file that had that
   * name, FN16), null when there is none. [from]: the file the link is in (the open one).
   */
  resolve(parts: WikiParts, from = this.own()): FileLike | null {
    if (parts.file === '') return null;
    const path = this.resolvePath(parts.file, from);
    return path === null ? null : this.platform.vault.get(path);
  }

  /**
   * The path of the file the name [name] ("Trip.forma" or a path) means in a link of the file [from]; null when there is
   * none. A Forma file name that no file has now means the Forma file that was called so before it was renamed (FN16),
   * among the files read so far (ready, titleOf and backlinkSources read them all).
   */
  resolvePath(name: string, from: string): string | null {
    return this.platform.links.resolve(name, from) ?? this.formerly(name, from);
  }

  /**
   * The path of the file a link with only the name [name] means: the app's own file of that name first (a note RA.md for
   * "RA"), then the Forma file ("RA" is RA.forma: the app looks for no ending but .md). Null when there is neither.
   */
  named(name: string, own = this.own()): string | null {
    if (isForma({ extension: name.slice(name.lastIndexOf('.') + 1) })) return this.resolvePath(name, own);
    return this.resolvePath(`${name}.md`, own) ?? this.resolvePath(name, own) ?? this.resolvePath(`${name}.forma`, own);
  }

  /**
   * The Forma file that was called [name] (FN16). A folder in the link must match; else one in [from]'s folder is taken
   * first. Two or more left (two maps were both once "Untitled"): none, so a link never leads to the wrong map; a click
   * still finds the place by its id (locate).
   */
  private formerly(name: string, from: string): string | null {
    if (!isForma({ extension: name.slice(name.lastIndexOf('.') + 1) })) return null;
    const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
    let hits = this.index.formerly(name);
    if (name.includes('/')) hits = hits.filter((p) => dirOf(p) === dirOf(name));
    else if (hits.length > 1) hits = hits.filter((p) => dirOf(p) === dirOf(from));
    return hits.length === 1 ? hits[0] : null;
  }

  /** Reads every Forma file once (per version) when a link names a file that is not there, so its old names are known (FN16). */
  private async learnNames(name: string): Promise<void> {
    if (name !== '' && this.platform.links.resolve(name, this.own()) === null) await this.index.all();
  }

  /**
   * What is known of the other files, to find who links to the open one (note/backlinks.ts): the links of the other Forma
   * files (read once per version of a file) and those of Obsidian notes that point at a place ([[File.forma#^id]]),
   * from Obsidian's own link index.
   */
  async backlinkSources(): Promise<Others> {
    const forma = await this.index.allRefs(this.own());
    await this.index.places(this.own()); // the open file's old names too (FN16): links to them come here
    const notes: NoteRef[] = [];
    for (const l of this.platform.links.placeLinks()) notes.push({ path: l.path, link: l.link });
    return { forma, notes, resolve: (name, from) => this.resolvePath(name, from) };
  }

  /** Whether the words of the open file link to the file [path], and the other Forma files whose words do (read first when they changed). */
  async naming(path: string): Promise<{ here: boolean; spaces: string[] }> {
    await this.index.readAll();
    const own = this.own(), root = this.sheet();
    const means = (name: string, from: string): boolean => this.named(linkPath(name, from), from) === path;
    return { here: root !== null && linkedNow(root).some((n) => means(n, own)), spaces: this.index.naming(means, own) };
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
    await this.learnNames(parts.file);
    const own = this.own();
    const file = parts.file === '' ? null : this.resolve(parts);
    if (parts.file === '' || file?.path === own) return this.here().find((p) => p.id === parts.id)?.title ?? null;
    if (!file || !isForma(file)) return null;
    const place = (await this.index.places(file.path))?.find((p) => p.id === parts.id);
    return place ? `${place.title} (${baseName(file.path)})` : null;
  }

  /** The same for the text of another file, [path] (an .md that a note box shows): names are what they are from there. */
  of(path: string): LinkSource {
    return { search: (q) => this.search(q, path), label: (t) => this.label(t, path), ready: (t) => this.ready(t), claim: (c) => this.claim(c) };
  }

  async search(query: string, from?: string): Promise<LinkHit[]> {
    const own = this.own();
    const q = query.trim();
    const files = q === '' ? [] : await this.index.all();
    const notes = q === '' ? [] : this.platform.vault.list(['md']).map((f) => ({
      path: f.path,
      link: this.platform.links.textFor(f.path, from ?? own),
    }));
    const here = this.here(true);
    const taken = new Set(here.filter((p) => p.line && p.id !== '' || p.alias).map((p) => p.id));
    return hitsFor(query, { here, files, notes }, own, () => newLineId(taken, randomId));
  }

  async ready(target: string): Promise<void> {
    const parts = parseWiki(target);
    if (parts.id !== null) await this.learnNames(parts.file);
    const file = parts.id === null || parts.file === '' ? null : this.resolve(parts);
    if (file && isForma(file)) await this.index.places(file.path);
  }

  label(target: string, from?: string): string | null {
    const parts = parseWiki(target);
    if (parts.id === null) return null;
    const own = this.own();
    const file = parts.file === '' ? null : this.resolve(parts, from);
    if (parts.file === '' || file?.path === own) return this.here().find((p) => p.id === parts.id)?.title ?? null;
    if (!file || !isForma(file)) return null;
    const place = this.index.peek(file.path)?.find((p) => p.id === parts.id);
    return place ? `${baseName(file.path)} › ${place.title}` : null;
  }
}
