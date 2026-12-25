// The .md files a note box is turned into and brought back from (docs/design/embedded-markdown.md §5, EM3): making the
// new file, reading one, and taking one to the trash. Kept as small and careful as store/doorfiles.ts, whose job it is
// for map files: a new file is written, read back, and never written over one that is there; one goes to the trash only
// while it still holds the text the map has. What is typed in a box after that is store/mdfile.ts.
// mapview/notefiles.ts decides when; this says how the vault takes it. No page, no Obsidian.

import type { Files } from '../core/files';
import { readMarkdown } from '../note/markdown';
import { wordsOf } from '../note/lines';
import { docName } from '../dockey';
import { isConflictCopy } from './saves';
import { cleanName, fileNameFor } from './filename';
import { seenOf, textSeen } from './fold';

/** What a note box's files need from the plugin. */
export interface NoteFilesDeps {
  files: Pick<Files, 'read' | 'exists' | 'writeBytes' | 'trash'>;
  /** The .md files the vault knows, with their size (bytes). */
  notes(): { path: string; size: number }[];
}

const folderOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '');
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
/** The same text (the mark some editors put at the start of a file is left out). */
export const sameText = (a: string, b: string): boolean => a.replace(/^\uFEFF/, '') === b.replace(/^\uFEFF/, '');

/** A file with fewer letters than this is not known again by its words alone: too many files hold just "- [ ] ". */
const ENOUGH = 20;

export class NoteFiles {
  constructor(private readonly d: NoteFilesDeps) {}

  /**
   * A free path beside the map [near] for the words [text]: named after its first line that has words, "Untitled" without
   * one. A name another note of the vault has, in any folder, is not free: links by that name could lead here from then on.
   */
  async freePath(near: string, text: string): Promise<string> {
    const dir = folderOf(near);
    const known = new Set(this.d.notes().map((f) => docName(f.path).toLowerCase()));
    const taken = (name: string): boolean => known.has(name.toLowerCase());
    const words = readMarkdown(text).blocks.map((b) => wordsOf(b).split('\n')[0]).find((w) => cleanName(w, true) !== '') ?? '';
    const passed = new Set<string>();
    for (;;) {
      const used = (name: string): boolean => passed.has(name) || taken(name);
      const name = fileNameFor(words, used, true) || fileNameFor('Untitled', used, true);
      // (One the vault has not told of yet: just made, or brought by a sync.)
      if (!(await this.d.files.exists(`${dir}${name}.md`))) return `${dir}${name}.md`;
      passed.add(name);
    }
  }

  /** What the file at [path] holds now; null when it cannot be read. */
  async read(path: string): Promise<string | null> {
    try { return await this.d.files.read(path); } catch { return null; }
  }

  /** Is there a file at [path] (one that cannot be read too)? */
  there(path: string): Promise<boolean> { return this.d.files.exists(path); }

  /** Writes the new file [path] with [text] and reads it back: throws when it is not there afterwards, or a file was there. */
  async create(path: string, text: string): Promise<void> {
    if (await this.d.files.exists(path)) throw new Error(`${nameOf(path)} is there already; try again`);
    let back: string | null = null;
    try {
      await this.d.files.writeBytes(path, new TextEncoder().encode(text));
      back = await this.read(path);
    } catch { /* told below */ }
    if (back !== null && sameText(back, text)) return;
    // Nothing half written stays behind; a file that came meanwhile from elsewhere is left alone.
    const there = await this.read(path);
    if (there !== null && text.startsWith(there)) await this.d.files.trash?.(path).catch(() => {});
    throw new Error(`could not write ${nameOf(path)}`);
  }

  /** Moves the file [path] to the trash, only while it holds just [text]: 'other' when it holds something else, 'no trash' where the app has none. */
  async discard(path: string, text: string): Promise<'gone' | 'other' | 'no trash'> {
    const there = await this.read(path);
    if (there === null || !sameText(there, text)) return 'other';
    if (!this.d.files.trash) return 'no trash';
    await this.d.files.trash(path);
    return 'gone';
  }

  /**
   * The file that [file], which is not there any more, is now: the one .md that holds the very text it had when the map
   * was last saved ([last], fold.ts seenOf). One of the same name first, else one of any name when the text is long
   * enough to say which it is. Null when none is, or more than one. [not]: files the map shows already.
   */
  async moved(file: string, last: string, not: ReadonlySet<string>): Promise<string | null> {
    const seen = textSeen(last);
    const length = parseInt(seen.split('-')[0], 36);
    if (!(length >= 0)) return null;
    // (A letter takes one to three bytes; the mark in front three.)
    const fits = this.d.notes().filter((f) => f.path !== file && !not.has(f.path) && !isConflictCopy(f.path) && f.size >= length && f.size <= 3 * length + 3);
    const name = docName(file).toLowerCase();
    const [named, others] = [fits.filter((f) => docName(f.path).toLowerCase() === name), fits.filter((f) => docName(f.path).toLowerCase() !== name)];
    const matching = async (list: { path: string }[]): Promise<string[]> => {
      const out: string[] = [];
      for (const f of list) {
        const text = await this.read(f.path);
        if (text !== null && seenOf(text) === seen) out.push(f.path);
      }
      return out;
    };
    const same = await matching(named);
    if (same.length > 0) return same.length === 1 ? same[0] : null;
    if (length < ENOUGH) return null;
    const any = await matching(others);
    return any.length === 1 ? any[0] : null;
  }
}
