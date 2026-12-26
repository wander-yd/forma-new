// Obsidian adapter for Forma Core storage (src/core/files.ts). The only place module files are read or written.
// Text goes through vault.adapter (as the Daywheel always did); binary goes through the vault (readBinary,
// modifyBinary, createBinary) so Obsidian's file list and sync see .xmind changes.

import { FileManager, Platform, TFile, Vault, requireApiVersion } from 'obsidian';
import { Files } from '../core/files';
import { pageNodeSide } from './fileout';
import { type FileTurns, fileTurns } from './turns';

const buffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/** The turns at the files of each vault: one for all that write there. Null on a phone. */
const turns = new WeakMap<Vault, FileTurns | { none: true }>();
function turnsOf(vault: Vault): FileTurns | null {
  let t = turns.get(vault);
  if (!t) {
    const folder = (vault.adapter as { getBasePath?(): string }).getBasePath?.();
    turns.set(vault, (t = (Platform.isMobile ? null : fileTurns(pageNodeSide(), folder)) ?? { none: true }));
  }
  return 'none' in t ? null : t;
}

export class ObsidianFiles implements Files {
  /** [fileManager]: only needed to move files to the trash (it follows the person's trash setting). */
  constructor(private vault: Vault, private fileManager?: FileManager) {}

  exists(path: string): Promise<boolean> { return this.vault.adapter.exists(path); }
  read(path: string): Promise<string> { return this.vault.adapter.read(path); }
  write(path: string, data: string): Promise<void> { return this.vault.adapter.write(path, data); }
  mkdir(path: string): Promise<void> { return this.vault.adapter.mkdir(path); }

  exclusive<T>(path: string, work: () => Promise<T>): Promise<T> {
    const t = turnsOf(this.vault);
    return t ? t.run(path, work) : work();
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const file = this.vault.getFileByPath(path);
    if (!file) throw new Error(`${path} not found`);
    return new Uint8Array(await this.vault.readBinary(file));
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    const file = this.vault.getFileByPath(path);
    if (file) await this.vault.modifyBinary(file, buffer(data));
    else await this.vault.createBinary(path, buffer(data));
  }

  async process(path: string, change: (now: string) => string): Promise<void> {
    const file = this.vault.getFileByPath(path);
    if (!file) throw new Error(`${path} not found`);
    await this.vault.process(file, change);
  }

  async modified(path: string): Promise<number | null> {
    return this.vault.getFileByPath(path)?.stat.mtime ?? null;
  }

  async list(folder: string): Promise<string[]> {
    const dir = folder === '' ? this.vault.getRoot() : this.vault.getFolderByPath(folder);
    return (dir?.children ?? []).filter((f): f is TFile => f instanceof TFile).map((f) => f.path);
  }

  folders(): string[] {
    const v = this.vault as Vault & { getAllFolders?(includeRoot?: boolean): { path: string }[] };
    if (typeof v.getAllFolders === 'function') return v.getAllFolders(false).map((f) => f.path).filter((p) => p !== '' && p !== '/');
    const out = new Set<string>();
    for (const f of this.vault.getFiles()) for (let d = f.parent?.path ?? ''; d !== '' && d !== '/' && !out.has(d); d = d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '') out.add(d);
    return [...out];
  }

  /** Obsidian's own rename, so links in notes, canvases and bookmarks follow (when the person keeps that setting on). */
  async rename(from: string, to: string): Promise<void> {
    const file = this.vault.getFileByPath(from);
    if (!file) throw new Error(`${from} not found`);
    if (!this.fileManager) throw new Error('no file manager');
    await this.fileManager.renameFile(file, to);
  }

  /** Obsidian's own delete: its "Confirm file deletion" question when the person keeps it on, then its trash setting. */
  async remove(path: string): Promise<boolean> {
    const file = this.vault.getFileByPath(path);
    if (!file) return true;
    if (!this.fileManager) throw new Error('no file manager');
    if (!(await this.fileManager.promptForDeletion(file))) return false;
    // (Obsidian deletes the file once the question is answered yes; where it did not, it goes here.)
    if (this.vault.getFileByPath(path)) await this.trash(path);
    return true;
  }

  async trash(path: string): Promise<void> {
    const file = this.vault.getFileByPath(path);
    if (!file) return;
    // The person's trash setting (Obsidian's or the system's) where Obsidian can say it, else the system's trash.
    if (this.fileManager && requireApiVersion('1.6.6')) await this.fileManager.trashFile(file);
    else await this.vault.trash(file, true);
  }
}
