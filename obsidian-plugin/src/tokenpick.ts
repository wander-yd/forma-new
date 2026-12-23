// "#waiting" and "!1" typed in text (design docs/design/typing-tags-priority.md, I2 and I3): the part every place that is
// typed in shares. A [TokenField] says what is typed (the text round the caret) and how a word is taken out of it; this
// watches it: "#" at a word's start lists the tags, "!1" to "!3" offers a priority; Enter, Tab or a click picks; a space
// or Esc leaves the word as text. A pick takes the word out of the text and is kept in [picks] until the editor closes:
// the editor writes them with the text as one undo step. Backspace right after a pick brings the word back. It never
// writes to the file, and it has no timer. A word an input method is still building in Chinese waits until it is done;
// a phone keyboard's English words, which it also calls composed, are followed as they are typed.

import { findTrigger, takeOut, type Takes, type Trigger } from './tokens';
import { tagKey } from './tags';
import type { TagRow } from './tagpick';
import type { Priority } from './board/priority';
import { InlineList } from './ui/inlinelist';

type Row = { kind: 'tag'; name: string; have: boolean; isNew: boolean } | { kind: 'priority'; priority: 1 | 2 | 3 };

/** The text a caret is in, as the tokens see it. */
export interface TokenField {
  /** The line the caret is in and the caret in it; null when something is selected, or the caret is where nothing may start (code, a link, a table cell). */
  read(): { text: string; caret: number } | null;
  /**
   * Takes the word [start] to [end] out of the line read (the text [out] is what is left, the caret where it goes). Returns
   * the call that puts it back, which answers false when the text has moved on since.
   */
  cut(start: number, end: number, out: { text: string; caret: number }): () => boolean;
}

/** What the place being typed in gives this. */
export interface TokenSurface {
  /** The view's element the list hangs in. */
  parent: HTMLElement;
  /** What the Node can take: a priority is not for the central Node or a note box. */
  can: Takes;
  /** The tags for [query] (src/tagpick.ts), counting the other Forma files' tags [others]. */
  rows(query: string, others: string[]): TagRow[];
  /** The tags of the other Forma files, asked once, when the first tag list is about to open. */
  others(): Promise<string[]>;
  /** The Node has this tag already (any case). */
  has(name: string): boolean;
  /** A pick was made or taken back. */
  changed(): void;
  /** Where the caret is on screen, px of [parent]; null when it cannot be told. */
  caret(): { x: number; y: number; w: number; h: number } | null;
  /** A phone: the list hangs above the caret (the soft keyboard is under it). */
  above: boolean;
}

/** What was picked while the text was open. */
export interface Picks { tags: string[]; priority: Priority | undefined }

interface Last { back: () => boolean; row: Row; added: boolean; priority: Priority | undefined }

export class TokenPick {
  readonly picks: Picks = { tags: [], priority: undefined };
  private found: Trigger | null = null;
  private last: Last | null = null;
  private others: string[] | null = null;
  /** Where a typed word starts that has no row yet (a "#" alone, before the other files' tags are read), else null. */
  private waiting: number | null = null;
  /** The editor is gone: a late reply with the other files' tags must not open a list for it. */
  private gone = false;
  private readonly list: InlineList<Row>;

  constructor(private readonly field: TokenField, private readonly s: TokenSurface, doc: Document) {
    this.list = new InlineList<Row>(doc, s.parent, {
      render: (row, el) => this.render(doc, row, el),
      pick: (row) => this.pick(row),
    });
  }

  /** Is the list showing? */
  get open(): boolean { return this.list.open; }
  /** Was anything picked (and not taken back)? */
  get any(): boolean { return this.picks.tags.length > 0 || this.picks.priority !== undefined; }

  /** The map moved or was drawn again: the list stays at the caret. */
  place(): void {
    if (!this.list.open) return;
    const at = this.where();
    if (at) this.list.place(at);
  }

  /** A key in the text (not one of an input method): true when it was used here. */
  key(e: KeyboardEvent): boolean {
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (this.list.open && plain) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.list.move(e.key === 'ArrowDown' ? 1 : -1); return true; }
      if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); this.pickCurrent(); return true; }
      if (e.key === 'Escape') { e.preventDefault(); this.list.hide(); return true; }
    }
    if (e.key === 'Backspace' && plain && !e.shiftKey && this.last && this.takeBack()) { e.preventDefault(); return true; }
    return false;
  }

  /** The row the keys are on is picked (Tab and Enter). */
  pickCurrent(): void {
    const row = this.list.current;
    if (row) this.pick(row);
  }

  /** The picks were written (the editor goes on): they are the file's now, and nothing is left to take back. */
  settle(): void {
    this.picks.tags.length = 0;
    this.picks.priority = undefined;
    this.last = null;
  }

  /** The text changed by hand or otherwise: a pick can no longer be taken back with Backspace. */
  forget(): void { this.last = null; }

  destroy(): void {
    this.gone = true;
    this.hide();
  }

  /** Hides the list (the focus left). */
  hide(): void { this.found = null; this.waiting = null; this.list.hide(); }

  // ------------------------------------------------------------ looking at what was typed

  private where(): { x: number; y: number; h: number; above: boolean } | null {
    const c = this.s.caret();
    return c ? { x: c.x, y: c.y, h: c.h, above: this.s.above } : null;
  }

  /** Looks at the text at the caret. [typed]: it was typed by hand, so a list may open; else only an open one follows. */
  look(typed: boolean, composing = false): void {
    if (this.gone) return;
    const r = this.field.read();
    let t = r ? findTrigger(r.text, r.caret, this.s.can) : null;
    // A phone's keyboard builds even English words as composed text, so the list follows them; but the letters of a word
    // still being built in Chinese are not a tag name yet: it waits for the word.
    if (t && composing && t.kind === 'tag' && !/^[\w-]*$/.test(t.query)) t = null;
    // (the editor may look again, for the caret alone, before the tags are read: the word typed is still waiting)
    const waited = !!t && t.start === this.waiting;
    this.waiting = null;
    if (!t || (!typed && !this.list.open && !waited)) { this.found = null; this.list.hide(); return; }
    let rows: Row[];
    if (t.kind === 'priority') rows = [{ kind: 'priority', priority: t.priority }];
    else {
      if (this.others === null) {
        this.others = [];
        // A "#" alone has no row before they are read when this file has no tags: the list opens when they are.
        void this.s.others().then((o) => { this.others = o; if (this.list.open || this.waiting !== null) this.look(false); }, () => undefined);
      }
      const found = this.s.rows(t.query, this.others);
      // Tags found first, the word as a new one last (unless it is a tag already, which is then the first row).
      rows = [...found.filter((x) => !x.isNew), ...found.filter((x) => x.isNew)].map((x) => ({ kind: 'tag', name: x.name, have: x.have === 'all' || this.picks.tags.some((p) => tagKey(p) === x.key), isNew: !!x.isNew }));
    }
    const at = this.where();
    this.found = rows.length > 0 && at ? t : null;
    if (this.found && at) this.list.show(rows, at);
    else { this.list.hide(); this.waiting = t.kind === 'tag' ? t.start : null; }
  }

  private render(doc: Document, row: Row, el: HTMLElement): void {
    if (row.kind === 'priority') {
      el.dataset.row = `p${row.priority}`;
      el.textContent = `Priority ${row.priority}`;
      return;
    }
    el.dataset.row = row.isNew ? `new:${row.name}` : row.name;
    const chip = el.appendChild(doc.createElement('span'));
    chip.className = 'fm-tag';
    chip.textContent = row.name;
    if (row.isNew || row.have) {
      const note = el.appendChild(doc.createElement('span'));
      note.className = 'forma-inline-note';
      note.textContent = row.isNew ? 'New tag' : '✓';
    }
  }

  // ------------------------------------------------------------ picking

  private pick(row: Row): void {
    const t = this.found;
    this.list.hide();
    this.found = null;
    // The list is for the word at the caret now; a list that is out of date picks nothing.
    const r = this.field.read();
    const now = r ? findTrigger(r.text, r.caret, this.s.can) : null;
    if (!r || !t || !now || now.start !== t.start || now.kind !== t.kind) return;
    // The word as it is now (more letters may have come since the list was drawn).
    const out = takeOut(r.text, now.start, now.end);
    const previous = this.picks.priority;
    let added = false;
    if (row.kind === 'tag') {
      const key = tagKey(row.name);
      // A tag the Node has already, or one picked before, is not added again (the word still leaves the text).
      if (!this.s.has(row.name) && !this.picks.tags.some((x) => tagKey(x) === key)) { this.picks.tags.push(row.name); added = true; }
    } else this.picks.priority = row.priority;
    // The picks are in place before the text changes: what shows the text drawn again shows them too.
    const back = this.field.cut(now.start, now.end, out);
    this.last = { back, row, added, priority: previous };
    this.s.changed();
  }

  /** Backspace right after a pick: the typed word is back and the pick is gone. False when the text moved on since. */
  private takeBack(): boolean {
    const last = this.last;
    this.last = null;
    if (!last) return false;
    if (last.row.kind === 'tag') {
      if (last.added) this.picks.tags.pop();
    } else this.picks.priority = last.priority;
    if (!last.back()) {
      // The text moved on: the pick stays as it was.
      if (last.row.kind === 'tag') { if (last.added) this.picks.tags.push(last.row.name); } else this.picks.priority = last.row.priority;
      return false;
    }
    this.list.hide();
    this.s.changed();
    return true;
  }
}
