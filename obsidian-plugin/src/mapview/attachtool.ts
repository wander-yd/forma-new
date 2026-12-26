// Files added to the map: dropped on it, or a picture pasted (a screenshot). Each file is saved into the vault's
// attachment folder (src/attach/store.ts) and its line (![[pic.png|300x169]]) goes where [whereTo] says: into the
// note it was dropped on or that is selected (design 2026-12-11, attachments A1). Anywhere else a picture becomes a free
// picture, put straight on the space with no note box, from the spot (design 2026-12-15, free attachments F1); the
// other files still get a new note there (their cards come with F4).
// While a note is open for typing, a picture pasted or a file dropped on it goes in at the caret (linesFor); a file
// dropped anywhere else first saves what was typed.

import { isNoteAt, pasteIntoNote } from '../note';
import { pasteFloating, textToNoteClip } from '../paste';
import { placeClear } from '../placement';
import { pickFiles } from '../ui/pick-files';
import { incomingFiles, linesFor, pastedFiles } from '../attach/lines';
import { liftPictures } from '../note/pastedpictures';
import type { AttachServices, Incoming } from '../attach/lines';
import { addChildPictures, addPictures, pictureLine, splitFree, takesPictureChild } from '../attach/free';
import { extensionOfMime } from '../attach/imagesize';
import { pastedName } from '../attach/names';
import { boxAt, sheetPoint, whereTo } from '../attach/place';
import { docOf, wordsHere } from '../dockey';
import { parentOf } from '../edit';
import { fileWith } from '../store/fold';
import { type RawTopic, findTopic } from '../xmind';
import { type MapHost, type Point, pastePoint, viewBottom } from './host';

export type { Incoming, AttachServices };

const hasFiles = (e: DragEvent): boolean => Array.from(e.dataTransfer?.types ?? []).includes('Files');

export class AttachTool {
  constructor(private host: MapHost, private svc: AttachServices) {
    const el = host.contentEl;
    el.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // allow the drop
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    });
    // Ctrl+V (view key, screen/keys.ts) lets the browser paste when the map has the keyboard: only a paste event shows
    // the files on the clipboard (a video copied in Snipping Tool, a file copied in a file manager).
    el.addEventListener('paste', (e) => this.onPaste(e));
    el.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation(); // Obsidian would otherwise take a dropped file into the vault itself
      const files = Array.from(e.dataTransfer?.files ?? []);
      const r = host.svg.getBoundingClientRect();
      const p = { x: e.clientX - r.left, y: e.clientY - r.top };
      const hit = boxAt(host.boxes, { x: (p.x - host.tx) / host.scale, y: (p.y - host.ty) / host.scale });
      void this.add(files.map((f) => ({ name: f.name, size: f.size, bytes: async () => new Uint8Array(await f.arrayBuffer()) })),
        hit?.id ?? null, sheetPoint(host.boxes, host, p));
    });
  }

  /** Add files… (a phone's empty-space menu): what the system's picker gives goes on the space at the spot pressed. */
  pick(): void {
    const h = this.host, at = pastePoint(h);
    // (Asked at once, in the press: a browser opens a picker for nothing else.)
    void pickFiles(h.contentEl.ownerDocument, 'files').then((files) => this.add(incomingFiles(files, new Date()), null, at))
      .catch((e: unknown) => h.platform.notice(`Forma: could not add files: ${e instanceof Error ? e.message : String(e)}`));
  }

  /** A paste on the map: its files are added; anything else is pasted as ever (the clipboard read, clipboard.ts). */
  private onPaste(e: ClipboardEvent): void {
    const h = this.host;
    const t = e.target as Node | null; // instanceOf, not instanceof: a node of a pop-out window has that window's own classes
    if (e.defaultPrevented || !h.view.doc) return;
    if (t && (t.instanceOf(HTMLTextAreaElement) || t.instanceOf(HTMLInputElement) || (t.instanceOf(HTMLElement) && t.isContentEditable))) return; // a note or title being typed has its own paste
    e.preventDefault();
    const dt = e.clipboardData;
    // OneNote's pictures are inside its HTML; the file beside it is one bitmap of the whole selection. The paste reads the HTML.
    const html = dt?.getData('text/html') ?? '';
    if (liftPictures(html)) { h.view.send({ do: 'paste', copied: { text: dt!.getData('text/plain'), html } }); return; }
    const all = Array.from(dt?.files ?? []);
    if (all.length > 0 && all.every((f) => f.size === 0)) return; // only a folder (a file manager gives it as an empty file): nothing to add, and its name is no Node
    const files = dt ? pastedFiles(all, dt.getData('text/plain')) : [];
    if (files.length === 0) { h.view.send({ do: 'paste' }); return; }
    void this.addPasted(files);
  }

  /** Files of a paste: beside what is there, or the one selected Node's picture children. */
  async addPasted(files: File[]): Promise<void> {
    const h = this.host;
    await this.add(incomingFiles(files, new Date()), h.view.selectedIds.length === 1 ? h.view.selected : null, pastePoint(h), true);
  }

  /**
   * A picture on the system clipboard (a screenshot) is added like a dropped file. False when there is none, and
   * for a clipboard that also has text: words copied from Office or a web page carry a picture of themselves too.
   */
  async pasteFromClipboard(): Promise<boolean> {
    if (typeof navigator.clipboard?.read !== 'function') return false;
    let items: ClipboardItem[];
    try { items = await navigator.clipboard.read(); } catch { return false; }
    const files: Incoming[] = [];
    for (const item of items) {
      if (item.types.includes('text/plain')) return false;
      const type = item.types.find((t) => t.startsWith('image/'));
      if (!type) continue;
      const blob = await item.getType(type);
      files.push({ name: pastedName(new Date(), extensionOfMime(type)), size: blob.size, bytes: async () => new Uint8Array(await blob.arrayBuffer()) });
    }
    if (files.length === 0) return false;
    const h = this.host;
    await this.add(files, h.view.selectedIds.length === 1 ? h.view.selected : null, pastePoint(h), true);
    return true;
  }

  /**
   * Files pasted into the note being typed in (the note editor's paste): saved like dropped files; their lines, for
   * the editor to put at the caret. Empty when nothing could be added. A screenshot has no name of its own (Chromium
   * calls it image.png): it is named like Obsidian names one; a file from a file manager keeps its name.
   * [from]: the path of the file the text is in (the open one unless it is said).
   */
  async pastedLines(files: File[], from = this.host.view.ownPath): Promise<string[]> {
    return this.linesFor(incomingFiles(files, new Date()), from);
  }

  private linesFor(files: Incoming[], from = this.host.view.ownPath): Promise<string[]> {
    return linesFor(this.svc, files, from, (m) => this.host.platform.notice(m));
  }

  /**
   * Saves [files] and puts their lines where [id] (the note or node they belong to; null: empty space) and [point] say.
   * [asChild]: a paste with a Node selected puts its pictures under it, like a free picture dragged onto it (a drop on a Node still makes a free picture beside it).
   */
  private async add(files: Incoming[], id: string | null, point: Point, asChild = false): Promise<void> {
    const h = this.host;
    const doc = h.view.doc;
    if (files.length === 0 || !doc) return;
    // In a note box that shows an .md the lines are read as part of that file, and so is a Node's picture child in one
    // (null: the map's; [typing]: at the caret of the Node's title).
    const owner = (picture: boolean, typing = false): string | null => {
      const root = doc.sheets[0].rootTopic; // (an undo while the files are saved puts another in its place)
      const t = id === null ? null : findTopic(root, id);
      if (!t) return null;
      if (isNoteAt(root, t.id)) return wordsHere(t) ? docOf(t)?.file ?? null : null;
      if (typing) { const up = parentOf(root, t.id); return up && fileWith(root, up.parent.id); }
      return picture && asChild && takesPictureChild(root, t.id) ? fileWith(root, t.id) : null;
    };
    const own = owner(true);
    let lines = await this.linesFor(files, own ?? h.view.ownPath);
    if (lines.length === 0) return;
    // The map may have been closed or switched while files were read and saved: the lines belong to the old one.
    if (h.view.doc !== doc) { h.platform.notice('The map changed while adding files. The files are saved in the vault but not added to a note.'); return; }
    // (The box's file came, went or was moved meanwhile.)
    const written = (typing: boolean): string[] => lines.map((l) => { const to = owner(pictureLine(l) !== null, typing); return to === own ? l : h.view.movedText(l, own, to); });
    // Dropped on the note open for typing: at its caret, and it stays open.
    if (id !== null && h.view.insertInEditor(id, written(true).join('\n'))) return;
    lines = written(false);
    this.place(lines, id, point, asChild);
  }

  private place(lines: string[], id: string | null, point: Point, asChild: boolean): void {
    const h = this.host;
    // A note open for typing is saved first: closing it later would write its text over the new line.
    if (h.view.typing) h.view.send({ do: 'done-editing' });
    h.view.change(() => {
      const sheet = h.view.doc!.sheets[0];
      const where = whereTo(sheet.rootTopic as RawTopic, h.boxes, id, point);
      if (where.kind === 'into-note') return pasteIntoNote(sheet, where.id, lines.join('\n')) ? where.id : null;
      // Pasted with a Node selected: its pictures are its children; a video, PDF or other file is still a card beside it.
      let rest = lines;
      let kids: string[] = [];
      if (asChild && where.kind === 'beside' && takesPictureChild(sheet.rootTopic, where.id)) {
        const pics = lines.filter((l) => pictureLine(l));
        kids = addChildPictures(sheet, pics, where.id);
        rest = lines.filter((l) => !pictureLine(l));
      }
      // The pictures and files are one row of free pictures and file cards from the spot; anything else (a note), one new note there.
      const { free: pictures, other: others } = splitFree(rest);
      const groups: string[][] = [];
      if (pictures.length > 0) groups.push(addPictures(sheet, pictures, where.at));
      if (others.length > 0) groups.push(pasteFloating(sheet, textToNoteClip(others.join('\n')), where.at));
      // Clear of what is there, but never pushed out of view (on a busy page a pasted picture looked like it never came).
      if (groups.length > 0) placeClear(sheet, groups, () => h.layout(), undefined, { maxBottom: viewBottom(h, where.at) });
      return kids[0] ?? groups[0]?.[0] ?? null;
    });
  }
}
