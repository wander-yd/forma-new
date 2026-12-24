// Reading and writing .xmind files (a zip with content.json inside).
//
// The JSON is kept as-is and only the fields we change are touched, so a
// save loses nothing that Xmind (or our Flutter app) wrote.

import { randomId } from './core/ids';
import { PAGE_KEY, newPageMark } from './page';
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

/** The Nodes of the summaries over [t]'s children (src/spans.ts: which children each is about). */
export function summariesOf(t: RawTopic): RawTopic[] {
  const list = t.children?.summary;
  return Array.isArray(list) ? (list as RawTopic[]) : [];
}

/** The child lists a Node is in, in the order they are searched: a branch, a floating Node, the Node of a summary. */
export type ChildList = 'attached' | 'detached' | 'summary';
export const CHILD_LISTS: readonly ChildList[] = ['attached', 'detached', 'summary'];
export const childrenIn = (t: RawTopic, list: ChildList): RawTopic[] => (list === 'attached' ? attached(t) : list === 'detached' ? detachedOf(t) : summariesOf(t));

/** Finds a topic among attached, floating (detached) and summary topics. */
export function findTopic(root: RawTopic, id: string): RawTopic | null {
  if (root.id === id) return root;
  for (const list of CHILD_LISTS) {
    for (const c of childrenIn(root, list)) {
      const f = findTopic(c, id);
      if (f) return f;
    }
  }
  return null;
}

/** Where a Node hangs: under [parent], in one of its lists. */
export interface TopicPlace { parent: RawTopic; list: ChildList }

/**
 * Every Node of the map by id, and where it hangs, found in one walk. For an operation on many Nodes at once (select
 * all, then set a priority, delete, drag, fold): findTopic and parentOf walk the whole map for each id, so a selection
 * of n Nodes costs n times the map. The map shows the tree as it was when it was made: an operation that moves or
 * removes Nodes keeps it true for what it moved (edit.ts does), or looks at ancestors through [parents] before each step.
 * An id that appears twice (a damaged file) gives the first one in map order, as findTopic does.
 */
export interface TopicIndex {
  topics: Map<string, RawTopic>;
  parents: Map<string, TopicPlace>;
}

/** From this many ids on, an operation on a selection builds the map first (a walk of the whole map is dearer than a search or two). */
export const MANY_IDS = 8;

/** The Nodes of [ids] that exist, in the order of [ids]: by [index] when there is one (or many ids), else by searching. */
export function topicsOf(root: RawTopic, ids: readonly string[], index?: TopicIndex): RawTopic[] {
  const at = index ?? (ids.length > MANY_IDS ? indexTopics(root) : undefined);
  const out: RawTopic[] = [];
  for (const id of ids) {
    const t = at ? at.topics.get(id) : findTopic(root, id);
    if (t) out.push(t);
  }
  return out;
}

export function indexTopics(root: RawTopic): TopicIndex {
  const topics = new Map<string, RawTopic>([[root.id, root]]);
  const parents = new Map<string, TopicPlace>();
  // Depth first, list by list, in the order findTopic and parentOf search.
  const walk = (t: RawTopic): void => {
    for (const list of CHILD_LISTS) {
      for (const c of childrenIn(t, list)) {
        if (!topics.has(c.id)) { topics.set(c.id, c); parents.set(c.id, { parent: t, list }); }
        walk(c);
      }
    }
  };
  walk(root);
  return { topics, parents };
}

/** Is the Node [id] the Node of a summary, or under one? What sums tasks up is no task itself (docs/design/boundary-summary.md §4). */
export function inSummary(root: RawTopic, id: string, index?: TopicIndex): boolean {
  if (index) {
    for (let at = index.parents.get(id); at; at = index.parents.get(at.parent.id)) if (at.list === 'summary') return true;
    return false;
  }
  const walk = (t: RawTopic, under: boolean): boolean | null => {
    if (t.id === id) return under;
    for (const list of CHILD_LISTS) {
      for (const c of childrenIn(t, list)) {
        const r = walk(c, under || list === 'summary');
        if (r !== null) return r;
      }
    }
    return null;
  };
  return walk(root, false) === true;
}

/** Random id like the ones Xmind writes (26 lowercase letters and digits). */
const newId = (): string => randomId(26);

/**
 * A new, empty mind map: one sheet with one central topic. Opens in Forma and in the Xmind app. With [page] (made at that
 * time), a page instead (src/page.ts): the root is the page, with an empty title (the file's name shows in grey until
 * one is typed). Xmind opens it too: the page title is its central topic.
 */
export function newXmind(page?: Date): Uint8Array {
  const rootTopic: RawTopic = page
    ? { id: newId(), class: 'topic', title: '', structureClass: 'org.xmind.ui.map.unbalanced', [PAGE_KEY]: newPageMark(page) }
    : { id: newId(), class: 'topic', title: 'Central Node', structureClass: 'org.xmind.ui.map.unbalanced' };
  const sheets: RawSheet[] = [{
    id: newId(),
    class: 'sheet',
    title: 'Sheet 1',
    rootTopic,
  }];
  const metadata = { dataStructureVersion: '2', creator: { name: 'Forma' }, layoutEngineVersion: '3' };
  const manifest = { 'file-entries': { 'content.json': {}, 'metadata.json': {} } };
  return zipSync({
    'content.json': strToU8(JSON.stringify(sheets)),
    'metadata.json': strToU8(JSON.stringify(metadata)),
    'manifest.json': strToU8(JSON.stringify(manifest)),
  }, { level: 6 });
}
