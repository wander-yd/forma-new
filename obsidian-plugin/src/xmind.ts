// Reading and writing .xmind files (a zip with content.json inside).
//
// The JSON is kept as-is and only the fields we change are touched, so a
// save loses nothing that Xmind (or our Flutter app) wrote.

import { randomId } from './core/ids';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';

/** A topic as found in content.json; unknown fields are kept. */
export interface RawTopic {
  id: string;
  title?: string;
  branch?: string; // "folded" when folded
  children?: { attached?: RawTopic[]; [k: string]: unknown };
  [k: string]: unknown;
}

export interface RawSheet {
  id: string;
  title?: string;
  rootTopic: RawTopic;
  [k: string]: unknown;
}

export interface XmindDoc {
  sheets: RawSheet[];
  /** Every zip entry, content.json included (replaced on save). */
  entries: Record<string, Uint8Array>;
}

export class XmindError extends Error {}

export function readXmind(bytes: Uint8Array): XmindDoc {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new XmindError('Not a zip file');
  }
  const content = entries['content.json'];
  if (!content) {
    throw new XmindError('No content.json (old Xmind 8 files are not supported)');
  }
  const sheets = JSON.parse(strFromU8(content)) as RawSheet[];
  if (!Array.isArray(sheets) || !sheets[0]?.rootTopic) {
    throw new XmindError('content.json has no sheets');
  }
  return { sheets, entries };
}

export function writeXmind(doc: XmindDoc): Uint8Array {
  return writePacked(doc.entries, JSON.stringify(doc.sheets));
}

/** A map at one moment, ready to be compressed later: its other files and its sheets as text. */
export interface MapSnapshot {
  entries: Record<string, Uint8Array>;
  /** The sheets (content.json) as text. */
  content: string;
}

/** The zip of [entries] with [content] as content.json. */
export function writePacked(entries: Record<string, Uint8Array>, content: string): Uint8Array {
  return zipSync({ ...entries, 'content.json': strToU8(content) }, { level: 6 });
}

export function attached(t: RawTopic): RawTopic[] {
  return t.children?.attached ?? [];
}

export function isFolded(t: RawTopic): boolean {
  return t.branch === 'folded';
}

/** Floating topics (Xmind "detached" children, normally only on the root). */
export function detachedOf(t: RawTopic): RawTopic[] {
  return (t.children?.detached as RawTopic[] | undefined) ?? [];
}

/** Finds a topic among attached and floating (detached) topics. */
export function findTopic(root: RawTopic, id: string): RawTopic | null {
  if (root.id === id) return root;
  for (const c of [...attached(root), ...detachedOf(root)]) {
    const f = findTopic(c, id);
    if (f) return f;
  }
  return null;
}

/** Random id like the ones Xmind writes (26 lowercase letters and digits). */
const newId = (): string => randomId(26);

/** A new, empty mind map: one sheet with one central topic. Opens in Forma and in the Xmind app. */
export function newXmind(): Uint8Array {
  const sheets: RawSheet[] = [{
    id: newId(),
    class: 'sheet',
    title: 'Sheet 1',
    rootTopic: { id: newId(), class: 'topic', title: 'Central Node', structureClass: 'org.xmind.ui.map.unbalanced' },
  }];
  const metadata = { dataStructureVersion: '2', creator: { name: 'Forma' }, layoutEngineVersion: '3' };
  const manifest = { 'file-entries': { 'content.json': {}, 'metadata.json': {} } };
  return zipSync({
    'content.json': strToU8(JSON.stringify(sheets)),
    'metadata.json': strToU8(JSON.stringify(metadata)),
    'manifest.json': strToU8(JSON.stringify(manifest)),
  }, { level: 6 });
}
