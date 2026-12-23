// An attachment Forma still shows was deleted (by Obsidian, which cannot see links inside a .forma file, by another app
// or by sync): say so, and put it back from the vault's trash when the person says. Forma cannot act before a delete.
// Also on opening a space: files it shows that are missing and lie in the trash (deleted while Forma was not running).
// No page, no Obsidian: the vault and the notice come in through PutBackHost.

import type { RawTopic } from '../xmind';
import { FileStamp, TrashFile, attachmentsIn, couldBeCopyOf, isAttachment, linkPath, means, trashCopy } from './inuse';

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
  /** Makes the file [to] a copy of [from] (in the trash, which keeps it); false, and nothing written, when [to] is there. */
  restore(from: string, to: string): Promise<boolean>;
  folderExists(path: string): boolean;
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
  /** What each space uses, read again only when the file changed. */
  private readonly used = new Map<string, { version: string; targets: string[] }>();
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
      for (const target of (await this.targets(map)) ?? []) {
        if (this.host.resolve(target, map) !== null) continue;
        for (const path of gone.keys()) {
          if (!means(linkPath(target, map), path)) continue;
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
    const targets = await this.targets(map);
    if (targets === null) { // not readable now (half synced): look again the next time
      if (asked) this.host.tell(`could not read ${spaceName(map)}.`, null);
      return;
    }
    this.looked.add(map);
    const missing = targets.filter((t) => this.host.resolve(t, map) === null);
    const back: Back[] = [];
    if (missing.length > 0) {
      const trash = await this.host.trashFiles();
      for (const target of missing) {
        const path = linkPath(target, map);
        const from = trashCopy(await this.stamped(trash, path), path, null);
        if (from === null) continue;
        const to = await this.where(target, map);
        if (to !== null) back.push({ from, to });
      }
    }
    if (back.length === 0) {
      if (asked) this.host.tell(missing.length === 0 ? `${spaceName(map)} has no missing attachment.` : `nothing in this vault's .trash can be taken for ${list(missing.map(nameOf))} for certain. Look in .trash.`, null);
      return;
    }
    const one = back.length === 1;
    this.offer(`${list(back.map((b) => nameOf(b.to)))}, shown in ${spaceName(map)}, ${one ? 'is' : 'are'} in the trash.`, back);
  }

  /** Where the missing file of the link [target] belongs, so that the link means it again (null: cannot be told). */
  private async where(target: string, map: string): Promise<string | null> {
    const path = linkPath(target, map);
    const slash = path.lastIndexOf('/');
    // A link with its folders: that place, when the folder is there (else the link may be only the end of a path).
    if (slash >= 0 && this.host.folderExists(path.slice(0, slash))) return path;
    const usual = await this.host.attachmentPath(nameOf(path), map);
    return means(path, usual) ? usual : null;
  }

  /** The attachments the space [map] uses (null: it cannot be read). */
  private async targets(map: string): Promise<string[] | null> {
    const stamp = await this.host.stat(map);
    const version = stamp ? `${stamp.mtime}:${stamp.size}` : '';
    const hit = this.used.get(map);
    if (hit && version !== '' && hit.version === version) return hit.targets;
    const roots = await this.host.roots(map);
    if (!roots) return null;
    const targets = attachmentsIn(roots);
    this.used.set(map, { version, targets });
    return targets;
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
    const done: string[] = [], there: string[] = [], failed: string[] = [];
    for (const { from, to } of back) {
      try { (await this.host.restore(from, to) ? done : there).push(nameOf(to)); } catch { failed.push(nameOf(to)); }
    }
    const said: string[] = [];
    if (done.length > 0) said.push(`put back ${done.length === 1 ? done[0] : `${done.length} files`}.`);
    if (there.length > 0) said.push(`left alone, a file of that name is there already: ${list(there)}.`);
    if (failed.length > 0) said.push(`could not put back ${list(failed)}. Look in .trash.`);
    this.host.tell(said.join(' '), null);
  }
}
