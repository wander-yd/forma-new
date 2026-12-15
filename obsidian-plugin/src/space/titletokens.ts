// "@waiting" and "!1" typed in a Node's title (design docs/design/typing-tags-priority.md, I2). While the plain text box over
// a title is open, this watches what is typed: "@" at a word's start lists the tags, "!1" to "!3" offers a priority; Enter,
// Tab or a click picks; a space or Esc leaves the word as text. A pick takes the word out of the title and is kept here
// ([picks]) until the title closes: the editor writes them with the title as one undo step. Backspace right after a pick
// brings the word back. It never writes to the file, and it has no timer. The typed text is read only when it was typed
// by hand (never pasted). A word an input method is still building in Chinese waits for compositionend; a phone keyboard's
// English words, which it also calls composed, are followed as they are typed.

import { findTrigger, takeOut, type Takes, type Trigger } from '../tokens';
import { tagKey } from '../tags';
import type { TagRow } from '../tagpick';
import type { Priority } from '../board/priority';
import { InlineList } from '../ui/inlinelist';

type Row = { kind: 'tag'; name: string; have: boolean; isNew: boolean } | { kind: 'priority'; priority: 1 | 2 | 3 };

/** What the title being typed in gives this. */
export interface TokenSurface {
  /** The view's element the text box is in: the list hangs there too. */
  parent: HTMLElement;
  /** What the Node can take: a priority is not for the central Node. */
  can: Takes;
  /** The tags for [query] (src/tagpick.ts), counting the other Forma files' tags [others]. */
  rows(query: string, others: string[]): TagRow[];
  /** The tags of the other Forma files, asked once, when the first tag list is about to open. */
  others(): Promise<string[]>;
  /** The Node has this tag already (any case). */
  has(name: string): boolean;
  /** A pick was made or taken back: the map is laid out again with it. */
  changed(): void;
  /** Where the caret is on screen, px of the view; null when it cannot be told. */
  caret(): { x: number; y: number; w: number; h: number } | null;
  /** A phone: the list hangs above the caret (the soft keyboard is under it). */
  above: boolean;
}

/** What was picked while the title was open. */
export interface Picks { tags: string[]; priority: Priority | undefined }

interface Last { before: { value: string; caret: number }; after: { value: string; caret: number }; row: Row; added: boolean; priority: Priority | undefined }

export class TitleTokens {
  readonly picks: Picks = { tags: [], priority: undefined };
  private found: Trigger | null = null;
  private last: Last | null = null;
  private others: string[] | null = null;
  private readonly list: InlineList<Row>;

  constructor(private readonly input: HTMLTextAreaElement, private readonly s: TokenSurface, signal: AbortSignal) {
    const doc = input.ownerDocument;
    this.list = new InlineList<Row>(doc, s.parent, {
      render: (row, el) => this.render(doc, row, el),
      pick: (row) => this.pick(row),
    });
    input.addEventListener('input', (e) => {
      this.last = null;
      const kind = (e as InputEvent).inputType;
      this.look(!kind || kind === 'insertText' || kind === 'insertCompositionText', !!(e as InputEvent).isComposing);
    }, { signal });
    input.addEventListener('compositionend', () => this.look(true), { signal });
    input.addEventListener('blur', () => this.list.hide(), { signal });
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

  /** A key in the text box (not one of an input method): true when it was used here. */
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

  /** The tag list may have more rows now (the other files' tags came). */
  private refresh(): void { if (this.list.open) this.look(false); }

  destroy(): void { this.list.hide(); }

  // ------------------------------------------------------------ looking at what was typed

  private where(): { x: number; y: number; h: number; above: boolean } | null {
    const c = this.s.caret();
    return c ? { x: c.x, y: c.y, h: c.h, above: this.s.above } : null;
  }

  /** Looks at the text at the caret. [typed]: it was typed by hand, so a list may open; else only an open one follows. */
  private look(typed: boolean, composing = false): void {
    const input = this.input;
    let t = input.selectionStart === input.selectionEnd ? findTrigger(input.value, input.selectionStart, this.s.can) : null;
    // A phone's keyboard builds even English words as composed text, so the list follows them; but the letters of a word
    // still being built in Chinese are not a tag name yet: it waits for the word (compositionend).
    if (t && composing && t.kind === 'tag' && !/^[\w-]*$/.test(t.query)) t = null;
    if (!t || (!typed && !this.list.open)) { this.found = null; this.list.hide(); return; }
    let rows: Row[];
    if (t.kind === 'priority') rows = [{ kind: 'priority', priority: t.priority }];
    else {
      if (this.others === null) {
        this.others = [];
        void this.s.others().then((o) => { this.others = o; this.refresh(); }, () => undefined);
      }
      const found = this.s.rows(t.query, this.others);
      // Tags found first, the word as a new one last (unless it is a tag already, which is then the first row).
      rows = [...found.filter((r) => !r.isNew), ...found.filter((r) => r.isNew)].map((r) => ({ kind: 'tag', name: r.name, have: r.have === 'all' || this.picks.tags.some((x) => tagKey(x) === r.key), isNew: !!r.isNew }));
    }
    const at = this.where();
    this.found = rows.length > 0 && at ? t : null;
    if (this.found && at) this.list.show(rows, at);
    else this.list.hide();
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
    const input = this.input;
    const t = this.found;
    this.list.hide();
    this.found = null;
    // The list is for the word at the caret now; a list that is out of date picks nothing.
    const now = input.selectionStart === input.selectionEnd ? findTrigger(input.value, input.selectionStart, this.s.can) : null;
    if (!t || !now || now.start !== t.start || now.kind !== t.kind) return;
    const before = { value: input.value, caret: input.selectionStart };
    // The word as it is now (more letters may have come since the list was drawn).
    const out = takeOut(input.value, now.start, now.end);
    input.value = out.text;
    input.setSelectionRange(out.caret, out.caret);
    const previous = this.picks.priority;
    let added = false;
    if (row.kind === 'tag') {
      const key = tagKey(row.name);
      // A tag the Node has already, or one picked before, is not added again (the word still leaves the title).
      if (!this.s.has(row.name) && !this.picks.tags.some((x) => tagKey(x) === key)) { this.picks.tags.push(row.name); added = true; }
    } else this.picks.priority = row.priority;
    this.last = { before, after: { value: out.text, caret: out.caret }, row, added, priority: previous };
    this.s.changed();
  }

  /** Backspace right after a pick: the typed word is back and the pick is gone. False when the text moved on since. */
  private takeBack(): boolean {
    const input = this.input, last = this.last;
    if (!last || input.value !== last.after.value || input.selectionStart !== last.after.caret || input.selectionEnd !== last.after.caret) { this.last = null; return false; }
    this.last = null;
    input.value = last.before.value;
    input.setSelectionRange(last.before.caret, last.before.caret);
    if (last.row.kind === 'tag') {
      if (last.added) this.picks.tags.pop();
    } else this.picks.priority = last.priority;
    this.list.hide();
    this.s.changed();
    return true;
  }
}
