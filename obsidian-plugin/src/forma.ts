// The .forma file: the same zip as an .xmind file (content.json, metadata.json, manifest.json) plus a
// forma.json that says which Forma format wrote it. Forma still opens .xmind files; "Convert to .forma"
// makes a copy and leaves the .xmind alone. Xmind itself is not expected to open a .forma file.

import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { Files } from './core/files';
import { TREE_KEY, type TreeMark } from './pagetree';
import { type RawTopic, MapSnapshot, XmindDoc, XmindError, newXmind, readXmind, writePacked } from './xmind';
import { FRAME_KEY, isFreeFrame } from './framekey';

/** The format version this build writes and reads. Raise it when a change would break older Forma builds. */
export const FORMA_VERSION = 1;

/** The extensions Forma opens: .forma (what it writes) and .xmind (opened as is, convertible). */
export const MAP_EXTENSIONS = ['forma', 'xmind'];

export interface FormaInfo {
  format: 'forma';
  version: number;
  /** Set on a converted file: where it came from. */
  convertedFrom?: string;
}

function infoBytes(extra: Partial<FormaInfo> = {}): Uint8Array<ArrayBuffer> {
  const info: FormaInfo = { format: 'forma', version: FORMA_VERSION, ...extra };
  return strToU8(JSON.stringify(info)) as Uint8Array<ArrayBuffer>;
}

/** The forma.json of a document, or null for a plain .xmind. Throws for a file from a newer Forma. */
export function formaInfo(doc: XmindDoc): FormaInfo | null {
  const raw = doc.entries['forma.json'];
  if (!raw) return null;
  let info: FormaInfo;
  try {
    info = JSON.parse(strFromU8(raw));
  } catch {
    throw new XmindError('forma.json is damaged');
  }
  if (typeof info.version !== 'number') throw new XmindError('forma.json has no version');
  if (info.version > FORMA_VERSION) {
    throw new XmindError(`made by a newer Forma (format ${info.version}); update the plugin to open it`);
  }
  return info;
}

/** Reads a .forma or .xmind file. Throws XmindError (unreadable, or from a newer Forma). */
export function readMap(bytes: Uint8Array): XmindDoc {
  const doc = readXmind(bytes);
  formaInfo(doc);
  for (const sheet of doc.sheets) plainInTrees(sheet.rootTopic);
  return doc;
}

/**
 * A free frame stands on the space only. An older Forma, which draws one as a plain Node, can let it into a tree: there it is
 * a plain Node from then on, with its words, and the field goes (so nothing else has to ask where a Node is). So it is with
 * one that got Nodes under it, or it would be a frame again, its words out of sight, once they are gone.
 */
function plainInTrees(root: RawTopic): void {
  const visit = (t: RawTopic, free: boolean): void => {
    if (FRAME_KEY in t && (!free || !isFreeFrame(t))) delete t[FRAME_KEY];
    for (const [list, kids] of Object.entries(t.children ?? {})) if (Array.isArray(kids)) for (const k of kids as RawTopic[]) visit(k, t === root && list === 'detached');
  };
  visit(root, true);
}

/** Bytes to save for `doc`; a .forma file always carries its forma.json. */
export function writeMap(doc: XmindDoc, ext: string): Uint8Array {
  return packMap(snapshotMap(doc, ext));
}

/**
 * The map as it is now, cheap to take (the sheets as text, the other files by reference: they are replaced, never changed
 * in place) and later made into bytes with packMap(); the compressing is the costly part (Q2).
 */
export function snapshotMap(doc: XmindDoc, ext: string): MapSnapshot {
  return { entries: otherFiles(doc, ext), content: JSON.stringify(doc.sheets) };
}

/** The files of the map other than its sheets, as they are now (by reference); a .forma file always carries its forma.json. */
export function otherFiles(doc: XmindDoc, ext: string): Record<string, Uint8Array> {
  if (ext === 'forma' && !doc.entries['forma.json']) doc.entries['forma.json'] = infoBytes();
  return { ...doc.entries };
}

/** The bytes of a snapshot: the same bytes writeMap() makes. */
export function packMap(snap: MapSnapshot): Uint8Array {
  return writePacked(snap.entries, snap.content);
}

/** A new, empty .forma mind map (a central Node). */
export function newForma(): Uint8Array {
  return newFormaOf();
}

/**
 * A new, empty .forma page (src/page.ts), made at [now]: what a new Forma space is (docs/design/page-space.md). [place]:
 * its place in the page list (a new page made from the list, page-tree.md §6), on its root from the start.
 */
export function newFormaPage(now: Date = new Date(), place?: TreeMark): Uint8Array {
  if (!place) return newFormaOf(now);
  const doc = readMap(newFormaOf(now));
  doc.sheets[0].rootTopic[TREE_KEY] = { ...(place.parent ? { parent: place.parent } : {}), rank: place.rank };
  return writeMap(doc, 'forma');
}

function newFormaOf(page?: Date): Uint8Array {
  const entries = unzipSync(newXmind(page));
  entries['forma.json'] = infoBytes();
  return zipSync(entries, { level: 6 });
}

/** A .forma copy of an .xmind file's bytes: every entry kept, forma.json added. */
export function xmindToForma(bytes: Uint8Array): Uint8Array {
  const doc = readXmind(bytes); // refuses what Forma cannot read
  if (doc.entries['forma.json']) throw new XmindError('already a Forma file');
  const out = zipSync({ ...doc.entries, 'forma.json': infoBytes({ convertedFrom: 'xmind' }) }, { level: 6 });
  // Nothing may be lost: the copy reads back to the same sheets and the same files.
  const back = readXmind(out); // (as it is written: readMap may leave out a field that means nothing any more)
  const same = JSON.stringify(back.sheets) === JSON.stringify(doc.sheets)
    && Object.keys(doc.entries).every((k) => back.entries[k] && strFromU8(back.entries[k], true) === strFromU8(doc.entries[k], true));
  if (!same) throw new XmindError('the converted copy differs from the original; nothing was written');
  return out;
}

/** `Name.forma`, or `Name 1.forma`, … when taken, next to the original. */
export async function formaPathFor(files: Pick<Files, 'exists'>, xmindPath: string): Promise<string> {
  const base = xmindPath.replace(/\.xmind$/i, '');
  let path = `${base}.forma`;
  for (let i = 1; await files.exists(path); i++) path = `${base} ${i}.forma`;
  return path;
}

/** Converts `xmindPath` to a new .forma file beside it; the .xmind is read, never changed. Returns the new path. */
export async function convertToForma(files: Files, xmindPath: string): Promise<string> {
  if (!/\.xmind$/i.test(xmindPath)) throw new XmindError('only .xmind files can be converted');
  const out = xmindToForma(await files.readBytes(xmindPath));
  const path = await formaPathFor(files, xmindPath);
  await files.writeBytes(path, out);
  return path;
}
