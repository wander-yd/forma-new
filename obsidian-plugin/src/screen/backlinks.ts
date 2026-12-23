// Who links here (note/backlinks.ts): what is known of the other files, the counts the map shows, and the list a click on a
// count opens (beside it on a desktop, a sheet on a phone). Part of the map screen (src/mapscreen.ts).
import { type Backlink, RefScan, backlinksFor, refsIn, type Others } from '../note/backlinks';
import { backlinkList, backlinkPopover, isolate } from '../ui/backlinklist';
import type { MenuEntry } from '../viewhost';
import { docOf } from '../dockey';
import { docTopics } from '../store/fold';
import type { ScreenParts } from './parts';

/** Who links to each Node and note box of the file shown: the counts on the map, and the "Linked from" list. */
export class ScreenBacklinks {
  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'doorJoin' | 'doors' | 'host' | 'linkFiles' | 'links' | 'notePages' | 'openForma' | 'openInVault' | 'outside' | 'render' | 'shell' | 'sprintBoxes' | 'svg' | 'viewport'>) {}

  /** What is known of the other files and Obsidian notes that link to places of this file, as last read (obsidian/links.ts). */
  private others: Others | null = null;

  private timer = 0;

  /** What the last read of this space's links worked out, reused while a Node's text stays (a redraw reads again). */
  private readonly refScan = new RefScan();

  /** Closes the open "Linked from" list (it takes its own listeners off), null when none is open. */
  private shut: (() => void) | null = null;

  /** The "Linked from" list is open. */
  get isOpen(): boolean { return this.shut !== null; }

  /** Who links to each note box and Node of this file: its own links, the other Forma files' and the notes' as last read. */
  map(): Map<string, Backlink[]> {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!root) return new Map();
    const o = this.others;
    // (An .md that a note box here shows: its links are the box's.)
    const shown = o?.notes.length ? new Set(docTopics([this.s.host.doc!.sheets[0]]).map((t) => docOf(t)!.file)) : null;
    return backlinksFor(root, this.s.shell.file()?.path ?? '', refsIn(root, this.refScan), {
      forma: o?.forma ?? [], notes: (shown?.size ? o?.notes.filter((n) => !shown.has(n.path)) : o?.notes) ?? [], resolve: (name, from) => this.s.linkFiles.resolvePath(name, from),
    });
  }

  counts(): ReadonlyMap<string, number> {
    const out = new Map<string, number>();
    for (const [id, list] of this.map()) out.set(id, list.length);
    return out;
  }

  /** The menu item that shows who links to [id], when somebody does. */
  menuItem(id: string): MenuEntry | null {
    return this.map().has(id) ? { title: 'Linked from…', icon: 'link', cmd: { do: 'backlinks', id } } : null;
  }

  /** Reads the other files again in a moment (a burst of changes makes one read) and draws the counts when they changed. */
  refresh(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const at = this.s.shell.file()?.path;
      if (!at) return;
      void this.s.doors.refresh();
      this.s.sprintBoxes.refreshDoors();
      this.s.doorJoin.refresh(this.s.host.doc?.sheets[0]);
      void this.s.outside.refresh();
      void this.s.linkFiles.backlinkSources().then((o) => {
        if (this.s.shell.file()?.path !== at) return; // another file was opened while it read
        const before = this.key();
        this.others = o;
        // Draws again only when what the map shows changed (a count or the Linked from… item), so a read in the middle of a drag costs nothing.
        if (this.key() !== before) this.s.render();
      }, () => undefined);
    }, 600);
  }

  /** What the map shows of who links, as one string (the counts). */
  private key(): string {
    return [...this.counts()].map(([id, n]) => `${id}:${n}`).join(',');
  }

  /** Another file is shown: what was read for the last one goes, and its open list closes. */
  forget(): void {
    this.others = null;
    this.close();
  }

  /** The screen goes: a read still waiting does not start. */
  stop(): void { window.clearTimeout(this.timer); }

  private close(): void {
    const shut = this.shut;
    this.shut = null;
    shut?.();
  }

  /** What a pick in the list does: go to the note or Node that has the link, in this space, in another file, or in Obsidian. */
  open(b: Backlink): void {
    this.close();
    if (b.kind === 'here') {
      this.s.links.goTo(b.from);
      // A phone reads a note on its page.
      if (this.s.shell.platform.isPhone && this.s.boxes.some((x) => x.id === b.from && x.noteLines)) this.s.notePages.open(b.from);
    }
    else if (b.kind === 'forma') this.s.openForma(b.path, b.from, false);
    else this.s.openInVault(b.path, false);
  }

  /** The list of who links to [id]: beside its count on a desktop, a sheet over the bottom of the view on a phone. */
  show(id: string): void {
    const items = this.map().get(id) ?? [];
    if (items.length === 0) return;
    this.close();
    const doc = this.s.contentEl.ownerDocument;
    const open = (b: Backlink): void => this.open(b);
    if (this.s.shell.platform.isPhone) {
      const sheet = doc.createElement('div');
      sheet.className = 'fn-bl-sheet';
      sheet.dataset.forma = 'backlink-list';
      const head = doc.createElement('div');
      head.className = 'fn-bl-head';
      head.textContent = items.length === 1 ? 'Linked from 1 place' : `Linked from ${items.length} places`;
      sheet.append(head, backlinkList(doc, items, open));
      isolate(sheet);
      const away = (e: Event): void => { if (!sheet.contains(e.target as Node)) this.close(); };
      const timer = window.setTimeout(() => doc.addEventListener('pointerdown', away, true), 0);
      this.s.contentEl.appendChild(sheet);
      this.shut = () => { window.clearTimeout(timer); doc.removeEventListener('pointerdown', away, true); sheet.remove(); };
      return;
    }
    const b = this.s.boxes.find((x) => x.id === id);
    const r = this.s.svg.getBoundingClientRect();
    const { tx, ty, scale } = this.s.viewport;
    const near = b
      ? { left: r.left + tx + b.x * scale, top: r.top + ty + b.y * scale, right: r.left + tx + (b.x + b.w) * scale, bottom: r.top + ty + (b.y + b.h) * scale }
      : { left: r.left + 20, top: r.top + 20, right: r.left + 20, bottom: r.top + 20 };
    this.shut = backlinkPopover(doc, this.s.contentEl, near, items, open, () => { this.shut = null; });
  }
}
