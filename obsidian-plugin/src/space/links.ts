// Links in a Forma space: opening one (a web address, a note of the vault, a note box or Node of this or another Forma
// file), the jump to a note of this file with its flash and the way back, the grey strike-through of a link to a note
// that is gone, and the hover text. Moved out of view.ts (refactor R7b); design 2026-12-14, docs/design/internal-links.md.
//
// This asks the view for what it needs through [LinksSurface] (the view does the drawing and the moving of the map,
// and the Obsidian glue: opening a file, a Notice). It keeps the state of its own: the way back, the checked ids of the
// last drawing and a note a link from another file asked for. The way the map moves is the viewport's (space/viewport.ts).

import { elementOf } from '../ui/listen';
import type { Box } from '../layout';
import type { LinkFiles } from '../vault/linkfiles';
import { OPEN_SCHEMES } from '../note/href';
import { relinkId } from '../note/linkindex';
import { WikiParts, isLocalTo, parseWiki, wikiOf } from '../note/wikilink';
import { isNoteAt, noteText } from '../note';
import { findLine, nodeOfLine } from '../note/lines';
import { isLineId } from '../note/syntax/lineid';
import { walk } from '../paste';
import { RawTopic, findTopic } from '../xmind';
import { parentOf } from '../edit';
import { roundsOf } from '../spans';
import { unfoldTo } from '../branchpick';
import { BackStack, centreOn } from './linkjump';
import type { Pan, Rect } from './viewport';
import type { Pt } from '../treeframes';

const SVG = 'http://www.w3.org/2000/svg';

/** The hover text of a link to a note that is not there. */
export const BROKEN_LINK = 'Cannot find that note';
/** The message of a link to a line that is not in any note (it was deleted, or is in a file that is not in the vault). */
export const NO_LINE = 'Forma: that line was deleted';
const lost = (id: string): string => (isLineId(id) ? NO_LINE : 'Forma: cannot find that note');

/** How long after a file was loaded a jump still counts as the arrival from a link (ms). */
const ARRIVAL_MS = 3000;

/** The link (its target) that [target], an element a press began on, is in: a link in a drawn note, or in a Node's title (A3). */
export function linkUnder(target: EventTarget | null): string | null {
  const a = elementOf(target)?.closest('a.fn-a');
  return a?.getAttribute('data-href') ?? null;
}

/** The id of the drawn Node or note that [target] (an element a press began on) is in, if any. */
export function ownerUnder(target: EventTarget | null): string | null {
  return elementOf(target)?.closest('g[data-id]')?.getAttribute('data-id') ?? null;
}

/** What the links ask of the view. */
export interface LinksSurface {
  /** The links of the vault: which file a link names, the places of the other Forma files. */
  readonly files: Pick<LinkFiles, 'resolve' | 'named' | 'isForma' | 'has' | 'locate' | 'here' | 'titleOf'>;
  /** The open file's path ('' when none). */
  filePath(): string;
  /** The open document's root topic, null when nothing is open. */
  root(): RawTopic | null;
  /** The boxes as drawn now. */
  boxes(): readonly Box[];
  /** Where free frame [id] is drawn (it is no box); null when it is not, or [id] is none. */
  frameAt?(id: string): Rect | null;
  /** What the map is drawn on: the flash of a followed link goes here. */
  world(): Element;
  /** Where block [index] of the note drawn as [box] is, in map units (the whole width of the box, the height of its block); null when it is not known. */
  lineRect(box: Box, index: number): Rect | null;
  /** A phone shows the note's page scrolled to block [index] of note [id], with a flash; nothing on a desktop. */
  showLine(id: string, index: number): void;
  /** The size of the view in px, and the zoom now. */
  viewSize(): { w: number; h: number };
  scale(): number;
  /** The map's pan and zoom now, and moving it without drawing (the caller draws: render). */
  pan(): Pan;
  jumpTo(pan: Pan): void;
  /** Has the map been fitted to the view yet (it has a size to move in)? */
  fitted(): boolean;
  /** Does the map show an .md whose text is still being read? */
  wordsComing?(): boolean;
  /** Draws the map and its chrome again. */
  render(): void;
  updateChrome(): void;
  /** A move of the map was asked for: the viewport's, with its reason 'navigate'. */
  revealSoon(): void;
  cancelReveal(): void;
  /** The text being edited is finished (kept) before the map moves. */
  finishEditing(): void;
  /** The selection, and what is selected as one. */
  selectedIds(): string[];
  setSelectedIds(ids: string[]): void;
  select(id: string): void;
  /** An edit that opens folded branches: one undo step (see ViewHost.fold). */
  fold(f: () => string): void;
  setNoteBody(id: string, text: string): void;
  /** What the connector [id] is between (its two ends' ids); null: this map has no such connector. */
  lineEnds?(id: string): readonly string[] | null;
  /** Selects connector [id] and answers where its middle is; null when it is not drawn as itself. */
  showConnector?(id: string): Pt | null;
  /** A jump went to the note or node [id] (a link, a search hit, Quick switch, the outline). */
  visited?(id: string): void;
  /** A board on the map shows its note [id] (it may have been folded away): true when it needed a redraw. */
  revealLocal(root: RawTopic, id: string): boolean;
  /** Opens the folded free frames that hide Node [id] (one undo step). */
  openFrames?(id: string): void;
  /** Obsidian opens [link] (a note or file of the vault, relative to the file [from]; null: this map). */
  openInVault(link: string, newTab: boolean, from: string | null): void;
  /** The .md that has the words of [id] drawn on the map (a note box's text, a Node's title), or with [note] the ones of its note; null: this map has them. */
  textFile?(id: string, note: boolean): string | null;
  /** The browser (or Obsidian, for obsidian://) opens a web or mail address. */
  openExternal(href: string): void;
  /** The Forma file [path] opens and shows its note [id] (nothing happens when the vault has no such file). */
  openFile(path: string, id: string, newTab: boolean): void;
  /** A short message to the user. */
  notice(message: string): void;
  /** The current time (ms), for telling the arrival from a link. */
  now(): number;
}

export class Links {
  /** Where the map was before each link to a note of this file was followed (the ← button, Alt+←). */
  private readonly back = new BackStack<{ pan: Pan; selected: string[] }>();
  /** The ids of this file's notes and nodes, built when a link is checked and dropped at the next redraw. */
  private ids: Set<string> | null = null;
  /** The titles of this file's notes and nodes by id (a link's hover text), built with ids. */
  private titles: Map<string, string> | null = null;
  /** A note of this file a link from another file asked for, shown as soon as the file is open and has a size. */
  private pending: string | null = null;
  /** When the file was loaded (ms): a jump that comes right after it is the arrival from a link. */
  private loadedAt = 0;

  constructor(private readonly view: LinksSurface) {}

  /** Is there a place to go back to? (the ← button) */
  get canGoBack(): boolean { return this.back.size > 0; }

  /** A file was loaded: the way back of the last one is gone. */
  opened(): void {
    this.back.clear();
    this.loadedAt = this.view.now();
  }

  /** The file is closed: a note a link asked for that was never shown is not shown in the next file. */
  closed(): void { this.pending = null; this.waiting = false; }
  /** The place asked for was not there yet, and the text of an .md is still to come. */
  private waiting = false;

  /** The map was drawn again: the checked ids are old. Links in [scope] are checked. */
  redrawn(scope: ParentNode): void {
    this.ids = null;
    this.titles = null;
    this.mark(scope);
  }

  // ------------------------------------------------------------ opening

  /**
   * Opens a note's link: a web or mail link in the browser, an obsidian:// link in Obsidian, a [[#^id|text]] link on
   * the map or in another Forma file, anything else as a note of the vault (relative to this map). [newTab]: in a new
   * tab (Ctrl+click). [from]: the note the link is in, which a link to a moved note is mended in ([note]: in the note of that Node, not in its title).
   */
  open(href: string, newTab = false, from?: string, note = false): void {
    const file = this.fileOf(from, note);
    const wiki = wikiOf(href);
    if (wiki !== null) { void this.openWiki(wiki, newTab, from, file); return; }
    const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
    if (scheme !== undefined && OPEN_SCHEMES.includes(scheme)) { this.view.openExternal(href); return; }
    let link = href;
    try { link = decodeURI(href); } catch { /* a stray % (50%off): the link as typed */ }
    this.view.openInVault(link, newTab, file);
  }

  /**
   * Where a link leads, for a screen that opens none by itself (a Pitch): to the web, to Node [here] of this file (the
   * one its line or connector belongs to; null: it is gone), or somewhere else (null). Arguments as for [open].
   */
  aim(href: string, from?: string, note = false): { web: string } | { here: string | null } | null {
    const wiki = wikiOf(href), root = this.view.root();
    if (wiki === null) {
      const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href)?.[1]?.toLowerCase();
      return scheme !== undefined && OPEN_SCHEMES.includes(scheme) && scheme !== 'obsidian' ? { web: href } : null;
    }
    const parts = parseWiki(wiki), { id } = parts, at = this.fileOf(from, note);
    if (!root || id === null) return null;
    // (A copy of a file has the same ids: a link that names another file is not for the Node of this one.)
    if (!(at !== null && parts.file === '') && !this.namesThisFile(parts, at) && this.view.files.resolve(parts, at ?? this.view.filePath())) return null;
    const ends = this.view.lineEnds?.(id), round = ends ? roundsOf(root).find((r) => r.entry.id === ends[0]) : undefined;
    const to = findTopic(root, id)?.id ?? (ends ? round?.topic?.id ?? round?.ids[0] ?? ends[0] : findLine(root, id)?.id ?? nodeOfLine(root, id)?.id) ?? null;
    // (A Node that came from another file since is here, whatever file the link names.)
    return to !== null || (this.namesThisFile(parts, at) && !(at !== null && parts.file === '')) ? { here: to } : null;
  }

  /** The .md the text of [from] is in ([note]: of its note, not its title), null when it is in this map. */
  private fileOf(from: string | undefined, note = false): string | null { return from === undefined ? null : this.view.textFile?.(from, note) ?? null; }

  /** Does a link's target name this file? No name does, and so does its path; a bare name only if Obsidian resolves it to this file. */
  private namesThisFile(parts: WikiParts, from: string | null = null): boolean {
    const own = this.view.filePath();
    if (isLocalTo(parts, own)) return true;
    return this.view.files.resolve(parts, from ?? own)?.path === own;
  }

  /**
   * A [[target]] link. To a note box or node: shown on this map when this file has it; else in the Forma file the link
   * names; when that file was renamed or moved, or the note went to another file, the note is looked for in every Forma
   * file by its id, and the link is mended. Anything else is a note of the vault (Obsidian opens it). [at]: the .md the link is in.
   */
  private async openWiki(target: string, newTab: boolean, from: string | undefined, at: string | null): Promise<void> {
    const parts = parseWiki(target);
    if (parts.id === null) {
      // "[[RA]]" with no note RA is the Forma file RA (Obsidian would make a new note).
      const forma = parts.sub === '' && parts.file !== '' && !this.view.files.resolve(parts, at ?? undefined) ? this.view.files.named(parts.file, at ?? undefined) : null;
      this.view.openInVault(forma ?? target.trim(), newTab, at);
      return;
    }
    const id = parts.id;
    const own = this.view.filePath();
    const files = this.view.files;
    if (this.namesThisFile(parts, at)) {
      if (this.goTo(id)) return;
      if (at !== null && parts.file === '') { this.view.openInVault(target.trim(), newTab, at); return; } // a block of the .md with an id of Obsidian's own
    } else {
      const file = files.resolve(parts, at ?? undefined);
      if (file && !files.isForma(file)) { this.view.openInVault(target.trim(), newTab, at); return; } // Obsidian's own ^block links
      if (file && (await files.has(file.path, id)) !== false) { this.view.openFile(file.path, id, newTab); return; }
      if (this.goTo(id)) { this.mend(from, id, '', parts.file); return; } // the note is in this file now
    }
    const found = await files.locate(id, own, parts.file);
    if (!found) { this.view.notice(lost(id)); return; }
    this.mend(from, id, found.path, parts.file);
    this.view.openFile(found.path, id, newTab);
  }

  /** Links in note [from] to the note [id] that named the file [was] name the file [file] ('' for this one) from now on, in one undo step. */
  private mend(from: string | undefined, id: string, file: string, was: string): void {
    const root = this.view.root();
    const t = root && from ? findTopic(root, from) : null;
    if (!root || !from || !t || !isNoteAt(root, from)) return;
    this.view.finishEditing();
    const text = noteText(t);
    // (In an .md a link with no file name would mean the .md.)
    const fixed = relinkId(text, id, file === '' && this.fileOf(from) !== null ? this.view.filePath() : file, was);
    if (fixed !== text) this.view.setNoteBody(from, fixed);
  }

  /** Opens the Forma file [path] at [id], with no look for it first (a search hit on a connector of another file). */
  openAt(path: string, id: string): void { this.view.openFile(path, id, false); }

  // ------------------------------------------------------------ arriving

  /**
   * Obsidian says where in a file to look when it opens it from a link ([[File.forma#^id]], in a note of the vault or
   * in another Forma file): the note [id] is shown once the file is open and has a size.
   */
  askFor(subpath: unknown): void {
    if (typeof subpath !== 'string' || !subpath.startsWith('#^')) return;
    this.pending = subpath.slice(2);
    this.settle();
  }

  /** Shows the note a link from another file asked for, when this file is open and drawn. */
  settle(): void {
    const id = this.pending;
    if (id === null || !this.view.root() || !this.view.fitted()) return;
    this.pending = null;
    if (!this.goTo(id)) {
      // It may be a line of an .md that is still being read: drawn() looks again.
      if (this.view.wordsComing?.()) { this.pending = id; this.waiting = true; return; }
      this.view.notice(lost(id));
    }
    // Coming from another file (it was opened a moment ago): Obsidian's own back goes there. A link followed in a file
    // that was open already keeps the way back.
    if (this.view.now() - this.loadedAt < ARRIVAL_MS) { this.back.clear(); this.view.updateChrome(); }
  }

  /** The map was drawn again: a line that was waited for may be there now. */
  drawn(): void {
    if (!this.waiting) return;
    this.waiting = false;
    this.settle();
  }

  /**
   * Follows a link to the note or node [id] of this file: it is selected and the map moves so that it is in the middle
   * (zoomed to 100% when it was smaller), with one flash. Where the map was is kept for the way back. A link to a line
   * of a note (its id is the line's, not a topic's) goes to that line: the note's box, the line in the middle, the
   * line flashes. A connector's id: what hides its ends opens, its middle is in the middle of the view, and it is selected.
   * False when the file has no such note, line or connector.
   */
  goTo(wanted: string): boolean {
    const v = this.view;
    const root = v.root();
    if (!root) return false;
    const ends = findTopic(root, wanted) ? null : v.lineEnds?.(wanted) ?? null;
    if (ends) return this.goConnector(root, wanted, ends);
    const line = findTopic(root, wanted) ? null : findLine(root, wanted);
    // A line of a note that was turned into a map or a board is a node now (its id stays with it).
    const node = line || findTopic(root, wanted) ? null : nodeOfLine(root, wanted);
    if (!line && !node && !findTopic(root, wanted)) return false;
    const id = line ? line.id : node ? node.id : wanted;
    v.finishEditing();
    v.cancelReveal();
    const here = { pan: v.pan(), selected: [...v.selectedIds()] };
    this.bringOut(root, id);
    v.select(id);
    v.visited?.(id);
    v.render();
    const box = v.boxes().find((b) => b.id === id);
    const frame = box ? null : v.frameAt?.(id) ?? null;
    if (!box && !frame) { v.revealSoon(); return true; }
    this.back.push(here);
    const spot = box ? (line ? v.lineRect(box, line.index) ?? box : box) : frame!;
    v.jumpTo(centreOn(spot, v.viewSize(), v.scale()));
    v.render();
    this.flash(spot);
    if (line) v.showLine(id, line.index);
    return true;
  }

  /** Puts the Nodes [ids] in sight: whatever hides them is opened or left. One undo step unfolds them all. */
  private bringOut(root: RawTopic, ...ids: string[]): void {
    const v = this.view, under: string[] = [];
    for (const id of ids) {
      if (v.revealLocal(root, id)) v.render();
      v.openFrames?.(id); // (out of sight in a folded free frame: it opens)
      // Hidden under a folded branch: the branches above it open (it keeps its own fold).
      const above = !v.boxes().some((b) => b.id === id) && !v.frameAt?.(id) ? parentOf(root, id)?.parent : undefined;
      if (above) under.push(above.id);
    }
    if (under.length > 0) v.fold(() => { for (const id of under) unfoldTo(root, id); return ids[0]; });
  }

  private goConnector(root: RawTopic, key: string, ends: readonly string[]): boolean {
    const v = this.view;
    v.finishEditing();
    v.cancelReveal();
    const here = { pan: v.pan(), selected: [...v.selectedIds()] };
    // (An end that is a Boundary or a summary's bracket: its first Node, or the summary's.)
    const nodes = ends.map((id) => { const round = findTopic(root, id) ? null : roundsOf(root).find((r) => r.entry.id === id); return round ? round.topic?.id ?? round.ids[0] : id; });
    this.bringOut(root, ...nodes.filter((id) => findTopic(root, id) !== null));
    v.render();
    const spot = v.showConnector?.(key) ?? null;
    // (Still shown as part of another line, or not at all: to the thing it starts at.)
    if (!spot) return this.goTo(nodes[0]);
    this.back.push(here);
    v.jumpTo(centreOn({ x: spot.x, y: spot.y, w: 0, h: 0 }, v.viewSize(), v.scale()));
    v.render();
    this.flash({ x: spot.x - 24, y: spot.y - 12, w: 48, h: 24 });
    return true;
  }

  /** The ← button and Alt+←: back to where the map was (and what was selected) before the last link was followed. */
  goBack(): void {
    const v = this.view;
    const root = v.root();
    const prev = root ? this.back.pop() : undefined;
    if (!prev || !root) return;
    v.finishEditing();
    v.cancelReveal();
    v.setSelectedIds(prev.selected.filter((id) => findTopic(root, id) !== null));
    v.jumpTo(prev.pan);
    v.render();
  }

  /** One flash of an outline around [b]: where a followed link landed. Gone at the next redraw at the latest. */
  private flash(b: Rect): void {
    const world = this.view.world();
    const r = world.ownerDocument.createElementNS(SVG, 'rect');
    const pad = 4;
    r.setAttribute('class', 'fn-flash');
    r.setAttribute('x', `${b.x - pad}`);
    r.setAttribute('y', `${b.y - pad}`);
    r.setAttribute('width', `${b.w + 2 * pad}`);
    r.setAttribute('height', `${b.h + 2 * pad}`);
    r.setAttribute('rx', '8');
    r.setAttribute('fill', 'none');
    r.setAttribute('pointer-events', 'none');
    r.setAttribute('vector-effect', 'non-scaling-stroke');
    r.style.stroke = 'var(--forma-interactive-accent)';
    r.style.strokeWidth = '4px';
    world.appendChild(r);
    const done = (): void => r.remove();
    const anim = typeof r.animate === 'function' ? r.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1100, easing: 'ease-out' }) : null;
    if (anim) anim.onfinish = done;
    else window.setTimeout(done, 1100);
  }

  // ------------------------------------------------------------ looks

  /**
   * Links to a note or node this file no longer has show grey and struck through (their text stays; undoing the
   * delete brings the note and the link back). Only links of this file are checked: another file's are not read.
   * [of]: the Node whose note [scope] is, when it is not drawn on the map.
   */
  mark(scope: ParentNode, of?: string): void {
    const links = scope.querySelectorAll<HTMLElement>('a.fn-wiki');
    if (links.length === 0) return;
    const root = this.view.root();
    if (!root) return;
    for (const a of Array.from(links)) {
      const target = wikiOf(a.getAttribute('data-href') ?? '') ?? '';
      const parts = parseWiki(target);
      const at = this.fileOf(of ?? ownerUnder(a) ?? undefined, a.closest('.fn-title') === null); // (the cards of a board are in its file)
      if (parts.id === null || !this.namesThisFile(parts, at)) { a.classList.remove('fn-broken'); continue; }
      this.titles ??= new Map(this.view.files.here().map((p) => [p.id, p.title]));
      this.ids ??= new Set([...walk(root)].map((t) => t.id));
      const title = this.titles.get(parts.id);
      // A line of a note has its place in the list too (its id is the line's).
      // (One with no name in an .md may be a block with an id of Obsidian's own.)
      const there = this.ids.has(parts.id) || title !== undefined || (at !== null && parts.file === '');
      a.classList.toggle('fn-broken', !there);
      // The words of a link never change when the note is renamed (they were written with the link); hovering shows the
      // note's title now. A link with no words ([[#^id]], typed by hand) shows the title in their place.
      a.title = there ? (title ?? '') : BROKEN_LINK;
      // (Not in a Node's title: its box was measured with the words as written.)
      if (there && title && a.textContent === target && !a.closest('.fn-title')) a.textContent = title;
    }
  }

  /** A link to another Forma file under the mouse: its hover text is the title there, read when the mouse gets to it (the file is read once per version). */
  hover(e: MouseEvent): void {
    const t = e.target as Node | null;
    const a = t?.instanceOf(Element) ? t.closest<HTMLElement>('a.fn-wiki') : null;
    if (!a) return;
    const parts = parseWiki(wikiOf(a.getAttribute('data-href') ?? '') ?? '');
    if (parts.id === null || this.namesThisFile(parts)) return;
    void this.view.files.titleOf(parts).then((t) => { a.title = t ?? BROKEN_LINK; });
  }
}
