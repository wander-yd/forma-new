// For smoke/winapp.mjs: the other program that has the same folder open, as Obsidian with the plugin is: the plugin's own saving
// code (src/store/) and turns (src/obsidian/turns.ts) over the real disk. Obsidian writes a file in place, not whole at once
// as the app does, and tells of changes a little later; so does this.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { watch } from 'node:fs';
import path from 'node:path';
import timers from 'node:timers';
import type { Files } from '../src/core/files';
import { addChild } from '../src/edit';
import { newForma, readMap, writeMap } from '../src/forma';
import { textToNote } from '../src/note';
import { FileTurns } from '../src/obsidian/turns';
import { MapStores } from '../src/store/registry';
import { MemoryVersions } from '../src/store/saves';
import { type RawTopic, attached, findTopic } from '../src/xmind';

const root = (bytes: Uint8Array): RawTopic => readMap(bytes).sheets[0].rootTopic;

/** The titles of all Nodes in [bytes]. */
export const titles = (bytes: Uint8Array): string[] => { const all = (t: RawTopic): string[] => [t.title ?? '', ...attached(t).flatMap(all)]; return all(root(bytes)); };

/** A map with [kids] under the central Node, and a note box for each of [boxes] or, when it begins with "![[", a file put straight on the space. */
export function sample(kids: string[], boxes: string[] = []): Uint8Array {
  const doc = readMap(newForma()), top = doc.sheets[0].rootTopic;
  top.title = 'Central';
  for (const t of kids) findTopic(top, addChild(top, top.id)!)!.title = t;
  boxes.forEach((text, i) => {
    const n = text.startsWith('![[') ? ({ title: text, formaFile: {} } as unknown as RawTopic) : textToNote(text);
    n.id = `box${i}`;
    n.position = { x: 60 + 420 * i, y: 300 };
    ((top.children ??= {}).detached ??= []).push(n);
  });
  return writeMap(doc, 'forma');
}

export class Other {
  readonly told: string[] = [];
  private readonly stores: MapStores;
  private readonly watcher: { close(): void };

  constructor(folder: string, locks: string) {
    const turns = new FileTurns({ fs, path, crypto, timers }, folder, locks);
    const at = (p: string): string => path.join(folder, p);
    const files: Files = {
      exists: (p) => fs.access(at(p)).then(() => true, () => false),
      read: (p) => fs.readFile(at(p), 'utf8'),
      write: (p, text) => fs.writeFile(at(p), text),
      mkdir: async (p) => { await fs.mkdir(at(p), { recursive: true }); },
      readBytes: async (p) => new Uint8Array(await fs.readFile(at(p))),
      writeBytes: (p, b) => fs.writeFile(at(p), b),
      modified: async (p) => (await fs.stat(at(p)).catch(() => null))?.mtimeMs ?? null,
      list: async (p) => (await fs.readdir(at(p), { withFileTypes: true })).filter((e) => e.isFile()).map((e) => (p ? `${p}/${e.name}` : e.name)),
      trash: (p) => fs.rm(at(p), { force: true }),
      exclusive: (p, work) => turns.run(p, work),
    };
    this.stores = new MapStores(files, (_p, m) => this.told.push(m), { versions: new MemoryVersions(), wait: (ms) => new Promise((r) => { setTimeout(r, ms); }) });
    this.watcher = watch(folder, (_e, name) => { if (name?.endsWith('.forma') && !name.startsWith('.')) setTimeout(() => this.stores.changedOutside(name), 100); });
  }

  /** Adds a Node called [title] under the central one of the map at [file], as a person does there. */
  async add(file: string, title: string): Promise<void> {
    const store = await this.stores.open(file);
    store.edit((doc) => { const top = doc.sheets[0].rootTopic; findTopic(top, addChild(top, top.id)!)!.title = title; return true; });
  }
  async titles(file: string): Promise<string[]> { return titles(writeMap((await this.stores.open(file)).doc, 'forma')); }
  settled(): Promise<void> { return this.stores.settled(); }
  close(): void { this.watcher.close(); }
}
