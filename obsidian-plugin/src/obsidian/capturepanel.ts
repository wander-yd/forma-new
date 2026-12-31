// The quick capture panel: the note editor (the same as a note's: bold, lists, to-dos, pictures) with the cursor in
// it, an @ list of branches above it (whole path, recent first), a # list of tags and the !1 to !3 priority row at the
// caret (the note editor's own; under the tags, what the word finds in Forma already, src/capturefound.ts), the picked branch, tags and priority as chips, and a short row of format buttons (@, #, B, •, ☐ and 📷 🖼 📎 for pictures and
// files). A day or hour typed in words ("tomorrow", "周五", "下午 3 点") is marked and shows as a chip (note/pm/whenmark.ts). Saves through [onSave]; the plugin decides where the text goes (src/obsidian/capture.ts). What the text
// becomes, and the @ rules, are src/capture.ts. Design: phone-notes.md section 6.

import { Modal } from 'obsidian';
import type { App } from 'obsidian';
import { BranchItem, rankBranches } from '../branchpick';
import { type Timed, branchQuery, captureTopic } from '../capture';
import { dayOf } from '../core/days';
import type { When } from '../when';
import { timeLabel } from '../whentake';
import { WhenWords } from '../note/pm/whenmark';
import { docFromText } from '../note/pm/convert';
import type { Clock, Words } from '../whenwords';
import { tagColour, tagKey } from '../tags';
import { tagRows } from '../tagpick';
import type { MoreRow } from '../tokenpick';
import { foundFor } from '../capturefound';
import type { SearchEntry } from '../search/entries';
import type { Priority } from '../board/priority';
import type { NoteTokenSurface } from '../note/pm/tokens';
import { NoteEditor } from '../note/editor';
import { FormatBar } from '../note/format-bar';
import { ensureNoteStyles } from '../note/css';
import type { Pictures } from '../attach/shown';
import type { LinkSource } from '../note/linkindex';
import { pickFiles } from '../ui/pick-files';

/** How many branches the @ list shows at once. */
export const SUGGEST_ROWS = 6;

/** What the panel opens with and where its text goes. */
export interface CaptureOptions {
  /** The branches the @ list offers. */
  items: BranchItem[];
  /** Ids of branches used lately, first in the @ list. */
  recent: string[];
  /** Puts the text under the branch (null = Inbox) with the tags, priority (0: none) and the day (and hour) typed in words, which the text is then without; true when it was saved. */
  onSave: (text: string, branch: BranchItem | null, tags: string[], priority: Priority, time?: Timed) => Promise<boolean>;
  /** The day "today" in the text is (the Daywheel's); the calendar's when left out. */
  today?(): string;
  /** The Daywheel's clock, for an hour typed with no day; the calendar's when left out. */
  clock?(): Clock;
  /** The tags already used, offered in the # list (asked when it first opens). */
  otherTags?(): Promise<string[]>;
  /**
   * What is in Forma already, listed under the tags of a "#word": the Nodes and note boxes of every Forma file (asked
   * with the tags). [master]: the map captured into. [open] goes to one of them. Left out: nothing is listed.
   */
  existing?: { master: string; entries(): Promise<{ path: string; entries: SearchEntry[] }[]>; open(path: string, id: string): void };
  /** The places "[[" lists to link to. */
  links?: LinkSource;
  /** Text to start with (a capture link's text). */
  initial?: string;
  /** A time filled in (Add task on a day of the Tasks tab): a day typed in the text goes before it; its chip takes it off. */
  when?: When;
  /** Unsaved text is kept under this key when the panel closes (Escape, Back, a tap outside) and comes back next time. */
  key?: string;
  /** Where a picture in the text is loaded from. */
  pictures?: Pictures;
  /** Files chosen with 📷 🖼 📎 or pasted: saved as attachments, their lines go in at the caret. Without it the three buttons are not shown. */
  pastePictures?(files: File[]): Promise<string[]>;
  /** A short message for the person. */
  notice?(message: string): void;
}

/** The buttons of the short bar, in order ("at" and "hash" are the @ and # buttons; the rest are the note editor's). */
const BAR = ['at', 'hash', 'bold', 'bullet', 'todo', 'camera', 'photos', 'files'] as const;

/** The two buttons of the bar that are the panel's own: each types its sign, and the list opens. */
const SIGNS = [['@', 'Pick a branch'], ['#', 'Add a tag']] as const;

/** Text typed but not saved when a panel closed, by [CaptureOptions.key]. */
const drafts = new Map<string, { text: string; branchId: string | null; tags: string[]; priority: Priority; plain: Words[] }>();

export class CapturePanel extends Modal {
  private branch: BranchItem | null = null;
  private editor: NoteEditor | null = null;
  private bar: FormatBar | null = null;
  private holder!: HTMLElement;
  private barHolder!: HTMLElement;
  private closed = false;
  /** Tags picked in an editor that is gone (a saved draft's). Those of this editor are its own (tokens.picks). */
  private tags: string[] = [];
  /** The same for the priority: a saved draft's. One picked in this editor goes before it. */
  private priority: Priority = 0;
  /** When the @ or # list was last hidden by Escape: the same key must not also close the panel. */
  private hidAt = 0;
  private chip!: HTMLElement;
  private list!: HTMLElement;
  private rows: BranchItem[] = [];
  private busy = false;
  /** The day words of this editor's first line. */
  private words: WhenWords | null = null;
  /** The Forma files' Nodes and note boxes, read when a "#" list first opens. */
  private files: { path: string; entries: SearchEntry[] }[] = [];
  /** The day chip and the repeat line as they are drawn, to draw them only when they change. */
  private said = '';
  /** The time filled in, until it is taken off. */
  private filled: When | undefined;
  private repeatLine!: HTMLElement;
  private items: BranchItem[];
  /** The branch the saved draft had, while it is not in the list yet (branches behind doors come a moment after the panel opens). */
  private draftBranch: string | null = null;
  private recent: string[];
  private onSave: CaptureOptions['onSave'];

  constructor(app: App, private opts: CaptureOptions) {
    super(app);
    this.items = opts.items;
    this.recent = opts.recent;
    this.onSave = opts.onSave;
    this.filled = opts.when;
  }

  onOpen(): void {
    this.closed = false;
    const el = this.contentEl;
    el.empty?.();
    el.classList.add('forma-capture');
    this.modalEl?.classList.add('forma-capture-modal');
    this.chip = el.appendChild(document.createElement('div'));
    this.chip.className = 'forma-capture-chip';
    this.list = el.appendChild(document.createElement('div'));
    this.list.className = 'forma-capture-list';
    this.list.setAttribute('role', 'listbox');
    const hint = el.appendChild(document.createElement('div'));
    hint.className = 'forma-capture-hint';
    hint.textContent = 'Type a thought. @ picks a branch (none: Inbox), # adds a tag or finds what is there, !1 to !3 a priority.';
    ensureNoteStyles(el.ownerDocument);
    this.holder = el.appendChild(document.createElement('div'));
    this.holder.className = 'forma-capture-editor';
    this.repeatLine = el.appendChild(document.createElement('div'));
    this.repeatLine.className = 'forma-capture-hint forma-capture-repeat';
    this.repeatLine.textContent = 'Repeating is not in Forma yet';
    this.barHolder = el.appendChild(document.createElement('div'));
    this.barHolder.className = 'forma-capture-bar';
    const draft = this.opts.key !== undefined ? drafts.get(this.opts.key) : undefined;
    if (this.opts.key !== undefined) drafts.delete(this.opts.key);
    this.draftBranch = draft?.branchId ?? null;
    this.tags = draft?.tags ?? [];
    this.priority = draft?.priority ?? 0;
    this.branch = this.items.find((i) => i.id === draft?.branchId) ?? null;
    if (this.branch) this.draftBranch = null;
    // Keys go to the @ list and to Ctrl+Enter before the editor sees them.
    this.holder.addEventListener('keydown', (e) => this.key(e), true);
    // A text that came with the panel (shared, a link's) is not read for a day: only what is typed. It stands after the draft.
    const kept = draft?.text ?? '';
    const shared = this.opts.initial ? (kept === '' ? 0 : docFromText(kept).doc.content.size) : undefined;
    this.mount([kept, this.opts.initial ?? ''].filter((t) => t !== '').join('\n'), draft?.plain ?? [], shared);
    const buttons = el.appendChild(document.createElement('div'));
    buttons.className = 'forma-capture-buttons';
    const button = (label: string, cta: boolean, next: boolean): void => {
      const b = buttons.appendChild(document.createElement('button'));
      b.textContent = label;
      if (cta) b.classList.add('mod-cta');
      // Keep the keyboard up: the text box keeps focus when a button is pressed.
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => void this.save(next));
    };
    button('Save and next', false, true);
    button('Save', true, false);
    // Escape with the @ or # list showing hides the list, not the panel (Obsidian's modal keys see Escape too).
    this.scope?.register([], 'Escape', () => {
      if (this.editor?.sourceOpen) { this.editor.dropSource(); return false; }
      if (this.rows.length === 0 && !this.editor?.listOpen && performance.now() - this.hidAt > 100) return true;
      this.hideList();
      return false;
    });
    this.drawChip();
    this.suggest();
  }

  onClose(): void {
    if (this.closed) return; // closed already
    this.closed = true;
    this.editor?.settle();
    const text = this.editor?.text ?? '';
    const tags = this.picked(), priority = this.pickedPriority();
    if (this.opts.key !== undefined && (text.trim() !== '' || tags.length > 0 || priority !== 0)) drafts.set(this.opts.key, { text, branchId: this.branch?.id ?? this.draftBranch, tags, priority, plain: this.editor && this.words ? this.words.plain(this.editor.view.state) : [] });
    this.unmount();
    this.contentEl.empty?.();
  }

  /** The editor (and its format buttons) with [text] in it, the cursor at its end. [plain], [shared]: what of it is not read for a day. */
  private mount(text: string, plain: Words[] = [], shared?: number): void {
    const doc = this.contentEl.ownerDocument;
    const words = new WhenWords(() => this.today(), () => this.clock(), () => this.drawWhen(), plain, shared);
    this.words = words;
    const editor = new NoteEditor(doc, text, {
      changed: () => undefined,
      moved: () => { this.bar?.update(); this.suggest(); this.drawWhen(); },
      openLink: () => undefined,
      left: () => undefined, // typing ends with Save or a close, not when the focus wanders (a button, a list)
      escape: () => undefined, // Escape is the panel's own (key), before the editor sees it
      pastePictures: this.opts.pastePictures,
      notice: this.opts.notice,
      tokens: this.tagTokens(),
      plugins: [words.plugin],
      links: this.opts.links,
      suggest: { parent: this.contentEl, above: this.contentEl.ownerDocument.defaultView?.matchMedia('(pointer: coarse)').matches ?? false },
    }, this.opts.pictures);
    this.editor = editor;
    this.holder.appendChild(editor.dom);
    const bar = new FormatBar(editor.view, {
      attach: this.opts.pastePictures ? (kind) => this.attach(editor, kind) : undefined,
    }, BAR);
    bar.dom.prepend(...SIGNS.map(([sign, label]) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.className = 'fn-page-btn fn-fmt';
      button.textContent = sign;
      button.setAttribute('aria-label', label);
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('click', () => this.typeSign(editor, sign));
      return button;
    }));
    this.bar = bar;
    this.barHolder.replaceChildren(bar.dom);
    window.setTimeout(() => { if (this.editor === editor) editor.focus(); }, 0);
  }

  private unmount(): void {
    this.words = null;
    this.bar?.destroy();
    this.bar = null;
    this.editor?.destroy();
    this.editor = null;
    this.barHolder?.replaceChildren();
  }

  /** 📷 🖼 📎: the phone's picker; what is chosen is saved as attachments and goes in at the caret. */
  private attach(editor: NoteEditor, kind: Parameters<typeof pickFiles>[1]): void {
    const add = this.opts.pastePictures;
    if (!add) return;
    void pickFiles(this.contentEl.ownerDocument, kind).then((files) => (files.length > 0 ? add(files) : [])).then((lines) => {
      if (lines.length === 0) return;
      // Save and next may have given the panel a new editor meanwhile: the files go in where the person is typing now.
      const now = this.closed ? null : this.editor;
      if (!now) { this.opts.notice?.('The panel closed before the files were added. They are saved in the attachment folder.'); return; }
      now.insertLines(lines.join('\n'));
      now.focus();
    }).catch((e) => this.opts.notice?.(`Could not add files: ${e instanceof Error ? e.message : String(e)}`));
  }

  /** What "#word" and "!1" typed in the box do: the tags to offer, the priority; what is picked leaves the text and shows as a chip. */
  private tagTokens(): NoteTokenSurface {
    const none = { id: '', title: '' }; // no Node yet: nothing is ticked, the tags to offer all come from [otherTags]
    return {
      parent: this.contentEl,
      // "#" alone opens the list too: the box's first line is a title, hardly ever a heading.
      can: { tag: true, priority: true, bare: true },
      rows: (query, others) => tagRows(none, [], others, query),
      others: () => {
        // What is there already is read beside the tags, which do not wait for it: the open list looks again when it is here.
        void this.opts.existing?.entries().then((files) => {
          this.files = files;
          this.editor?.tokens?.look(false, this.editor.view.composing);
        }, () => undefined);
        return this.opts.otherTags?.() ?? Promise.resolve([]);
      },
      more: (query) => this.more(query),
      has: (name) => this.tags.some((t) => tagKey(t) === tagKey(name)),
      changed: () => this.drawChip(),
      above: this.contentEl.ownerDocument.defaultView?.matchMedia('(pointer: coarse)').matches ?? false,
    };
  }

  /** The rows under the tags of a "#word": a branch is picked as with "@", anything else is opened, and the text waits for next time. */
  private more(query: string): MoreRow[] {
    const existing = this.opts.existing;
    if (!existing) return [];
    return foundFor(query, this.items, this.files, this.recent, existing.master).map((f): MoreRow => f.kind === 'under'
      ? { key: `under:${f.item.id}`, title: f.item.title, detail: f.item.path, action: 'Put under', run: () => this.pick(f.item) }
      : { key: `open:${f.id}`, title: f.title, detail: f.detail, action: 'Open', run: () => { this.close(); existing.open(f.path, f.id); } });
  }

  private today(): string {
    return this.opts.today?.() ?? dayOf();
  }

  private clock(): Clock {
    const d = new Date();
    return this.opts.clock?.() ?? { now: d.getHours() + d.getMinutes() / 60, start: 0 };
  }

  /**
   * The time of the capture, its hour, and the words that leave the text: what the first line says, else what is filled in.
   * An hour alone is on the day filled in; with a week or longer filled in it has no day, so it stays words.
   */
  private time(): { when: When; hour: { hour: number; minute: number } | null; cut: Words | null } | null {
    const read = this.timed(), filled = this.filled;
    if (!read) return filled ? { when: filled, hour: null, cut: null } : null;
    if (!read.alone || !filled) return read;
    return 'start' in filled ? { when: filled, hour: read.hour, cut: read.cut } : { when: filled, hour: null, cut: null };
  }

  /** The day the first line says, as it is now. */
  private timed() {
    return this.editor && this.words ? this.words.read(this.editor.view.state) : null;
  }

  /** The day chip and the repeat line, when what they say changed. */
  private drawWhen(): void {
    if (this.daySaid() !== this.said) this.drawChip();
  }

  private daySaid(): string {
    const time = this.time();
    const repeating = !!this.editor && !!this.words?.repeating(this.editor.view.state);
    return `${time ? timeLabel(time, this.today()) : ''}|${repeating}`;
  }

  /** The tags this capture will have. */
  private picked(): string[] {
    return [...this.tags, ...(this.editor?.tokens?.picks.tags ?? [])];
  }

  /** The priority this capture will have (0: none). */
  private pickedPriority(): Priority {
    return this.editor?.tokens?.picks.priority ?? this.priority;
  }

  /** The priority's chip was pressed: it goes. */
  private unrank(): void {
    this.priority = 0;
    const tokens = this.editor?.tokens;
    if (tokens) { tokens.picks.priority = undefined; tokens.forget(); }
    this.drawChip();
    this.editor?.focus();
  }

  /** A tag's chip was pressed: it goes. */
  private untag(name: string): void {
    this.tags = this.tags.filter((t) => t !== name);
    const tokens = this.editor?.tokens;
    const i = tokens?.picks.tags.indexOf(name) ?? -1;
    if (tokens && i >= 0) { tokens.picks.tags.splice(i, 1); tokens.forget(); }
    this.drawChip();
    this.editor?.focus();
  }

  /** The @ and # buttons: the sign at the caret, with a space before it unless one is there. */
  private typeSign(editor: NoteEditor, sign: string): void {
    const { state } = editor.view;
    const { $from } = state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\n');
    const lead = before === '' || /\s$/.test(before) ? '' : ' ';
    editor.view.dispatch(state.tr.insertText(`${lead}${sign}`));
    editor.focus();
  }

  /** The keys the panel takes before the editor: Escape, Ctrl+Enter saves, Enter picks the first branch of the @ list. */
  private key(e: KeyboardEvent): void {
    // Enter that ends an IME composition (Chinese, Japanese…) is not a pick or a save.
    if (e.isComposing || e.keyCode === 229) return;
    const save = e.key === 'Enter' && (e.ctrlKey || e.metaKey), at = e.target as Element | null;
    if (at?.closest?.('.fn-source')) return; // the link field of an attachment has its own keys
    if (!save && at?.closest?.('.fn-diagram, .fn-flow-text')) return; // and so has a flowchart that is clicked in
    // Escape hides the @ or # list when it is showing (or was a moment ago: Obsidian's own key handler may have got there first), else closes the panel.
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (this.rows.length > 0 || this.editor?.listOpen || performance.now() - this.hidAt < 100) this.hideList(); else this.close();
      return;
    }
    if (save) { e.preventDefault(); e.stopPropagation(); void this.save(false); return; }
    if (e.key === 'Enter' && !e.shiftKey && this.rows.length > 0) { e.preventDefault(); e.stopPropagation(); this.pick(this.rows[0]); }
  }

  /** The list changed (the branches of the files behind doors were read): the @ list and a draft's branch follow. */
  setItems(items: BranchItem[]): void {
    this.items = items;
    if (!this.branch && this.draftBranch !== null) {
      this.branch = items.find((i) => i.id === this.draftBranch) ?? null;
      this.draftBranch = null;
      if (this.branch && this.chip) this.drawChip();
    }
    if (this.editor && !this.closed) this.suggest();
  }

  /** The @word being typed before the caret (in its line), where it is in the document, or null. */
  private branchAtCaret(): { query: string; from: number; to: number } | null {
    const sel = this.editor?.view.state.selection;
    if (!sel || !sel.empty || !sel.$from.parent.isTextblock) return null;
    const before = sel.$from.parent.textBetween(0, sel.$from.parentOffset, undefined, '\n'); // a line break or other inline atom counts as one character, a blank: an @ after it starts a word
    const q = branchQuery(before, before.length);
    return q ? { query: q.query, from: sel.$from.start() + q.start, to: sel.from } : null;
  }

  /** Shows the @ list for the word being typed, or hides it. */
  private suggest(): void {
    const q = this.branchAtCaret();
    this.rows = q ? rankBranches(this.items, q.query, this.recent).slice(0, SUGGEST_ROWS) : [];
    this.list.replaceChildren();
    this.list.style.display = this.rows.length ? '' : 'none';
    for (const item of this.rows) {
      const row = this.list.appendChild(document.createElement('button'));
      row.className = 'forma-capture-row';
      row.setAttribute('role', 'option');
      const title = row.appendChild(document.createElement('span'));
      title.className = 'forma-capture-row-title';
      title.textContent = item.title;
      const path = row.appendChild(document.createElement('small'));
      path.className = 'forma-capture-row-path';
      path.textContent = item.path;
      row.addEventListener('pointerdown', (e) => e.preventDefault());
      row.addEventListener('click', () => this.pick(item));
    }
  }

  private hideList(): void {
    this.editor?.hideLists();
    this.rows = [];
    this.hidAt = performance.now();
    this.list.replaceChildren();
    this.list.style.display = 'none';
  }

  /** Branch [item] picked from the list: it becomes the chip and the @word leaves the text. */
  private pick(item: BranchItem): void {
    const q = this.branchAtCaret(), editor = this.editor;
    if (q && editor) {
      // The @word leaves the text, and one of the spaces it leaves doubled.
      const { state } = editor.view;
      const para = state.selection.$from.parent;
      const start = state.selection.$from.start();
      const beforeText = para.textBetween(0, q.from - start, undefined, '\n'), afterText = para.textBetween(q.to - start, para.content.size, undefined, '\n');
      let from = q.from, to = q.to;
      if (afterText.startsWith(' ') && (beforeText === '' || /\s$/.test(beforeText))) to++;
      else if (afterText === '' && beforeText.endsWith(' ')) from--;
      editor.view.dispatch(state.tr.delete(from, to));
    }
    this.branch = item;
    this.drawChip();
    this.hideList();
    this.editor?.focus();
  }

  private drawChip(): void {
    this.chip.replaceChildren();
    this.said = this.daySaid();
    if (this.repeatLine) this.repeatLine.style.display = this.said.endsWith('|true') ? '' : 'none';
    const b = this.branch;
    const label = this.chip.appendChild(document.createElement('span'));
    label.textContent = b ? b.path : 'Inbox';
    label.className = b ? 'forma-capture-chip-label' : 'forma-capture-chip-label is-default';
    const close = (name: string, run: () => void): HTMLButtonElement => {
      const x = this.chip.appendChild(document.createElement('button'));
      x.type = 'button';
      x.textContent = '×';
      x.setAttribute('aria-label', name);
      x.addEventListener('pointerdown', (e) => e.preventDefault());
      x.addEventListener('click', run);
      return x;
    };
    if (b) close('Back to Inbox', () => { this.branch = null; this.drawChip(); this.editor?.focus(); });
    // Each tag is its own chip: a press on it takes it off.
    for (const name of this.picked()) {
      const x = close(`Remove tag ${name}`, () => this.untag(name));
      x.className = 'fm-tag forma-capture-tag';
      x.dataset.tag = name;
      x.dataset.fill = tagColour(name);
      x.textContent = `${name} ×`;
    }
    const priority = this.pickedPriority();
    if (priority !== 0) {
      const x = close(`Remove priority ${priority}`, () => this.unrank());
      x.className = 'fm-tag forma-capture-priority';
      x.dataset.priority = String(priority);
      x.textContent = `P${priority} ×`;
    }
    const time = this.time();
    if (time) {
      const label = timeLabel(time, this.today());
      const x = close(`Remove date ${label}`, () => {
        // Words typed go back to words first; the day filled in comes back under them, and a second press takes that off.
        if (this.editor && this.timed()) this.words?.dismiss(this.editor.view);
        else this.filled = undefined;
        this.drawChip();
        this.editor?.focus();
      });
      x.className = 'fm-tag forma-capture-when';
      x.textContent = `${label} ×`;
    }
  }

  /** Saves; [next] keeps the panel open (and the branch) for another one. */
  private async save(next: boolean): Promise<void> {
    this.editor?.settle();
    let text = this.editor?.text ?? '';
    let tags = this.picked(), priority = this.pickedPriority();
    // Read once more (a phone's keyboard may still have been building the last word): what is saved is what is read now.
    const now = this.time();
    const time = now ? { when: now.when, typed: text, ...(now.hour ? { hour: now.hour } : {}) } : undefined;
    if (now?.cut && this.editor) text = this.editor.textWithout(now.cut.from, now.cut.to);
    // Only tags or a priority and no words: they stay as the words, so nothing typed is lost (as in a note box).
    if ((tags.length > 0 || priority !== 0) && !captureTopic(text)) {
      text = [...(priority !== 0 ? [`!${priority}`] : []), ...tags.map((name) => `#${name}`)].join(' ');
      tags = [];
      priority = 0;
    }
    if (this.busy || text.trim() === '') return;
    this.busy = true;
    try {
      const ok = await this.onSave(text, this.branch, tags, priority, time);
      if (!ok) return;
      this.tags = [];
      this.priority = 0;
      if (next) {
        this.hideList();
        this.unmount();
        this.mount('');
        this.drawChip();
      } else {
        this.unmount();
        this.close();
      }
    } finally {
      this.busy = false;
    }
  }
}
