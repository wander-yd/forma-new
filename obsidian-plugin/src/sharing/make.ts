// Makes the clean copy (share/copy.ts) of a Forma file of this vault, as it is now, unsaved changes too: from the one
// document every tab of the file shares, with the words of its .md files in it. Of the files behind its doors only those
// that the owner ticked are read. It reads; nothing is written or sent.

import { fileKind } from '../attach/embed';
import { type Size, imageSize } from '../attach/imagesize';
import type { Files } from '../core/files';
import type { Links, Vault } from '../core/platform';
import type { DoorRef } from '../doorkey';
import { type Behind, type ShareCopy, makeCopy } from '../share/copy';
import { LIMITS } from '../share/wire';
import type { MapStore } from '../store/mapstore';
import { indexTopics } from '../xmind';
import { type Print, printOf } from './changes';

export interface MakeFrom {
  /** The document of the file at a path, and giving it back (store/registry.ts openWhole). */
  stores: { openWhole(path: string): Promise<Pick<MapStore, 'doc'>>; release(store: Pick<MapStore, 'doc'>): void };
  files: Pick<Files, 'readBytes'>;
  vault: Pick<Vault, 'get'>;
  links: Pick<Links, 'resolve'>;
  /** Where the file of a door is now (note/linkindex.ts fileOf: its path, or wherever its central Node went); null: nowhere. */
  index: { fileOf(file: string, id: string, here: string): Promise<string | null> };
}

/**
 * What the owner chose to send along (the Share window). [with]: the files behind doors that go, each by its path and the
 * id of its central Node (a copy of a file has the same id: only the path tells them apart). [without]: the file cards'
 * files that stay, by path and size (the size finds one that was renamed).
 */
export interface Choices { with: { id: string; file: string }[]; without: { path: string; size: number }[] }
export const NO_CHOICES: Choices = { with: [], without: [] };

const endOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1).toLowerCase();
/** Is the file [f] one that the owner keeps here? */
export const staysHere = (without: Choices['without'], f: { path: string; size: number }): boolean =>
  without.some((w) => w.path === f.path || (w.size === f.size && endOf(w.path) === endOf(f.path)));
/** Is it too large to be sent at all? */
export const tooLarge = (size: number): boolean => size > LIMITS.file;

/** One thing of the Share window that can be ticked: a file card's file ([key]: its path), or the file behind a door ([key]: the id of its central Node, [file]: its path). */
export interface Choice { kind: 'file' | 'door'; key: string; size?: number; file?: string }

/** [choices] with [what] ticked ([on]) or not. */
export function choose(choices: Choices, what: Choice, on: boolean): Choices {
  if (what.kind === 'door') {
    const tick = { id: what.key, file: what.file ?? '' }, rest = choices.with.filter((w) => w.id !== tick.id || w.file !== tick.file);
    return { with: on ? [...rest, tick] : rest, without: choices.without };
  }
  const f = { path: what.key, size: what.size ?? 0 };
  return { with: choices.with, without: on ? choices.without.filter((w) => !staysHere([w], f)) : [...choices.without.filter((w) => w.path !== f.path), f] };
}

/** A door's file, as the Share window lists it. [on]: it goes along. */
export interface DoorPick { id: string; file: string; title: string; found: boolean; on: boolean }

export interface Made extends ShareCopy {
  /** What it was made with. */
  choices: Choices;
  /** The files behind the doors of the copy, once each. */
  picks: DoorPick[];
  /** Their paths, for those that go. */
  behind: string[];
  /** The path of the .forma file, and the id of its central Node. */
  file: string;
  space: string;
  /** The ids of all its Nodes, those that stay here too. */
  ids: ReadonlySet<string>;
  /** To compare it with what was sent. */
  print: Print;
}

export class CopyMaker {
  /** The own size of each picture, by path, change and length. Reading it needs the file, so it is kept. */
  private readonly sizes = new Map<string, Size | null>();

  constructor(private readonly from: MakeFrom) {}

  async make(path: string, choices: Choices = NO_CHOICES): Promise<Made> {
    const { stores, files, vault, links, index } = this.from;
    const store = await stores.openWhole(path);
    /** The files behind doors that go, as they are opened. */
    const held: { file: string; store: Pick<MapStore, 'doc'> }[] = [];
    /** Where each door leads (null: its file is not found). */
    const places = new Map<string, string | null>();
    const key = (d: DoorRef): string => `${d.id}\n${d.file}`;
    /** The files that the doors of each central Node lead to (more than one: a file was copied). */
    const targets = new Map<string, Set<string>>();
    /** What was ticked, with the path a renamed file has now. */
    const ticks = choices.with.map((w) => ({ ...w }));
    /** Is the file [to], behind a door to central Node [id], ticked? By its path; or, that path being gone, when it is the only file with that Node. */
    const ticked = (id: string, to: string): boolean => {
      if (ticks.some((w) => w.id === id && w.file === to)) return true;
      const renamed = targets.get(id)?.size === 1 ? ticks.find((w) => w.id === id && !vault.get(w.file)) : undefined;
      if (renamed) renamed.file = to;
      return renamed !== undefined;
    };
    try {
      for (;;) {
        // The copy says how large each picture is drawn, also where its line does not: with a size missing the first time
        // and there the next, the same space would look changed. So all are read before the copy counts.
        const wanted = new Map<string, string>(), bytes = new Map<string, number>();
        const sheet = store.doc.sheets[0], going = new Set([path, ...held.map((h) => h.file)]);
        const made = makeCopy({
          sheet, file: path, otherSheets: store.doc.sheets.length - 1,
          behind: held.map((h): Behind => ({ file: h.file, sheet: h.store.doc.sheets[0], otherSheets: h.store.doc.sheets.length - 1 })),
          opens: (door) => { const to = places.get(key(door)); return to && going.has(to) ? to : null; },
          sends: (f) => !tooLarge(f.size) && !staysHere(choices.without, f),
          look: (link, from) => {
            const f = vault.get(links.resolve(link, from ?? path) ?? link);
            if (!f) return null;
            const k = `${f.path}\n${f.mtime}\n${f.size}`;
            if (fileKind(f.path) === 'image' && !this.sizes.has(k)) wanted.set(k, f.path);
            bytes.set(f.path, f.size);
            return { path: f.path, size: f.size, natural: this.sizes.get(k) ?? null };
          },
        });
        // Only a door that is in the copy can bring its file: one inside what stays here brings nothing.
        let more = false;
        const lost: string[] = [];
        for (const { door } of made.doors) {
          if (places.has(key(door))) continue;
          const to = await index.fileOf(door.file, door.id, '');
          places.set(key(door), to);
          if (to !== null && to !== path) targets.set(door.id, (targets.get(door.id) ?? new Set()).add(to));
          more = true;
        }
        if (more) continue; // (all of them are found before any counts: a tick may depend on how many files have its Node)
        for (const { door } of made.doors) {
          let to = places.get(key(door)) ?? null;
          if (to === path) continue;
          if (to === null ? !ticks.some((w) => w.id === door.id && w.file === door.file) : !ticked(door.id, to)) continue;
          if (to !== null && !going.has(to)) {
            const file = to, s = await stores.openWhole(file).catch(() => null);
            if (s) { held.push({ file, store: s }); going.add(file); more = true; }
            else { places.set(key(door), to = null); more = true; }
          }
          if (to === null) lost.push(door.file);
        }
        if (more) continue;
        if (wanted.size === 0) {
          // (A picture is told from another by its length and what is cut off it: a new name or place is no change.)
          const pictures = new Map(made.pictures.map((p) => [p.name, `${bytes.get(p.path)} ${JSON.stringify(p.crop)}`]));
          const picks = new Map<string, DoorPick>();
          for (const { door, title } of made.doors) {
            const to = places.get(key(door)) ?? null;
            const file = to ?? door.file, row = `${door.id}\n${file}`;
            if (to === path || picks.has(row)) continue; // (a door back to the space that is shared: that goes anyway)
            picks.set(row, { id: door.id, file, title, found: to !== null, on: to !== null && going.has(to) });
          }
          const absent = [...made.absent, ...new Set(lost)];
          return {
            ...made, absent, report: { ...made.report, missing: absent.length }, file: path, space: sheet.rootTopic.id,
            ids: new Set(indexTopics(sheet.rootTopic).topics.keys()), print: printOf(made.copy, { pictures, absent }),
            choices: { with: ticks, without: choices.without }, picks: [...picks.values()], behind: held.map((h) => h.file),
          };
        }
        for (const [k, picture] of wanted) this.sizes.set(k, await files.readBytes(picture).then(imageSize, () => null));
      }
    } finally {
      stores.release(store);
      for (const h of held) stores.release(h.store);
    }
  }
}
