// An attachment Forma still shows was deleted (by Obsidian, which cannot see links inside a .forma file, by another app
// or by sync): say so, and put it back from the vault's trash when the person says. Forma cannot act before a delete.
// Also on opening a space: files it shows that are missing and lie in the trash (deleted while Forma was not running).
// No page, no Obsidian: the vault and the notice come in through PutBackHost.

import type { RawTopic } from '../xmind';
import { FileStamp, TrashFile, attachmentsIn, couldBeCopyOf, isAttachment, means, trashCopy } from './inuse';

export interface PutBackHost {
  /** The Forma files of the vault. */
  maps(): string[];
  /** The root topics of the sheets of [path] (null: it cannot be read). */
  roots(path: string): Promise<RawTopic[] | null>;
  /** The file the link [target] written in [from] means, null when there is none. */
  resolve(target: string, from: string): string | null;
  /** The paths of the files in the vault's trash folder. */
  trashFiles(): Promise<string[]>;
  stat(path: string): Promise<FileStamp | null>;
  /** Makes the file [to] a copy of [from] (in the trash, which keeps it); leaves a file that is there already. */
  restore(from: string, to: string): Promise<void>;
  /** Where Obsidian would put an attachment [name] of the space [from]. */
  attachmentPath(name: string, from: string): Promise<string>;
  tell(message: string, button: { label: string; run: () => void } | null): void;
  later(job: () => void, ms: number): void;
}

/** Deletes that come together (a folder, a note and its pictures) are told as one; a file sync writes again is back by then. */
export const SETTLE_MS = 2000;

interface Back { from: string; to: string }

const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const spaceName = (path: string): string => nameOf(path).replace(/\.(forma|xmind)$/i, '');
const list = (names: string[]): string => (names.length <= 2 ? names.join(' and ') : `${names[0]}, ${names[1]} and ${names.length - 2} more`);

export class PutBack {
  private gone = new Map<string, FileStamp>();
  private waiting = false;
  /** Spaces already looked at on opening, once each while Forma runs. */
  private readonly looked = new Set<string>();

  constructor(private readonly host: PutBackHost) {}

  /** The vault says [path] is gone; [stamp] is what it was. */
  deleted(path: string, stamp: FileStamp): void {
    if (!isAttachment(path)) return;
    this.gone.set(path, stamp);
    if (this.waiting) return;
    this.waiting = true;
    this.host.later(() => { void this.check(); }, SETTLE_MS);
  }

  /** Looks at the files deleted since the last look. */
  async check(): Promise<void> {
    this.waiting = false;
    const gone = this.gone;
    this.gone = new Map();
    const users = new Map<string, Set<string>>(); // deleted path -> the spaces that now show nothing
    for (const map of this.host.maps()) {
      const roots = await this.host.roots(map);
      if (!roots) continue;
      for (const target of attachmentsIn(roots)) {
        if (this.host.resolve(target, map) !== null) continue;
        for (const path of gone.keys()) {
          if (!means(target, path)) continue;
          const found = users.get(path) ?? new Set<string>();
          users.set(path, found.add(map));
        }
      }
    }
    if (users.size === 0) return;
    const trash = await this.host.trashFiles();
    const back: Back[] = [];
    for (const path of users.keys()) {
      const from = trashCopy(await this.stamped(trash, path), path, gone.get(path)!);
      if (from !== null) back.push({ from, to: path });
    }
    const paths = [...users.keys()];
    const spaces = [...new Set([...users.values()].flatMap((s) => [...s]).map(spaceName))];
    const one = paths.length === 1;
    const lost = paths.length - back.length;
    let message = `${list(paths.map(nameOf))} ${one ? 'was' : 'were'} deleted, but ${list(spaces)} still ${spaces.length === 1 ? 'shows' : 'show'} ${one ? 'it' : 'them'}.`;
    if (lost > 0) {
      message += ` ${lost === paths.length ? (one ? 'It is' : 'They are') : `${lost} of them ${lost === 1 ? 'is' : 'are'}`} not in this vault's .trash: restore from the computer's recycle bin, or on the device that deleted ${lost === 1 ? 'it' : 'them'}.`;
    }
    this.offer(message, back);
  }

  /**
   * A space was opened: offers back what it shows that is missing and lies in the trash. Once for each space while
   * Forma runs, unless [asked] (the command), which also says when there is nothing to put back.
   */
  async opened(map: string, asked = false): Promise<void> {
    if (!asked && this.looked.has(map)) return;
    this.looked.add(map);
    const roots = await this.host.roots(map);
    const missing = roots ? attachmentsIn(roots).filter((t) => this.host.resolve(t, map) === null) : [];
    const nothing = (): void => { if (asked) this.host.tell(missing.length === 0 ? `${spaceName(map)} has no missing attachment.` : `not found in this vault's .trash: ${list(missing.map(nameOf))}.`, null); };
    if (missing.length === 0) { nothing(); return; }
    const trash = await this.host.trashFiles();
    const back: Back[] = [];
    for (const target of missing) {
      const from = trashCopy(await this.stamped(trash, target), target, null);
      if (from === null) continue;
      back.push({ from, to: target.includes('/') ? target.replace(/^\//, '') : await this.host.attachmentPath(target, map) });
    }
    if (back.length === 0) { nothing(); return; }
    const one = back.length === 1;
    this.offer(`${list(back.map((b) => nameOf(b.to)))}, shown in ${spaceName(map)}, ${one ? 'is' : 'are'} in the trash.`, back);
  }

  private async stamped(trash: string[], path: string): Promise<TrashFile[]> {
    const out: TrashFile[] = [];
    for (const p of trash.filter((t) => couldBeCopyOf(t, path))) {
      const stamp = await this.host.stat(p);
      if (stamp) out.push({ path: p, size: stamp.size, mtime: stamp.mtime });
    }
    return out;
  }

  private offer(message: string, back: Back[]): void {
    if (back.length === 0) { this.host.tell(message, null); return; }
    this.host.tell(message, { label: 'Put back', run: () => { void this.putBack(back); } });
  }

  private async putBack(back: Back[]): Promise<void> {
    const failed: string[] = [];
    for (const { from, to } of back) {
      try { await this.host.restore(from, to); } catch { failed.push(nameOf(to)); }
    }
    const done = back.length - failed.length;
    this.host.tell(failed.length === 0
      ? `put back ${done === 1 ? nameOf(back[0].to) : `${done} files`}.`
      : `could not put back ${list(failed)}. It is still in .trash.`, null);
  }
}
