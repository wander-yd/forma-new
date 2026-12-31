// Where a link can point: every note box and node of a Forma file (its id, its title, the nodes above it), the search
// list of the Ctrl+K box, and finding a note again by its id in the other Forma files (when a file was renamed or
// moved). Design 2026-12-14, docs/design/internal-links.md. No Obsidian and no DOM: the files come in through
// IndexSource.

import { readMap } from '../forma';
import { type RawSheet, RawTopic, detachedOf } from '../xmind';
import { isPage } from '../page';
import { isNoteBox, noteText } from './model';
import { linkedNames } from './filelinks';
import { linkable, wordsOf } from './lines';
import { readMarkdown } from './markdown';
import { linkTitle } from './linkcopy';
import { linkText } from './wikilink';
import { plainTitle } from './words';
import { LinkRef, refsIn } from './backlinks';
import { retarget } from './syntax/link';
import { srcOf } from './source';
import { isLineId } from './syntax/lineid';
import { namesOf } from '../store/filename';
import { SearchEntry, entriesOf } from '../search/entries';
import { type FileTasks, tasksIn } from '../tasks/read';
import { DoorPeek, DoorRef, UpStep, doorsIn, landingOf, peekOf } from '../door';
import { docOf } from '../dockey';
import { docHolders } from '../store/fold';
import { RETRY } from '../store/mdfile';
import { unfoldDocs } from '../store/unfold';
import { PageFile, PageInfo, pageFileOf, pageInfoOf } from '../pagetree';
import { isViewFrame } from '../viewkey';
import { inReading } from '../spans';

/**
 * A note box or node a link can point to. [trail]: the titles above it, "Trip › Day 1". [line]: it is a line of a note
 * (its [id] is the line's, '' when it has none yet; [note] and [index] say which block of which note it is; its [trail]
 * ends with the note's title). [alias]: the id of a line that is a node now (the note was turned into a map): a link
 * with it finds the node, but the search list has the node already.
 */
export interface LinkPlace { id: string; title: string; trail: string; line?: true; alias?: true; note?: string; index?: number }

/** A line that gets its id when a link to it is made: block [index] of note [note] gets [lid]. */
export interface LineClaim { note: string; index: number; lid: string; /** The line's words as the search showed them: the line is found by them if the note changed since. */ words: string }

const SEP = ' › ';

/** The lines of note [t] that have an id, as places ([all]: and those with none yet, with id ''; a blank line is none). */
function linesOf(t: RawTopic, trail: string, all: boolean, out: LinkPlace[]): void {
  const text = noteText(t);
  if (!all && !text.includes(' ^')) return;
  readMarkdown(text).blocks.forEach((b, index) => {
    if (!linkable(b) || (!b.lid && !all)) return;
    const title = linkText(wordsOf(b));
    if (!b.lid && wordsOf(b) === '' && b.type !== 'embed') return;
    out.push({ id: b.lid ?? '', title, trail, line: true, note: t.id, index });
  });
}

/**
 * Every note box and node of the sheet [root] (nodes with no title are not listed), in the order they are drawn. The
 * lines of note boxes that have an id come with them; [allLines]: all the lines (this file's search list).
 */
export function placesIn(root: RawTopic, allLines = false): LinkPlace[] {
  const out: LinkPlace[] = [];
  const visit = (t: RawTopic, trail: string, floating: boolean): void => {
    if (floating && isViewFrame(t)) return; // it shows Nodes that are listed where they are
    const note = isNoteBox(t, floating);
    const words = plainTitle(t.title ?? '');
    const title = note ? linkTitle(t) : linkText(words);
    if (note || words !== '') out.push({ id: t.id, title, trail });
    const lid = srcOf(t)?.lid;
    if (lid) out.push({ id: lid, title, trail, alias: true });
    if (note) linesOf(t, trail === '' ? title : `${trail}${SEP}${title}`, allLines, out);
    const next = trail === '' ? (t === root && isPage(root) ? '' : title) : `${trail}${SEP}${title}`; // a page's title is the file's name: no step
    const below = (list: readonly RawTopic[], fl: boolean): void => { for (const k of list) visit(k, note ? trail : next, fl); };
    below(inReading(t), false);
    below(detachedOf(t), t === root);
  };
  visit(root, '', false);
  return out;
}

/** The title of the note or node [id] (what a link to it shows on hover), null when the sheet has none. */
export function titleOfId(root: RawTopic, id: string): string | null {
  return placesIn(root).find((p) => p.id === id)?.title ?? null;
}

/** One line of the search list. [target]: what goes between [[ and the bar; [text]: the words the link shows. */
export interface LinkHit {
  kind: 'here' | 'forma' | 'note'; label: string; detail: string; target: string; text: string;
  /** The line the link is to has no id yet: it gets [claim].lid when the link is made (the note is changed then, not by the search). */
  claim?: LineClaim;
}

/** What the Ctrl+K box and the hover ask of the open file: places to link to, and the name of an address. */
export interface LinkSource {
  /** The search list for [query] (hitsFor), this file's places first. */
  search(query: string): Promise<LinkHit[]>;
  /** The name of the address [target] (what is between [[ and the bar) as the box shows it, "Trip.forma › Day 1"; null when it is not known now. */
  label(target: string): string | null;
  /** Reads what label(target) needs (another Forma file), when it is not known yet. */
  ready?(target: string): Promise<void>;
  /** A link to a line that had no id was made (a hit with a claim): the line gets its id now. */
  claim?(c: LineClaim): void;
  /** The same for the text of another file, [path] (an .md that a note box shows): names are what they are from there. */
  of?(path: string): LinkSource;
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const dirName = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** How well [query] (lower case) fits a place: 0 is best, null is no match. */
function score(query: string, title: string, trail: string): number | null {
  const t = title.toLowerCase();
  if (t.startsWith(query)) return 0;
  if (t.split(/[\s_\-/.]+/).some((w) => w.startsWith(query))) return 1;
  if (t.includes(query)) return 2;
  return trail.toLowerCase().includes(query) ? 3 : null;
}

const LIMITS = { here: 14, forma: 10, note: 6, lines: 6, formaLines: 4 };
const FIRST = 8;

/**
 * The search list for [query]: places of this file first, then places of other Forma files, then Obsidian notes; the
 * best match first within each; the lines of notes whose words fit come after the notes and nodes of their group.
 * Nothing typed: this file's first places (no lines). [own]: this file's path. [fresh]: a new id for a line of this file
 * that has none (a hit for it carries a claim); without it such lines are not listed.
 */
export function hitsFor(
  query: string,
  src: { here: LinkPlace[]; files: { path: string; places: LinkPlace[] }[]; notes: { path: string; link: string }[] },
  own: string,
  fresh?: () => string,
): LinkHit[] {
  const q = query.trim().toLowerCase();
  const ranked = <T>(items: T[], at: (x: T) => number | null, limit: number): T[] =>
    items.map((x, i) => ({ x, s: at(x), i })).filter((r) => r.s !== null)
      .sort((a, b) => a.s! - b.s! || a.i - b.i).slice(0, limit).map((r) => r.x);
  const here = (p: LinkPlace): LinkHit => {
    if (p.id !== '' || p.note === undefined || p.index === undefined) return { kind: 'here', label: p.title, detail: p.trail, target: `#^${p.id}`, text: p.title };
    const lid = fresh!(); // a line with no id yet (only listed when [fresh] is there)
    return { kind: 'here', label: p.title, detail: p.trail, target: `#^${lid}`, text: p.title, claim: { note: p.note, index: p.index, lid, words: p.title } };
  };
  const nodes = (ps: LinkPlace[]): LinkPlace[] => ps.filter((p) => !p.line && !p.alias);
  // A note's first line that is its name already stands in the list as the note itself (unless a link to it was made).
  const named = (p: LinkPlace): boolean => p.id === '' && p.index === 0 && (p.trail === p.title || p.trail.endsWith(`${SEP}${p.title}`));
  const lines = (ps: LinkPlace[]): LinkPlace[] => ps.filter((p) => p.line && !named(p) && (p.id !== '' || fresh));
  if (q === '') return nodes(src.here).slice(0, FIRST).map(here);
  const byTitle = (p: LinkPlace): number | null => score(q, p.title, '');
  const out: LinkHit[] = [
    ...ranked(nodes(src.here), (p) => score(q, p.title, p.trail), LIMITS.here).map(here),
    ...ranked(lines(src.here), byTitle, LIMITS.lines).map(here),
  ];
  const others = src.files.filter((f) => f.path !== own);
  const other = (f: string, p: LinkPlace): LinkHit => ({ kind: 'forma', label: p.title, detail: p.trail === '' ? baseName(f) : `${p.trail} · ${baseName(f)}`, target: `${f}#^${p.id}`, text: p.title });
  const inFiles = (pick: (ps: LinkPlace[]) => LinkPlace[]): { f: string; p: LinkPlace }[] => others.flatMap((f) => pick(f.places).map((p) => ({ f: f.path, p })));
  for (const { f, p } of ranked(inFiles(nodes), ({ p }) => score(q, p.title, p.trail), LIMITS.forma)) out.push(other(f, p));
  for (const { f, p } of ranked(inFiles((ps) => ps.filter((p) => p.line && p.id !== '')), ({ p }) => byTitle(p), LIMITS.formaLines)) out.push(other(f, p));
  for (const n of ranked(src.notes, (n) => score(q, baseName(n.link), dirName(n.path)), LIMITS.note)) {
    out.push({ kind: 'note', label: baseName(n.link), detail: dirName(n.path), target: n.link, text: baseName(n.link) });
  }
  return out;
}

/** The list when nothing is typed and no file is open (quick capture): the first places of the file [path]. */
export function firstPlaces(path: string, places: LinkPlace[]): LinkHit[] {
  return places.filter((p) => !p.line && !p.alias).slice(0, FIRST)
    .map((p) => ({ kind: 'forma', label: p.title, detail: p.trail === '' ? baseName(path) : `${p.trail} · ${baseName(path)}`, target: `${path}#^${p.id}`, text: p.title }));
}

/**
 * Text whose links to the note [id] name the file [file] ([[File.forma#^id|x]]; [file] '' for a link inside the file
 * itself, [[#^id|x]]). Links to other notes, and the words of a link, stay as they are. With [only], just the links
 * that now name the file [only] ('' for none): the same id may be meant in another file (a copy of it).
 */
export function relinkId(text: string, id: string, file: string, only?: string): string {
  if (!text.includes(`#^${id}`)) return text;
  const tail = `#^${id}`;
  return retarget(text, (t) => {
    if (!t.endsWith(tail)) return null;
    const named = t.slice(0, -tail.length);
    if (named.includes('#') || (only !== undefined && named.trim() !== only)) return null;
    return file + tail;
  });
}

/** What the index needs of the vault: the Forma files with their version, and a file's bytes. */
export interface IndexSource {
  files(): { path: string; mtime: number; size: number }[];
  read(path: string): Promise<Uint8Array>;
  /** The .md files that maps show: the version of one (null: not there), when it was last changed (ms), and its text. Left out: their words are not read. */
  note?: { version(path: string): string | null; at?(path: string): number; read(path: string): Promise<string> };
  /** Waits so many ms: an .md held by another program is read again after a moment (sheetOf). Left out: it is read once. */
  wait?(ms: number): Promise<void>;
  /** Lets the page draw and answer (a timer, so a frame can come between); used between two files of a first read. Left out: no rest. */
  rest?(): Promise<void>;
}

/**
 * [old]: the names the file had before (FN11), only when it is settled under its own name (its list starts with it).
 * [entries]: what the search finds in it; undefined until a search asked (a read for links does not make them). [tasks]:
 * what the Tasks tab lists of it, made the same way (null when it cannot be read).
 * [peek]: what a door to the file shows of it (null when it cannot be read); [doors]: the doors in it (map-levels.md).
 * [info]: what the page list needs of it (its central Node's id, when it was made, its place; null when it cannot be read).
 * [docs]: the .md files it shows (dockey.ts); [names]: the names its links have for a file (filelinks.ts).
 */
/** The version of a file that shows an .md whose read failed: never the file's, so it is read again when it is next asked for. */
const UNREAD = '?';

interface Cached {
  version: string; places: LinkPlace[] | null; refs: LinkRef[]; old: string[]; entries?: SearchEntry[] | null; tasks?: FileTasks | null;
  peek: DoorPeek | null; landing?: string | null; doors: { id: string; door: DoorRef }[]; info: PageInfo | null; docs: string[]; names: string[];
}

/** What is made of a file only when it is asked for, from one more read of it. */
type Extra = 'entries' | 'tasks';
const EXTRAS: { [K in Extra]: (sheet: RawSheet) => NonNullable<Cached[K]> } = { entries: entriesOf, tasks: tasksIn };
const made = (extra: Extra | null, sheet: RawSheet): Pick<Cached, Extra> => (extra ? { [extra]: EXTRAS[extra](sheet) } : {});

/**
 * What the Forma files of the vault hold (the words of the .md files they show too: a line of such a box is a place of the
 * map), for links, who-links-here and search: one index for the whole app (every tab
 * uses the same), not one per tab and per use. A file is read once per version (its modified time and size) and gives
 * its places and its links from that one read; the search entries are added when a search asks (the file is read
 * once more, only for them), so a hover, a search or who links here costs nothing for the files that did not change.
 * After a file was read and parsed the loops over all files rest a moment, so a first read of many files never holds
 * the page for long. A file that cannot be read has no places and no entries.
 */
export class FormaIndex {
  private cache = new Map<string, Cached>();
  /** The .md files that could not be read though tried a few times: they are not waited for again. */
  private readonly stuck = new Set<string>();
  /** Files being read now (by path and version), so callers at the same time (typing fast, two tabs) read a file once. */
  private reading = new Map<string, Promise<Cached>>();
  /** How many files were parsed so far (a loop sees whether its last file was a real read and rests then). */
  private parsed = 0;
  constructor(private readonly src: IndexSource) {}

  /** The places of file [path], null when it is not there or cannot be read. */
  places(path: string): Promise<LinkPlace[] | null> {
    const f = this.src.files().find((x) => x.path === path);
    if (!f) { this.cache.delete(path); return Promise.resolve(null); }
    return this.read(f);
  }

  private async read(f: { path: string; mtime: number; size: number }): Promise<LinkPlace[] | null> {
    return (await this.load(f, null)).places;
  }

  /** [extra]: made too (only a search asks for the entries, only the Tasks tab for the tasks: who links here and the link box never need them). */
  private load(f: { path: string; mtime: number; size: number }, extra: Extra | null): Promise<Cached> {
    const hit = this.cache.get(f.path);
    const own = `${f.mtime}:${f.size}`, version = this.withNotes(own, hit?.docs ?? []);
    if (hit && hit.version === version && (!extra || hit[extra] !== undefined)) return Promise.resolve(hit);
    const key = `${f.path}\n${version}\n${extra}`;
    let going = this.reading.get(key);
    if (!going) {
      going = this.parse(f.path, own, version, extra).finally(() => this.reading.delete(key));
      this.reading.set(key, going);
    }
    return going;
  }

  /** The version of a map file ([own]) that shows the .md files [docs]: another one when one of those changed. */
  private withNotes(own: string, docs: readonly string[]): string {
    return docs.length === 0 || !this.src.note ? own : [own, ...docs.map((p) => this.src.note!.version(p) ?? '')].join('|');
  }

  /**
   * The words of the .md files that [sheets] show go into them (one that is not there stays a name); false when a read
   * failed. [patient]: a read that fails is tried again a few times (not for a file that failed all of them the last time).
   */
  private async unfold(sheets: RawSheet[], patient = false): Promise<boolean> {
    const { note, wait } = this.src;
    if (!note) return true;
    return unfoldDocs(sheets, async (file) => {
      for (let i = 0; ; i++) {
        const version = note.version(file);
        try {
          const got = version === null ? null : { at: note.at?.(file) ?? 0, text: await note.read(file) };
          this.stuck.delete(file);
          return got;
        } catch (e) {
          if (!patient || !wait || this.stuck.has(file)) throw e;
          if (i === RETRY.length) { this.stuck.add(file); throw e; }
          await wait(RETRY[i]);
        }
      }
    });
  }

  private async parse(path: string, own: string, version: string, extra: Extra | null): Promise<Cached> {
    const prior = this.cache.get(path);
    // The places are known (a read for links came first): only the extra is new, the rest is kept.
    const known = extra && prior?.version === version && prior.places !== null ? prior : null;
    let c: Cached, there = false;
    try {
      const bytes = await this.src.read(path);
      there = true;
      const doc = readMap(bytes);
      const root = doc.sheets[0].rootTopic;
      if (known) {
        // A failure of the extra alone leaves the places as they are.
        const whole = await this.unfold(doc.sheets);
        let more: Pick<Cached, Extra>;
        try { more = made(extra, doc.sheets[0]); } catch { more = { [extra!]: null }; }
        c = { ...known, ...more, ...(whole ? {} : { version: UNREAD }) };
      } else {
        const names = namesOf(doc);
        // (The links in an .md are the app's to tell: they are read before its words go in.)
        const docs = docHolders(doc.sheets).map((x) => docOf(x.holder)!.file), refs = refsIn(root), named = linkedNames(root);
        version = this.withNotes(own, docs); // as it is before the texts are read: one that changes meanwhile is read again
        if (!(await this.unfold(doc.sheets))) version = UNREAD;
        c = {
          version, refs, peek: peekOf(root), landing: landingOf(root), doors: doorsIn(root), info: pageInfoOf(root), docs, names: named, places: placesIn(root),
          // A copy, or a file renamed and not saved since, carries names that are not its own: none are trusted.
          old: names[0] === baseName(path) ? names.slice(1) : [],
        };
        Object.assign(c, made(extra, doc.sheets[0]));
      }
    // (A file held by another program for a moment is read again when it is asked for next; one that is no map is not.)
    } catch { c = { version: there ? own : UNREAD, places: null, refs: [], old: [], peek: null, doors: [], info: null, docs: [], names: [], ...(extra ? { [extra]: null } : {}) }; }
    // A read for links and those for the extras of the same version can finish in any order: none takes away what another made.
    const now = this.cache.get(path);
    if (now?.version === version) c = { ...(now.entries === undefined ? {} : { entries: now.entries }), ...(now.tasks === undefined ? {} : { tasks: now.tasks }), ...c };
    this.cache.set(path, c);
    this.parsed++;
    return c;
  }

  /** The Forma files now, with a file that is gone forgotten. */
  private listed(): { path: string; mtime: number; size: number }[] {
    const files = this.src.files();
    if (this.cache.size > 0) {
      const there = new Set(files.map((f) => f.path));
      for (const path of [...this.cache.keys()]) if (!there.has(path)) this.cache.delete(path);
    }
    return files;
  }

  /** The links with an id in the text of every readable Forma file but [except] (who links to what, backlinks.ts). */
  async allRefs(except?: string): Promise<{ path: string; refs: LinkRef[] }[]> {
    const out: { path: string; refs: LinkRef[] }[] = [];
    for (const f of this.listed()) {
      if (f.path === except) continue;
      const before = this.parsed;
      const c = await this.load(f, null);
      if (c.places) out.push({ path: f.path, refs: c.refs });
      if (this.parsed !== before) await this.src.rest?.();
    }
    return out;
  }

  /** The places of [path] as last read (no read now, no check that the file is still the same), null when never read. */
  peek(path: string): LinkPlace[] | null {
    return this.cache.get(path)?.places ?? null;
  }

  /** Every readable file with its places. */
  async all(): Promise<{ path: string; places: LinkPlace[] }[]> {
    const out: { path: string; places: LinkPlace[] }[] = [];
    for (const f of this.listed()) {
      const before = this.parsed;
      const places = await this.read(f);
      if (places) out.push({ path: f.path, places });
      if (this.parsed !== before) await this.src.rest?.();
    }
    return out;
  }

  /**
   * The search entries of every readable Forma file but [except] (the open one: the map has it as it is now). A file the
   * links already read is read once more for them (its places are kept); a file read here first gives its places too.
   */
  async searchEntries(except?: string): Promise<{ path: string; entries: SearchEntry[] }[]> {
    const out: { path: string; entries: SearchEntry[] }[] = [];
    for (const f of this.listed()) {
      if (f.path === except) continue;
      const before = this.parsed;
      const entries = (await this.load(f, 'entries')).entries;
      if (entries) out.push({ path: f.path, entries });
      if (this.parsed !== before) await this.src.rest?.();
    }
    return out;
  }

  /** Every Forma file with its version now, and its tasks as read of that version (undefined: not read yet; null: it cannot be read). */
  tasksNow(): { path: string; version: string; tasks: FileTasks | null | undefined }[] {
    return this.listed().map((f) => {
      const hit = this.cache.get(f.path), version = this.withNotes(`${f.mtime}:${f.size}`, hit?.docs ?? []);
      return { path: f.path, version, tasks: hit?.version === version ? hit.tasks : undefined };
    });
  }

  /**
   * Reads the tasks of the files [paths] one after another, resting between them, and tells [got] of each (null: it cannot
   * be read); that answers whether to go on.
   */
  async readTasks(paths: readonly string[], got: (path: string, tasks: FileTasks | null) => boolean): Promise<void> {
    for (const path of paths) {
      const f = this.src.files().find((x) => x.path === path);
      if (!f) continue; // gone meanwhile
      const before = this.parsed;
      if (!got(path, (await this.load(f, 'tasks')).tasks ?? null)) return;
      if (this.parsed !== before) await this.src.rest?.();
    }
  }

  /**
   * The Forma files (as last read) that were called [name] before they were renamed ("Life.forma", any case), by path:
   * a link that names a file no longer there means one of them (FN16).
   */
  formerly(name: string): string[] {
    const want = baseName(name).toLowerCase();
    const there = new Set(this.src.files().map((f) => f.path));
    return [...this.cache].filter(([p, c]) => there.has(p) && c.old.some((n) => n.toLowerCase() === want)).map(([p]) => p);
  }

  /**
   * The file that has the note or node [id] (not [except]), with the place; null when no file has it. When several
   * files have it (a copy of a file), the one named [prefer] (a file name, as a link wrote it) wins, else the first.
   * A line's id is short and chosen by chance, so for it the file must be the only one that has it (or the named one).
   */
  async find(id: string, except?: string, prefer?: string): Promise<{ path: string; place: LinkPlace } | null> {
    const want = prefer ? baseName(prefer).toLowerCase() : null;
    // Named so by the link: the file's name now, or a name it had (FN16).
    const named = (path: string): boolean => want !== null && (baseName(path).toLowerCase() === want || (this.cache.get(path)?.old ?? []).some((n) => n.toLowerCase() === want));
    const line = isLineId(id);
    const found: { path: string; place: LinkPlace }[] = [];
    for (const f of this.listed()) {
      if (f.path === except) continue;
      const before = this.parsed;
      const place = (await this.read(f))?.find((p) => p.id === id);
      if (this.parsed !== before) await this.src.rest?.();
      if (!place) continue;
      if (!line && (want === null || named(f.path))) return { path: f.path, place };
      found.push({ path: f.path, place });
    }
    if (line && want !== null) { const hit = found.find((x) => named(x.path)); if (hit) return hit; }
    return line ? (found.length === 1 ? found[0] : null) : found[0] ?? null;
  }

  /** What a door to file [path] shows of it (read now if it changed); null when it is not there or cannot be read. */
  async peekOf(path: string): Promise<DoorPeek | null> {
    const f = this.src.files().find((x) => x.path === path);
    if (!f) { this.cache.delete(path); return null; }
    return (await this.load(f, null)).peek;
  }

  /** The Node a door selects in the page at [path] (door.ts landingOf); null for a mind map and a file that cannot be read. */
  async landingIn(path: string): Promise<string | null> {
    const f = this.src.files().find((x) => x.path === path);
    return f ? (await this.load(f, null)).landing ?? null : null;
  }

  /**
   * Where the file of a door is now (a door's file and the id of its central Node): the path it names when the file there
   * has that central Node; else the file that has it (renamed or moved); null when none (lost: a file now at the old path
   * is another file, and so is [here], the open file).
   */
  async fileOf(file: string, id: string, here: string): Promise<string | null> {
    if ((await this.peekOf(file))?.id === id) return file;
    const found = await this.rootFile(id, here, file);
    return found === here ? null : found;
  }

  /** What the page list needs of file [path] (read now if it changed); null when it is not there or cannot be read. */
  async pageInfo(path: string): Promise<PageInfo | null> {
    const f = this.src.files().find((x) => x.path === path);
    if (!f) { this.cache.delete(path); return null; }
    return (await this.load(f, null)).info;
  }

  /** Every Forma file as the page list sees it (changed files are read first, resting between reads). */
  async pageFiles(): Promise<PageFile[]> {
    await this.readAll();
    return this.pageFilesNow();
  }

  /** The Forma files as last read, no read now (a file never read is listed by its name only). */
  pageFilesNow(): PageFile[] {
    return this.src.files().map((f) => pageFileOf(f.path, this.cache.get(f.path)?.info ?? null));
  }

  /** The Forma files (but [except]) that show the .md [file], as last read (call readAll first). */
  showing(file: string, except: string): string[] {
    return this.src.files().map((f) => f.path).filter((p) => p !== except && (this.cache.get(p)?.docs ?? []).includes(file));
  }

  /** The Forma files (but [except]) with a link whose name for a file [means] it, as last read (call readAll first). */
  naming(means: (name: string, from: string) => boolean, except: string): string[] {
    return this.src.files().map((f) => f.path).filter((p) => p !== except && (this.cache.get(p)?.names ?? []).some((n) => means(n, p)));
  }

  /**
   * The version of file [path] as the vault has it now (its modified time and size, and those of the .md files it shows,
   * as last read), null when it is not there.
   */
  versionOf(path: string): string | null {
    const f = this.src.files().find((x) => x.path === path);
    return f ? this.withNotes(`${f.mtime}:${f.size}`, this.cache.get(path)?.docs ?? []) : null;
  }

  /** The first sheet of file [path] as it is saved now, with the words of the .md files it shows (the master map's joined read, LV4b and EM7). [whole]: false when one of those could not be read just now. */
  async sheetOf(path: string): Promise<{ sheet: RawSheet; whole: boolean }> {
    const { sheets } = readMap(await this.src.read(path));
    const whole = await this.unfold(sheets, true); // (meanwhile the boxes show what was read before)
    return { sheet: sheets[0], whole };
  }

  /**
   * The file whose central Node is [id] (not [except]): a door finds its file again by it after a rename or a move.
   * A copy of a file has the same id: then the one named like [named] (the path the door had) wins, else none (which
   * of them was meant cannot be told).
   */
  async rootFile(id: string, except?: string, named?: string): Promise<string | null> {
    const found: string[] = [];
    for (const f of this.listed()) {
      if (f.path === except) continue;
      const before = this.parsed;
      const c = await this.load(f, null);
      if (this.parsed !== before) await this.src.rest?.();
      if (c.peek?.id === id) found.push(f.path);
    }
    if (found.length <= 1) return found[0] ?? null;
    const want = named === undefined ? null : baseName(named).toLowerCase();
    const same = found.filter((p) => baseName(p).toLowerCase() === want);
    return same.length === 1 ? same[0] : null;
  }

  /**
   * The doors in every readable Forma file that lead to the file [path] (whose central Node is [rootId]), as last read:
   * no file is read now (a door counts when it names the path, or the central Node's id when its file was moved).
   */
  doorsToNow(path: string, rootId: string | null): UpStep[] {
    const out: UpStep[] = [];
    const there = new Set(this.src.files().map((f) => f.path));
    for (const [p, c] of this.cache) {
      if (p === path || !there.has(p)) continue;
      // By the path it names; by the id of the central Node only when that path is gone (a copy of a file has the same id).
      for (const d of c.doors) if (d.door.file === path || (rootId !== null && d.door.id === rootId && !there.has(d.door.file))) out.push({ path: p, door: d.id });
    }
    return out;
  }

  /** Reads every Forma file that changed (so doorsToNow knows every door); true when any was read. */
  async readAll(): Promise<boolean> {
    let any = false;
    for (const f of this.listed()) {
      const before = this.parsed;
      await this.load(f, null);
      if (this.parsed !== before) { any = true; await this.src.rest?.(); }
    }
    return any;
  }

  /** The id of the central Node of file [path] as last read, null when never read. */
  rootNow(path: string): string | null {
    return this.cache.get(path)?.peek?.id ?? null;
  }

  /** Every Forma file with what a door to it shows (null: not read yet, or cannot be read), as last read. */
  knownFiles(): { path: string; peek: DoorPeek | null }[] {
    return this.src.files().map((f) => ({ path: f.path, peek: this.cache.get(f.path)?.peek ?? null }));
  }
}

/**
 * [links] for words typed in the open file [own] but written into file [to] (a card behind a door): a place of the open
 * file names it (#^id alone would mean a place of [to]), and a place of [to] does without its name.
 */
export function linksInto(links: LinkSource, own: string, to: string): LinkSource {
  const into = (target: string): string => (target.startsWith('#^') ? own + target : target.startsWith(`${to}#^`) ? target.slice(to.length) : target);
  return {
    search: async (q) => (await links.search(q)).map((h) => ({ ...h, target: into(h.target) })),
    // What the words hold already is read as words of [to].
    label: (target) => links.label(target.startsWith('#^') ? to + target : target),
    ready: async (target) => { await links.ready?.(target.startsWith('#^') ? to + target : target); },
    claim: (c) => links.claim?.(c),
  };
}
