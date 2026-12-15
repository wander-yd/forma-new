// Obsidian adapter for Forma Core storage (src/core/files.ts). The only place module files are read or written.
// Text goes through vault.adapter (as the Daywheel always did); binary goes through the vault (readBinary,
// modifyBinary, createBinary) so Obsidian's file list and sync see .xmind changes.

import { Vault } from 'obsidian';
import { Files } from '../core/files';

const buffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

export class ObsidianFiles implements Files {
  constructor(private vault: Vault) {}

  exists(path: string): Promise<boolean> { return this.vault.adapter.exists(path); }
  read(path: string): Promise<string> { return this.vault.adapter.read(path); }
  write(path: string, data: string): Promise<void> { return this.vault.adapter.write(path, data); }
  mkdir(path: string): Promise<void> { return this.vault.adapter.mkdir(path); }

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
}
