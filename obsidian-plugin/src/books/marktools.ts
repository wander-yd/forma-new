// Highlights on the page of the reader (docs/design/read-highlights.md §2): they are painted over the words (the CSS Custom
// Highlight of the window, so the book and its pages are not changed), a small bar by selected words or by a highlight that
// is pressed, and the Highlights list. What can be done to them, and Ctrl+Z, is markacts.ts; the files are ownmarks.ts.
// Needs no Obsidian.

import { BASE } from '../note/fill';
import { MarkActs, type Shown, byChapter, madeWords } from './markacts';
import { COLOURS, type MarkColour, type MarkPlace } from './marks';
import type { MarkFinder, Passage } from './markplace';
import type { MarksOut } from './marksout';
import type { BookMarks } from './ownmarks';
import { selectionIn } from './quote';
import { QUOTE_TYPE } from './spot';
import { rangeBetween, spotAt } from './spots';

/** What the app gives for highlights. */
export interface Marking {
  marks: BookMarks;
  /** What this device calls itself. */
  device: string | null;
  /** The colour used last, in a book or a note; null before any. */
  lastColour(): string | null;
  rememberColour(colour: MarkColour): void;
}

/** What the reader gives. */
export interface MarkPage {
  /** The box the page is in: the bar is put in it. */
  area: HTMLElement;
  /** What is shown of it: the column of the page. */
  frame: HTMLElement;
  doc(): Document;
  /** The chapter on the page; null when there is none. */
  shown(): { chapter: number; page: HTMLElement } | null;
  nameOf(chapter: number): string;
  button(id: string, label: string, icon: string, run: () => void): HTMLButtonElement;
  /** Words in [range] as they go to the clipboard. */
  words(range: Range): string | null;
  focus(): void;
  /** The highlights are not what they were. */
  changed(): void;
  now(): number;
  /** Highlights to a space. Left out: they stay in the book. */
  out?: MarksOut;
}

export const CANNOT_MARK = 'These words cannot be marked, as they are in this chapter more than once. Select a little more.';

const solid = (c: MarkColour): string => `rgb(${BASE[c].join(',')})`;
/** As behind words in a note (note/syntax/highlight.ts): the text keeps its own colour, in a light theme and a dark one. */
const tint = (c: MarkColour): string => `rgba(${BASE[c].join(',')},0.3)`;
const colourName = (c: MarkColour): string => c[0].toUpperCase() + c.slice(1);

export const MARK_CSS = `
.fn-book-mark { position: absolute; z-index: 3; display: flex; flex-direction: column; gap: 4px; max-width: calc(100% - 8px); padding: 4px; border: 1px solid var(--forma-background-modifier-border, #ccc); border-radius: 10px; background: var(--forma-background-primary, #fff); box-shadow: 0 3px 14px rgba(0,0,0,0.2); font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-mark-row { display: flex; align-items: center; justify-content: center; }
.fn-book .fn-book-mark-row .fn-book-btn { min-width: 34px; height: 34px; padding: 0 2px; }
.fn-book-sw { display: block; width: 22px; height: 22px; border-radius: 50%; }
.fn-book .fn-book-btn[aria-pressed="true"] .fn-book-sw { outline: 2px solid var(--forma-text-normal, #222); outline-offset: 2px; }
.fn-book-mark-line { width: 1px; height: 22px; margin: 0 4px; background: var(--forma-background-modifier-border, #ccc); }
.fn-book-mark textarea { box-sizing: border-box; width: 100%; min-width: 240px; margin: 0; resize: vertical; font: inherit; }
.fn-book-mark-say { width: 240px; max-width: 100%; padding: 4px 6px; color: var(--forma-text-muted, #666); }
.fn-book-tabs { display: flex; flex: none; gap: 4px; padding: 8px 8px 4px; }
.fn-book .fn-book-tabs .fn-book-btn { height: 34px; font-size: 14px; }
.fn-book .fn-book-tabs .fn-book-btn[aria-pressed="true"] { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.08)); font-weight: 600; }
.fn-book .fn-book-card { display: block; width: 100%; height: auto; margin: 0 0 6px; padding: 6px 8px; border: 1px solid var(--forma-background-modifier-border, #ccc); border-left-width: 4px; border-radius: 6px; background: var(--forma-background-primary, #fff); box-shadow: none; color: inherit; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; cursor: pointer; }
.fn-book .fn-book-card:disabled { cursor: default; opacity: 0.75; }
.fn-book-card span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; overflow: hidden; }
.fn-book-card em { display: block; margin-top: 4px; font-style: normal; color: var(--forma-text-muted, #666); }
.fn-book-card small { display: block; color: var(--forma-text-muted, #666); }
.fn-book .fn-book-remove { height: 32px; margin: -4px 0 8px; font-size: 13px; }
.fn-book .fn-book-put { width: 100%; height: 36px; margin: 6px 0 2px; border: 1px solid var(--forma-background-modifier-border, #ccc); border-radius: 6px; font-size: 14px; }
`;

interface Registry { set(name: string, h: unknown): void; delete(name: string): boolean }
interface Win { Highlight?: new (...r: Range[]) => unknown; CSS?: { highlights?: Registry } }

/** The bar is for words that are selected, or for a highlight that was pressed. */
type Target = { place: MarkPlace | null; range: Range; chapter: number } | { id: string };

let tools = 0;

export class MarkTools {
  private readonly acts: MarkActs;
  private readonly prefix = `forma-hl-${++tools}-`;
  private readonly style: HTMLStyleElement;
  private menu: HTMLElement | null = null;
  private target: Target | null = null;
  /** The highlight the bar is for, as it was: another device can delete it meanwhile, and what is done here still counts. */
  private held: Shown | null = null;
  /** Where a note is typed, and what it was when the bar opened or was last saved. */
  private note: HTMLTextAreaElement | null = null;
  private saved = '';
  private painted: Registry | null = null;
  private pressed: { x: number; y: number } | null = null;
  private gone = false;

  constructor(private readonly page: MarkPage, private readonly marking: Marking, private readonly finder: MarkFinder) {
    this.acts = new MarkActs(marking.marks);
    this.style = page.doc().createElement('style');
    this.style.textContent = `${COLOURS.map((c) => `::highlight(${this.prefix}${c}) { background-color: ${tint(c)}; }`).join('\n')}
::highlight(${this.prefix}note) { text-decoration: underline; text-decoration-thickness: 1px; }`;
    page.area.append(this.style);
    page.area.addEventListener('pointerdown', (e) => this.down(e));
  }

  /** Looks at the files of the devices again. */
  async refresh(): Promise<void> {
    const show = (): void => { if (!this.gone) { this.draw(); this.page.changed(); } };
    try {
      await this.marking.marks.refresh(show);
    } catch { /* a folder that cannot be read now: what is known stays */ }
    show();
  }

  // ------------------------------------------------------------- the paint

  private unpaint(): void {
    for (const name of [...COLOURS, 'note']) this.painted?.delete(this.prefix + name);
  }

  private rangeOf(at: Passage): Range | null {
    const shown = this.page.shown();
    return shown && at.chapter === shown.chapter ? rangeBetween(shown.page, at.from, at.to) : null;
  }

  private window(): Win | null { return this.page.doc().defaultView as unknown as Win | null; }

  /** Paints the highlights of the chapter on the page. */
  draw(): void {
    const win = this.window();
    this.unpaint();
    this.painted = win?.CSS?.highlights ?? null;
    if (!win?.Highlight || !this.painted) return;
    const by = new Map<string, Range[]>(), add = (name: string, r: Range): void => { by.set(name, [...(by.get(name) ?? []), r]); };
    for (const s of this.marking.marks.list()) {
      const range = s.place && this.rangeOf(s.place);
      if (!range) continue;
      add(s.colour, range);
      if (s.note !== '') add('note', range);
    }
    // (The words that a note is being typed for stay marked: the selection is gone.)
    if (this.note && this.target && 'range' in this.target) add(this.colour(), this.target.range);
    for (const [name, ranges] of by) this.painted.set(this.prefix + name, new win.Highlight(...ranges));
  }

  /** The highlight on the page at a point; the shortest, when there are more. */
  private at(x: number, y: number): Shown | null {
    let best: Shown | null = null, length = Infinity;
    for (const s of this.marking.marks.list()) {
      const range = s.place && this.rangeOf(s.place);
      if (!range) continue;
      if (![...range.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
      const l = range.toString().length;
      if (l < length) { best = s; length = l; }
    }
    return best;
  }

  // ------------------------------------------------------------- the pointer and keys

  /** Whether [node] is in the bar. */
  holds(node: Node | null): boolean { return !!node && !!this.menu?.contains(node); }
  get open(): boolean { return this.menu !== null; }

  private down(e: PointerEvent): void {
    if (e.button !== 0 || this.holds(e.target as Node)) return;
    // (A drag over words may begin beside them, in the margin.)
    const onPage = this.page.frame.contains(e.target as Node) || e.target === this.page.area;
    this.close();
    if (!onPage) return;
    this.pressed = { x: e.clientX, y: e.clientY };
    const win = this.page.doc().defaultView!;
    const up = (u: PointerEvent): void => {
      win.removeEventListener('pointerup', up, true);
      win.removeEventListener('pointercancel', up, true);
      const from = this.pressed, link = (e.target as Element).closest?.('[role="link"]');
      this.pressed = null;
      if (u.type !== 'pointerup' || !from) return;
      // (The selection is made by the time of the next task, also after a double click.)
      win.setTimeout(() => {
        if (this.gone || this.menu) return;
        const range = this.selection();
        if (range) this.openNew(range);
        else if (!link && Math.hypot(u.clientX - from.x, u.clientY - from.y) < 5) {
          const hit = this.at(u.clientX, u.clientY);
          if (hit) this.openOld(hit);
        }
      }, 0);
    };
    win.addEventListener('pointerup', up, true);
    win.addEventListener('pointercancel', up, true);
  }

  /** The words selected on the page; null when none are. */
  private selection(): Range | null {
    const shown = this.page.shown(), range = shown && selectionIn(shown.page);
    return range && this.page.words(range) !== null ? range : null;
  }

  private placeOf(range: Range): MarkPlace | null {
    const shown = this.page.shown();
    if (!shown) return null;
    const from = spotAt(shown.page, range.startContainer, range.startOffset), to = spotAt(shown.page, range.endContainer, range.endOffset);
    return from && to && this.finder.name(shown.chapter, from, to);
  }

  /** Ctrl+Alt+H, as in a note: the colour used last on the selected words, or off where they are marked. */
  hotkey(): void {
    const range = this.menu ? null : this.selection();
    if (range) this.openNew(range);
    const target = this.target;
    if (!target) return;
    if ('range' in target) { this.pick(this.colour()); return; }
    const there = this.current(target.id);
    // (What was written is not thrown away by a key: the bar shows, with its trash.)
    if (there && there.note === '') this.remove(there);
  }

  /** Escape: the bar goes, and the words are no longer selected. */
  dismiss(): void {
    this.close();
    this.unselect();
  }

  undo(): void {
    this.close();
    if (this.acts.undo()) this.after();
  }

  // ------------------------------------------------------------- the bar

  private colour(): MarkColour {
    const last = this.marking.lastColour();
    return COLOURS.find((c) => c === last) ?? 'yellow';
  }

  private openNew(range: Range): void {
    const shown = this.page.shown();
    if (!shown) return;
    const place = this.placeOf(range), found = place && this.finder.find(place), there = found ? this.acts.atPlace(found) : undefined;
    // (Words that are marked already are that highlight, with what was written.)
    if (there) this.openOld(there);
    else this.show({ place, range, chapter: shown.chapter });
  }

  private openOld(mark: Shown): void {
    this.show({ id: mark.mark.id });
    if (mark.note !== '') this.typing(false);
  }

  private current(id: string): Shown | null {
    return this.acts.byId(id) ?? (this.held?.marks.some((m) => m.id === id) ? this.held : null);
  }

  private show(target: Target): void {
    this.close();
    const doc = this.page.doc(), menu = doc.createElement('div'), row = doc.createElement('div');
    menu.className = 'fn-book-mark';
    row.className = 'fn-book-mark-row';
    this.target = target;
    this.menu = menu;
    const old = 'id' in target ? this.acts.byId(target.id) : undefined, can = 'id' in target ? !!old : target.place !== null;
    this.held = old ?? null;
    this.saved = old?.note ?? '';
    if (can) {
      for (const c of COLOURS) {
        const b = this.page.button(`mark-${c}`, colourName(c), '', () => this.pick(c)), dot = doc.createElement('span');
        dot.className = 'fn-book-sw';
        dot.style.backgroundColor = solid(c);
        dot.style.opacity = '0.65';
        b.textContent = '';
        b.append(dot);
        if (old) b.setAttribute('aria-pressed', String(old.colour === c));
        row.append(b);
      }
      const line = doc.createElement('span');
      line.className = 'fn-book-mark-line';
      row.append(line, this.page.button('mark-note', 'Write a note', 'message-square', () => this.typing(true)));
    }
    row.append(this.page.button('mark-copy', 'Copy', 'copy', () => this.copy()));
    if (old) row.append(this.page.button('mark-delete', 'Delete highlight', 'trash-2', () => this.remove(old)));
    menu.append(row);
    if (!can) {
      const say = doc.createElement('div');
      say.className = 'fn-book-mark-say';
      say.textContent = CANNOT_MARK;
      menu.append(say);
    }
    this.page.area.append(menu);
    this.move();
  }

  /** The place where the note is written. */
  private typing(focus: boolean): void {
    if (!this.menu) return;
    if (!this.note) {
      const box = this.page.doc().createElement('textarea');
      box.rows = 3;
      box.placeholder = 'Write a note';
      box.setAttribute('aria-label', 'Note');
      box.value = this.saved;
      box.addEventListener('keydown', (e) => {
        // (Enter saves; Shift+Enter is a new line. Not while a word is being put together, as in Chinese.)
        if (e.isComposing) { e.stopPropagation(); return; }
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); this.close(); this.page.focus(); }
      });
      box.addEventListener('blur', () => { if (this.note === box) this.commit(); });
      this.note = box;
      this.menu.append(box);
      this.move();
      this.draw();
    }
    if (focus) this.note.focus({ preventScroll: true });
  }

  /** What was typed becomes the highlight's note; for selected words, only when there is something. */
  private commit(): void {
    const box = this.note, target = this.target;
    if (!box || !target) return;
    const note = box.value.trim() === '' ? '' : box.value;
    if (note === this.saved) return;
    if ('id' in target) {
      const now = this.current(target.id);
      if (!now) return;
      this.saved = note;
      this.acts.change(now, { note });
      this.held = this.acts.byId(target.id) ?? now;
    } else if (target.place) {
      this.saved = note;
      const id = this.acts.mark(target.place, this.colour(), note, this.page.nameOf(target.chapter) || null);
      this.target = { id };
      this.held = this.acts.byId(id) ?? null;
    }
    this.after();
  }

  private pick(colour: MarkColour): void {
    const target = this.target;
    if (!target) return;
    this.marking.rememberColour(colour);
    if ('id' in target) {
      this.commit();
      const now = this.current(target.id);
      if (now) this.acts.change(now, { colour });
    } else {
      if (!target.place) return;
      const note = this.note && this.note.value.trim() !== '' ? this.note.value : '';
      this.note = null;
      this.acts.mark(target.place, colour, note, this.page.nameOf(target.chapter) || null);
    }
    this.note = null;
    this.close();
    this.unselect();
    this.after();
    this.page.focus();
  }

  private remove(mark: Shown): void {
    this.note = null;
    this.close();
    this.drop(mark);
    this.page.focus();
  }

  /** Deletes a highlight, here or from the list. */
  drop(mark: Shown): void {
    this.acts.remove(mark);
    this.unselect();
    this.after();
  }

  private copy(): void {
    const target = this.target;
    if (!target) return;
    let range: Range | null = null;
    if ('range' in target) range = target.range;
    else {
      const place = this.current(target.id)?.place;
      range = place ? this.rangeOf(place) : null;
    }
    const words = range && this.page.words(range);
    if (words) void this.page.doc().defaultView!.navigator.clipboard?.writeText(words);
    this.close();
    this.unselect();
    this.page.focus();
  }

  private unselect(): void { this.page.doc().defaultView!.getSelection()?.removeAllRanges(); }

  private after(): void {
    this.draw();
    this.page.changed();
  }

  /** Closes the bar; a note that was typed is saved. */
  close(): void {
    if (!this.menu) return;
    this.commit();
    const menu = this.menu, typed = this.note !== null;
    // (Forgotten first: taking a focused box away makes it say "blur".)
    this.menu = null;
    this.note = null;
    this.target = null;
    menu.remove();
    if (typed) this.draw();
  }

  /** The page was laid out anew: the bar goes above its words, else below them. */
  move(): void {
    // (The tab was moved to a window of its own: the paint is put there.)
    if ((this.window()?.CSS?.highlights ?? null) !== this.painted) this.draw();
    const menu = this.menu, target = this.target;
    if (!menu || !target) return;
    const place = 'id' in target ? this.current(target.id)?.place : null;
    const range = 'range' in target ? target.range : place ? this.rangeOf(place) : null;
    const frame = this.page.frame.getBoundingClientRect(), area = this.page.area.getBoundingClientRect();
    const rects = [...(range?.getClientRects() ?? [])].filter((r) => r.width > 0 && r.right > frame.left + 1 && r.left < frame.right - 1);
    if (rects.length === 0) return;
    const first = rects[0], last = rects[rects.length - 1], w = menu.offsetWidth, h = menu.offsetHeight;
    let top = first.top - area.top - h - 8;
    if (top < 4) top = last.bottom - area.top + 8;
    menu.style.top = `${Math.max(4, Math.min(top, area.height - h - 4))}px`;
    menu.style.left = `${Math.max(4, Math.min(first.left + first.width / 2 - area.left - w / 2, area.width - w - 4))}px`;
  }

  // ------------------------------------------------------------- the list

  /** Fills [list] with the highlights of the book, by chapter; [go] shows the place of one. */
  list(list: HTMLElement, go: (at: Passage) => void): void {
    const doc = this.page.doc(), groups = byChapter(this.marking.marks.list(), (c) => this.page.nameOf(c));
    const note = (words: string): void => {
      const el = doc.createElement('div');
      el.className = 'fn-book-note';
      el.textContent = words;
      list.append(el);
    };
    if (groups.length === 0) note('No highlights yet. Select words in the book, then press a colour.');
    for (const group of groups) {
      if (group.name) note(group.name);
      for (const s of group.marks) {
        const card = doc.createElement('button');
        card.type = 'button';
        card.className = 'fn-book-card';
        card.style.borderLeftColor = solid(s.colour);
        const words = doc.createElement('span'), meta = doc.createElement('small');
        words.textContent = s.mark.text;
        card.append(words);
        if (s.note) {
          const own = doc.createElement('em');
          own.textContent = s.note;
          card.append(own);
        }
        meta.textContent = madeWords(s, this.marking.device, this.page.now());
        card.append(meta);
        const place = s.place;
        card.disabled = !place;
        if (place) card.addEventListener('click', (e) => { e.stopPropagation(); go(place); });
        const out = this.page.out;
        // (One that is found can be dragged to a space, where it is a note box with the link back.)
        if (place && out) {
          card.draggable = true;
          card.addEventListener('dragstart', (e) => {
            const text = out.drag(s);
            if (text === null || !e.dataTransfer) { e.preventDefault(); return; }
            e.dataTransfer.setData('text/plain', text);
            e.dataTransfer.setData(QUOTE_TYPE, text);
            e.dataTransfer.effectAllowed = 'copy';
          });
        }
        list.append(card);
        // (It cannot be pressed in the book: it is deleted here.)
        if (!place) list.append(this.page.button('mark-remove', 'Delete', '', () => { this.drop(s); this.page.focus(); }));
        if (!place) list.lastElementChild!.classList.add('fn-book-remove');
      }
    }
    const out = this.page.out;
    if (groups.length === 0 || !out) return;
    const all = this.page.button('mark-put', 'Put all on the space', '', () => { out.all(this.marking.marks.list()); this.page.focus(); });
    all.classList.add('fn-book-put');
    list.append(all);
  }

  destroy(): void {
    this.close();
    this.gone = true;
    this.unpaint();
    this.style.remove();
  }
}
