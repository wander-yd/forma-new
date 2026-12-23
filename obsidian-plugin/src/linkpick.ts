// The list that opens while "[[" is typed (Obsidian's way): the places the Ctrl+K box finds (note/linkindex.ts), for the
// words typed after it. Enter, Tab or a click puts the link there; Escape closes the list and leaves the words. The part
// every place that is typed in shares, as src/tokenpick.ts is for "#": a [LinkField] says what is typed and writes the
// link. It has no timer and never writes to the file itself.

import { closeAfter, findLinkTrigger, type LinkTrigger } from './note/syntax/linktrigger';
import type { LinkHit, LinkSource } from './note/linkindex';
import { InlineList } from './ui/inlinelist';

/** The text a caret is in, as the link list sees it. */
export interface LinkField {
  /** The line the caret is in and the caret in it; null when something is selected, or no link may start there (code, a link). */
  read(): { text: string; caret: number } | null;
  /** The characters [start] to [end] of the line read become a link to [target] shown as [text], the caret after it. */
  put(start: number, end: number, target: string, text: string): void;
}

/** What the place being typed in gives this. */
export interface LinkSurface {
  /** The element the list hangs in. */
  parent: HTMLElement;
  /** A phone: the list hangs above the caret (the soft keyboard is under it). */
  above: boolean;
  /** Where the places come from; undefined when there is nowhere to look. */
  source(): LinkSource | undefined;
  /** The Node being typed in: not offered. */
  self?: string;
  /** Where the caret is on screen, px of [parent]; null when it cannot be told. */
  caret(): { x: number; y: number; w: number; h: number } | null;
}

export class LinkPick {
  private readonly list: InlineList<LinkHit>;
  /** The word last searched for; null when no link is being typed (or Escape closed the list). */
  private asked: LinkTrigger | null = null;
  /** Counts the searches: an answer to an older one is dropped. */
  private seq = 0;
  /** The search for [asked] has not answered yet. */
  private pending = false;
  /** The words the rows on screen answer (older than [asked] while a search is on the way). */
  private shown: string | null = null;
  private gone = false;

  constructor(private readonly field: LinkField, private readonly s: LinkSurface, doc: Document) {
    this.list = new InlineList<LinkHit>(doc, s.parent, {
      className: 'forma-linklist',
      render: (hit, el) => {
        el.dataset.row = hit.label;
        el.dataset.kind = hit.kind;
        for (const [cls, text] of [['forma-inline-label', hit.label], ['forma-inline-note', hit.detail]]) {
          const span = el.appendChild(doc.createElement('span'));
          span.className = cls;
          span.textContent = text;
        }
      },
      pick: (hit) => this.pick(hit),
    });
  }

  /** Is the list showing? */
  get open(): boolean { return this.list.open; }
  /** Is there anything Escape would close: the list, or a search that will open it? */
  get busy(): boolean { return this.list.open || this.pending; }

  /** The map moved or was drawn again: the list stays at the caret. */
  place(): void {
    if (!this.list.open) return;
    const at = this.where();
    if (at) this.list.place(at);
  }

  /** A key in the text (not one of an input method): true when it was used here. */
  key(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.key === 'Escape' && this.busy) this.hide();
    else if (!this.list.open) return false;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') this.list.move(e.key === 'ArrowDown' ? 1 : -1);
    else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) this.pickCurrent();
    else return false;
    e.preventDefault();
    return true;
  }

  /** The row the keys are on is picked (Tab and Enter): not while it answers older words than are typed now. */
  pickCurrent(): void {
    const hit = this.shown === this.asked?.query ? this.list.current : undefined;
    if (hit) this.pick(hit);
  }

  /**
   * Looks at the text at the caret. [typed]: it was typed by hand, so the list may open; else only an open one (or one
   * whose search is on its way) follows.
   */
  look(typed: boolean, composing = false): void {
    if (this.gone) return;
    const src = this.s.source();
    const r = src ? this.field.read() : null;
    const t = r ? findLinkTrigger(r.text, r.caret) : null;
    // Not typed: only the word the list is for is followed (a caret that moved into another "[[" opens nothing).
    if (!src || !t || (!typed && this.asked?.start !== t.start)) { this.hide(); return; }
    // The same word again (the caret was only looked at again): the list and its marked row stay.
    if (this.asked && this.asked.start === t.start && this.asked.query === t.query) { this.place(); return; }
    this.asked = t;
    this.pending = true;
    const mine = ++this.seq;
    src.search(t.query).then((found) => {
      if (mine !== this.seq || this.gone) return;
      this.pending = false;
      const hits = this.s.self ? found.filter((h) => h.target !== `#^${this.s.self}`) : found;
      const at = this.where();
      // Nothing found while an input method is still building a word: what is shown waits for the word.
      if (hits.length === 0 && composing) return;
      this.shown = t.query;
      if (hits.length > 0 && at) this.list.show(hits, at);
      else this.list.hide();
    }, () => { if (mine === this.seq) this.hide(); });
  }

  /** Closes the list (Escape, the focus left). */
  hide(): void {
    this.asked = null;
    this.pending = false;
    this.seq++;
    this.list.hide();
  }

  destroy(): void {
    this.gone = true;
    this.hide();
  }

  private where(): { x: number; y: number; h: number; above: boolean } | null {
    const c = this.s.caret();
    return c ? { x: c.x, y: c.y, h: c.h, above: this.s.above } : null;
  }

  private pick(hit: LinkHit): void {
    this.hide();
    const src = this.s.source();
    // The word as it is now (more letters may have come since the list was drawn).
    const read = (): { t: LinkTrigger; text: string } | null => {
      const r = this.field.read();
      const t = r ? findLinkTrigger(r.text, r.caret) : null;
      return r && t ? { t, text: r.text } : null;
    };
    const before = read();
    if (!before) return;
    // A line with no id yet gets it first (in this very note that changes no word, so the place typed at stays).
    if (hit.claim) src?.claim?.(hit.claim);
    const now = read() ?? before;
    this.field.put(now.t.start, now.t.end + closeAfter(now.text, now.t.end), hit.target, hit.text);
  }
}
