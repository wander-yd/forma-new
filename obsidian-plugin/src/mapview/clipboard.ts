// Map paste destinations, floating positions and the paste options chip.
// The shared ViewClipboard handles copying, cutting and reading the clipboard.

import { PLACE_GAP, placeClear, putUnder } from '../placement';
import { centreFor } from '../layout';
import { isNoteAt } from '../note';
import { detachedOf, findTopic } from '../xmind';
import { isFreeFrame, savedArea } from '../frame';
import { docOf, wordsHere } from '../dockey';
import { fileWith } from '../store/fold';
import { childPicture, freeFile } from '../attach/free';
import { stripOwnFile } from '../note/wikilink';
import { announceAddress } from '../note/pasteaddress';
import { loneAddress } from '../linktitle';
import { onlyPictures, pictureFiles, placePictures } from '../note/pastedpictures';
import {
  Clip, PasteMode, TextPasteMode, clipSourceText, looseOf, paste, pasteFloating, pasteIntoNote, repasteClip, stackFloating,
  textToNoteClip,
} from '../paste';
import { CtrlTap, chipLeft, optionForKey, pasteOptionRows } from '../pasteoptions';
import { type MapHost, type Point, pastePoint, viewBottom } from './host';
import { pill } from './ui';
import { isPage } from '../page';
import { keepIn, sideFor } from '../ui/popup';

export class PasteTool {
  /** Set while this module's own paste runs, so that edit does not hide the chip it is about to show. */
  private pasting = false;
  private chip: {
    el: HTMLElement; id: string; mode: PasteMode; at: Point; panel: HTMLElement | null;
    /** What was pasted, to paste it another way: the text from another app, or a copy made in Forma (then [own]). */
    text: string; clip: Clip | null; own: boolean;
  } | null = null;
  /** Tells a lone Ctrl tap (which opens the options) from Ctrl+V and the like. */
  private ctrl = new CtrlTap();

  constructor(private host: MapHost) {
    const bus = host.view.bus;
    bus.on('command', (c) => {
      switch (c.do) {
        case 'paste':
          if (c.fromBlank) host.blankTapAt = null;
          void this.paste(false, undefined, c.copied);
          break;
        case 'paste-separate': void this.pasteSeparateNotes(); break;
        case 'paste-as': void this.repaste(c.mode); break;
        case 'paste-default':
          host.view.clipboard.setDefault(c.mode);
          this.closePanel();
          this.host.platform.notice('Default paste set');
          break;
      }
    });
    bus.on('press', () => this.hideChip());
    bus.on('change', () => { if (!this.pasting) this.hideChip(); });
    bus.on('moved', () => this.placeChip());
    // Keys reach the chip before the view's own key handling (capture), so Escape and the picking letters are ours
    // while the options are open.
    const el = host.contentEl;
    el.addEventListener('keydown', (e) => this.onKeyDown(e), true);
    el.addEventListener('keyup', (e) => { if (this.chip && this.ctrl.up(e.key)) this.togglePanel(); else if (!this.chip) this.ctrl.up(e.key); }, true);
    el.addEventListener('pointerdown', () => this.ctrl.cancel(), true);
    el.addEventListener('wheel', () => this.ctrl.cancel(), true); // Ctrl+wheel (and a trackpad pinch) zooms: Ctrl is used
    el.addEventListener('focusout', () => this.ctrl.cancel());
  }

  private onKeyDown(e: KeyboardEvent): void {
    const t = e.target as Node | null; // instanceOf, not instanceof: a node of a pop-out window has that window's own classes
    if (t && (t.instanceOf(HTMLTextAreaElement) || t.instanceOf(HTMLInputElement) || (t.instanceOf(HTMLElement) && t.isContentEditable))) return;
    this.ctrl.down(e.key, e.repeat);
    const c = this.chip;
    if (!c?.panel) return;
    let run: (() => void) | null = null;
    if (e.key === 'Escape') run = () => this.closePanel();
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const a = optionForKey(e.key, c.own);
      if (a && 'pick' in a) run = () => this.pickOption(a.pick);
      else if (a && c.mode !== 'copy') run = () => this.setDefault(); // a Forma copy kept as it was has no default to set
    }
    if (!run) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    run();
  }

  /** Paste on empty space as one note per block (gaps of 2+ blank lines). */
  async pasteSeparateNotes(): Promise<void> {
    this.host.view.selected = null;
    await this.paste(true);
  }

  private async paste(split = false, mode?: TextPasteMode, copied?: { text: string; html: string }): Promise<void> {
    const h = this.host;
    if (!h.view.doc) return;
    // A free picture or file card takes nothing into it (no child Nodes), nor does a free frame: with it selected, a paste goes where a paste on empty space does.
    const sel = h.view.selected;
    const top = h.view.doc.sheets[0].rootTopic;
    // A page's title takes nothing either (it is no Node, docs/design/page-space.md): the paste lands on the page.
    const id = sel && ((sel === top.id && isPage(top)) || freeFile(findTopic(top, sel), detachedOf(top).some((x) => x.id === sel)) || childPicture(findTopic(top, sel)) || isFreeFrame(findTopic(top, sel))) ? null : sel;
    // Text from other apps: a tree under the selected topic, or on empty
    // space one floating note (OneNote-style), to turn into a map later.
    let read = await h.view.clipboard.read(copied);
    if (read.pictures && h.pastePictures) {
      // Pictures alone paste as files do. Among words, they are saved and their lines go where they stood.
      if (onlyPictures(read.text ?? '')) { await h.addPastedFiles?.(pictureFiles(read.pictures)); return; }
      const before = h.view.doc;
      // (Into a note box, or under a Node: for the .md their words are in, which can come, go or move while they are saved.)
      const fileNow = (): string | null => (id === null ? null : fileWith(h.view.doc!.sheets[0].rootTopic, id));
      const from = fileNow();
      let lines = await h.pastePictures(pictureFiles(read.pictures), from ?? undefined);
      if (h.view.doc !== before) { h.platform.notice('The map changed while adding files. The files are saved in the vault but not added to a note.'); return; }
      const now = fileNow();
      if (now !== from) lines = lines.map((l) => h.view.movedText(l, from, now));
      const text = placePictures(read.text!, lines);
      // Nodes take the plain text, which has no pictures: their lines follow it (each a picture Node).
      const plain = [read.plain?.trimEnd() || placePictures(read.text!, []), ...lines].join('\n');
      read = { ...read, text, plain };
      // Typing that began while they saved: into that note at its caret, else what was typed is kept first (as for files).
      if (h.view.typing) {
        if (id !== null && h.view.insertInEditor(id, text)) return;
        h.view.send({ do: 'done-editing' });
      }
    }
    // No text: maybe a picture on the clipboard (a screenshot), which becomes an attachment.
    if ((!read.text || read.text.trim() === '') && await h.pasteFiles?.()) return;
    const doc = h.view.doc;
    if (!doc) return;
    // A note takes the formatted text (Markdown); Nodes under a selected Node take the plain text, a line each.
    const toNote = !id || (isNoteAt(doc.sheets[0].rootTopic, id) && h.view.selectedIds.length <= 1);
    const text = toNote ? read.text : read.plain;
    const { external, how, clip } = h.view.clipboard.decode(text, !id, split, mode, read.boxes);
    if (!clip || clip.topics.length === 0) return;
    // A web address alone: it is pasted as it is, and takes its page's title when that comes (linktitles.ts).
    const url = loneAddress(text ?? '');
    if (url) announceAddress(h.contentEl, url);
    // A free frame stands on the space: over the central Node (selected after a cut) it is pasted there with what is in it, and so is one with nothing in it.
    const onSpace = clip.topics.some(isFreeFrame) && (id === doc.sheets[0].rootTopic.id || clip.topics.every(isFreeFrame));
    if (id && !onSpace) {
      // A selected note takes the text into itself (OneNote), not as child topics.
      const isNote = isNoteAt(doc.sheets[0].rootTopic, id) && h.view.selectedIds.length <= 1;
      const own = h.view.ownPath;
      if (isNote && text && text.trim() !== '') {
        const box = findTopic(doc.sheets[0].rootTopic, id);
        if (!wordsHere(box)) { h.platform.notice('Forma: the file this note box shows is not here; nothing was pasted'); return; }
        const words = h.view.clipboard.forNote(text, box);
        h.view.change(() => (pasteIntoNote(doc.sheets[0], id, own && !docOf(box) ? stripOwnFile(words, own) : words) ? id : null));
        return;
      }
      h.view.change(() => paste(doc.sheets[0], [id], h.view.clipboard.forNodes(clip, id))[0] ?? null);
      return;
    }
    const at = pastePoint(h);
    const first = this.pasteFloating(clip, at);
    // Like OneNote's (Ctrl) chip: the paste can be redone another way until the next action. A copy made in
    // Forma starts as "Keep as copied".
    if (first && external) this.showChip(first, text!, how, at, null);
    else if (first) this.showChip(first, clipSourceText(h.view.clipboard.asWords(clip, null)), 'copy', at, clip);
  }

  /** Words dragged out of a book (quotedrop.ts): a note box of their own where they were let go. No paste options. */
  dropNote(words: string, at: Point): void {
    this.hideChip();
    this.host.view.selected = null;
    this.pasteFloating(textToNoteClip(words), at, true);
  }

  /** All of a book's highlights (books/marksout.ts): a note box where a paste would go, brought into view. */
  putNote(words: string): void {
    this.dropNote(words, pastePoint(this.host));
    this.host.showSelected?.();
  }

  /** Pastes [clip] as floating topics at [at], one undo step, several stacked; returns the first one's id. */
  private pasteFloating(clip: Clip, at: Point, corner = false): string {
    const h = this.host;
    let first = '', framed = false;
    this.pasting = true;
    try {
      h.view.change(() => {
        const sheet = h.view.doc!.sheets[0];
        const here = h.view.clipboard.forNodes(clip, null), made = pasteFloating(sheet, here, at);
        framed = here.topics.some(isFreeFrame);
        // A drop: the note's top-left corner is where it was let go, not its middle.
        const dropped = corner ? h.layout().find((b) => b.id === made[0]) : undefined;
        if (dropped) findTopic(sheet.rootTopic, dropped.id)!.position = centreFor(dropped, at);
        // Several notes (paste as separate notes): one under the other.
        // (With a free frame among them they keep their places in it; what was in a tree goes under the frame.)
        const loose = looseOf(here, made);
        if (loose.length > 0) {
          const areas = made.map((id) => findTopic(sheet.rootTopic, id)!).filter(isFreeFrame).map((t) => savedArea(t));
          putUnder(sheet, loose, h.layout(), { x: areas[0].x, y: Math.max(...areas.map((a) => a.y + a.h)) + PLACE_GAP });
        } else if (made.length > 1 && !framed) {
          const boxes = new Map(h.layout().map((b) => [b.id, b]));
          stackFloating(sheet, made, (id) => boxes.get(id) ?? { w: 0, h: 0 });
        }
        // Not on top of what is already there (the fallback spot, or a tap right beside a note). In a packed view
        // there may be no room: then it stays on the paste spot and overlaps, instead of drifting out of sight.
        // (Never with a free frame: what it overlaps would be in it. It goes below, and the view follows.)
        placeClear(sheet, [made], () => (framed ? h.wholeLayout?.() : null) ?? h.layout(), undefined, framed ? {} : { maxBottom: viewBottom(h, at) });
        first = made[0] ?? '';
        return made[0] ?? null;
      });
    } finally {
      this.pasting = false;
    }
    if (framed) h.showSelected?.();
    return first;
  }

  private showChip(id: string, text: string, mode: PasteMode, at: Point, own: Clip | null): void {
    this.hideChip();
    const el = pill(this.host.contentEl, { padding: '0', borderRadius: '6px', zIndex: '6' });
    const b = document.createElement('button');
    b.setAttribute('aria-label', 'Paste options');
    Object.assign(b.style, { height: '26px', padding: '0 6px', boxShadow: 'none', background: 'transparent',
      display: 'flex', alignItems: 'center', gap: '3px', fontSize: '12px' } as Partial<CSSStyleDeclaration>);
    const icon = document.createElement('span');
    this.host.platform.icon(icon, 'clipboard-paste');
    const label = document.createElement('span');
    label.textContent = '(Ctrl)';
    const arrow = document.createElement('span');
    this.host.platform.icon(arrow, 'chevron-down');
    for (const x of [icon, arrow]) Object.assign(x.style, { display: 'flex', width: '14px', height: '14px' } as Partial<CSSStyleDeclaration>);
    b.append(icon, label, arrow);
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // the map keeps the keyboard
    b.addEventListener('click', () => this.togglePanel());
    el.appendChild(b);
    this.chip = { el, id, text, mode, at, panel: null, clip: own, own: own !== null };
    // The keys (Ctrl, a letter) go to the map, wherever the paste was asked from.
    const active = activeDocument.activeElement;
    if (!(active?.instanceOf(HTMLTextAreaElement)) && !(active?.instanceOf(HTMLInputElement)) && !(active?.instanceOf(HTMLElement) && active.isContentEditable)) this.host.contentEl.focus({ preventScroll: true });
    this.placeChip();
  }

  private placeChip(): void {
    const c = this.chip;
    if (!c) return;
    const h = this.host;
    const b = h.boxes.find((x) => x.id === c.id);
    if (!b) { this.hideChip(); return; }
    c.el.style.left = `${chipLeft(h.tx + (b.x + b.w) * h.scale, h.svg.getBoundingClientRect().width)}px`;
    // Under the note's corner, but never off the bottom of the view.
    c.el.style.top = `${keepIn(h.ty + (b.y + b.h) * h.scale + 6, 0, h.svg.getBoundingClientRect().height, 8, 80)}px`;
    this.placePanel();
  }

  /** The options row sits under the chip, pulled back inside the view (above the chip when there is no room below). */
  private placePanel(): void {
    const c = this.chip;
    if (!c?.panel) return;
    const view = this.host.contentEl.getBoundingClientRect();
    const chip = c.el.getBoundingClientRect();
    const p = c.panel.getBoundingClientRect();
    const left = keepIn(chip.left - view.left, p.width, view.width, 8);
    const side = sideFor('below', p.height + 4 + 8, { above: chip.top - view.top, below: view.bottom - chip.bottom }, 'always');
    const top = side === 'below' ? chip.bottom - view.top + 4 : Math.max(8, chip.top - view.top - p.height - 4);
    c.panel.style.left = `${left}px`;
    c.panel.style.top = `${top}px`;
  }

  private hideChip(): void {
    this.closePanel();
    this.chip?.el.remove();
    this.chip = null;
  }

  private togglePanel(): void {
    if (this.chip?.panel) this.closePanel();
    else this.openPanel();
  }

  private closePanel(): void {
    const c = this.chip;
    c?.panel?.remove();
    if (c) c.panel = null;
  }

  /** OneNote's "Paste Options:": an icon for each way to paste (the current one pressed), then Set as Default Paste. */
  private openPanel(): void {
    const c = this.chip;
    if (!c) return;
    this.closePanel();
    const panel = pill(this.host.contentEl, {
      flexDirection: 'column', alignItems: 'stretch', gap: '4px', padding: '6px 8px', borderRadius: '8px', zIndex: '7',
    });
    panel.dataset.forma = 'paste-options';
    const label = document.createElement('span');
    label.dataset.role = 'label';
    label.textContent = 'Paste Options:';
    Object.assign(label.style, { fontSize: '12px', color: 'var(--forma-text-muted)', padding: '0 2px' } as Partial<CSSStyleDeclaration>);
    const icons = document.createElement('div');
    Object.assign(icons.style, { display: 'flex', gap: '2px' } as Partial<CSSStyleDeclaration>);
    for (const r of pasteOptionRows(c.mode, this.host.view.clipboard.defaultMode(), c.own)) {
      const b = document.createElement('button');
      this.host.platform.icon(b, r.icon);
      b.dataset.mode = r.mode;
      b.dataset.icon = r.icon;
      b.dataset.default = String(r.isDefault);
      b.setAttribute('aria-label', r.title); // Obsidian's own tooltip; a title attribute would show a second one
      b.setAttribute('aria-pressed', String(r.selected));
      Object.assign(b.style, {
        position: 'relative', width: '44px', height: '40px', padding: '0', display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: r.selected ? 'inset 0 0 0 2px var(--forma-interactive-accent)' : 'none',
        background: r.selected ? 'var(--forma-background-modifier-hover)' : 'transparent',
      } as Partial<CSSStyleDeclaration>);
      if (r.isDefault) {
        // A small dot in the corner: this is what a plain Paste does.
        const dot = document.createElement('span');
        Object.assign(dot.style, { position: 'absolute', top: '4px', right: '4px', width: '6px', height: '6px', borderRadius: '50%',
          background: 'var(--forma-interactive-accent)' } as Partial<CSSStyleDeclaration>);
        b.appendChild(dot);
      }
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => this.pickOption(r.mode));
      icons.appendChild(b);
    }
    panel.append(label, icons);
    c.panel = panel;
    // A copy kept as it was has no way of its own to make the default.
    if (c.mode !== 'copy') this.addDefaultButton(panel);
    this.placePanel();
  }

  private addDefaultButton(panel: HTMLElement): void {
    const dflt = document.createElement('button');
    dflt.dataset.action = 'default';
    this.host.platform.icon(dflt, 'check');
    dflt.append('Set as Default Paste');
    Object.assign(dflt.style, { height: '34px', padding: '0 8px', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-start',
      boxShadow: 'none', background: 'transparent', fontSize: '13px' } as Partial<CSSStyleDeclaration>);
    dflt.addEventListener('pointerdown', (e) => e.preventDefault());
    dflt.addEventListener('click', () => this.setDefault());
    panel.append(dflt);
  }

  /** A way picked in the options: paste again that way, or just close if it is already the one. */
  private pickOption(mode: PasteMode): void {
    this.closePanel();
    if (this.chip && mode !== this.chip.mode) this.host.view.send({ do: 'paste-as', mode });
  }

  /** "Set as Default Paste": a plain Paste on empty space now does it the way this paste was done. */
  private setDefault(): void {
    const mode = this.chip?.mode;
    if (mode && mode !== 'copy') this.host.view.send({ do: 'paste-default', mode });
  }

  /** Redo the paste the chip belongs to another way, in the same place and as one undo step. */
  private async repaste(mode: PasteMode): Promise<void> {
    const c = this.chip;
    const h = this.host;
    if (!c || !h.view.doc || mode === c.mode) return;
    const { text, at } = c;
    // Built before the paste is undone: if the new way gives nothing (an empty copy), the paste stays.
    const clip = repasteClip(mode, text, c.clip);
    if (!clip) { this.host.platform.notice('Nothing to paste that way'); return; }
    this.hideChip();
    h.view.undo(); // the paste's own step goes
    h.view.selected = null;
    h.floatingPoint = at;
    // Paste again from the same text (or the same Forma copy), whatever the clipboard holds now.
    const first = this.pasteFloating(clip, at);
    if (first) this.showChip(first, text, mode, at, c.clip);
  }
}
