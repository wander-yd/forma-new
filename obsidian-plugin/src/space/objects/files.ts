// The free picture and file card as a space object (docs/design/free-attachments.md, F1 and F4): a floating Node that
// is only a picture, or the card of a video, audio, PDF or other file, with no note box. The layout measures it (its size is in its embed line, attach/free.ts) and keeps its top-left
// corner where its position says; this draws it, its outline and its handles. A corner handle resizes it (the shared
// drag, ui/resize-drag.ts, one undo step at the drop); an edge bar crops it, like Canva (F5: the file is never changed,
// a double click on a bar shows the whole picture again); on a phone a round handle at the right edge resizes it, and
// Crop in the ⋮ menu (startCrop) shows the bars with a 44 px touch area and a Done button until it is pressed. Moving,
// selecting and deleting are the map's own, for a Node; a drag with other Nodes lets it land free (landsFree).
// A video is drawn like a picture: its first frame with a ▶ (attach/draw.ts). A press on the ▶, a double click (on a phone
// a tap on the one selected) plays it where it is, at its own size (mapview/playerlayer.ts).
// A card (F4) is the card of a note (attach/card.ts) in a foreignObject at the Node's size, for audio, PDF and other
// files; a double click (or that tap) opens a PDF or other file in Obsidian and plays an audio file over the card. A
// picture or video resizes; the cards have a fixed size. Only a picture is cropped.
// A PDF starts as its card; Show pages makes its line show the page (attach/pdfline.ts, docs/design/read-pdf.md R2),
// drawn and turned by pdfspots.ts: it then resizes like a picture, keeping the page's shape.
// An Excel or CSV file is a card too; Show sheet makes its line a frame that shows a sheet (attach/sheetline.ts,
// docs/design/tables-and-excel.md E2), drawn by sheetspots.ts: each side resizes on its own.

import type { Box, BranchPanels } from '../../layout';
import { type FrameReader, type MissingCard, SizeReader, putAt, svgCover, svgMissing, svgPicture, svgVideo } from '../../attach/draw';
import { BLUE, gripAt, gripsFor, handleGroup, moveTo, pickFrame, roundHandle } from '../../attach/handles';
import { cardBody } from '../../attach/markup';
import { type Grip, type Rect, around, resizeFrame, resizeRect, scaleGroup } from '../../attach/resize';
import { type Pictures, shownAs } from '../../attach/shown';
import { hasSize } from '../../attach/size';
import { el as hel, toDom } from '../../note/htree';
import { ensureNoteStyles } from '../../note/css';
import type { ViewHost } from '../../viewhost';
import { type RawTopic, attached, detachedOf, findTopic, summariesOf } from '../../xmind';
import { baseName, fileKind } from '../../attach/embed';
import { isCard, playKind } from '../../attach/card';
import {
  type Crop, type CropEdge, type Embed, CARD_SIZE, FILE_KEY, NO_CROP, canResize, childPicture, cropEdge, cropOf, defaultFileRect, defaultRect, fileBox, freeFile,
  hasResetSize, isCropped, isFreeVideo, leastWidth, restoreCrop, setPictureCrop, setPictureRect,
} from '../../attach/free';
import { recrop } from '../../attach/crop';
import { COVER_WIDTH, MIN_PAGE_WIDTH, PAGE_WIDTH, atPage, cardEmbed, fileOfTarget, isEpub, isPdf, pageBox, pageEmbed, showsCover, showsPage } from '../../attach/pdfline';
import type { BookShelf } from '../../books/shelf';
import { troubleText } from '../../attach/pdfpages';
import { writeEmbedLine } from '../../note/syntax/embed';
import { type PdfSurface, PdfSpots } from './pdfspots';
import { type SheetSurface, SheetSpots } from './sheetspots';
import { MIN_SHEET_HEIGHT, MIN_SHEET_WIDTH, isSheet, sheetRect, showsSheet } from '../../attach/sheetline';
import type { Reading } from '../../ui/pdfview';
import type { SheetReading } from '../../ui/sheetview';
import { dragResize } from '../../ui/resize-drag';
import type { SpaceObject } from './object';
import type { Command, MenuEntry } from '../../viewhost';
import { goesInNote } from '../../attach/intonote';
import { type FileOutItems, fileOutMenu } from '../../attach/fileout';
import type { FileOut } from '../../core/platform';
import { type PdfItems, pictureMenu, pictureMoreMenu } from './filemenu';

const SVG = 'http://www.w3.org/2000/svg';
/** The top-left corner is the position (like a Sprint box). */
const CORNER = { w: 0, h: 0 };
/** Two presses on a handle this close in time make the size the default again. */
const DOUBLE_MS = 400;
/** Screen px of a crop bar on an edge: its length and thickness, and the thickness of the area that takes the press. */
const BAR_LEN = 22, BAR_THICK = 6, BAR_HIT = 12;
/** The same for a finger (the phone's crop mode): the press area is 44 px thick, half of it outside the picture. */
const TOUCH_BAR_LEN = 44, TOUCH_BAR_THICK = 8, TOUCH_BAR_HIT = 44;
/** The phone's Done button of the crop mode (screen px): its size, and how far below the picture it sits. */
const DONE_W = 72, DONE_H = 36, DONE_GAP = 30;

/** A handle: a corner or the phone's round one (resize), an edge bar (crop), or the Done button of the phone's crop mode. */
type Handle = Grip | CropEdge | 'done';
const EDGES: CropEdge[] = ['left', 'right', 'top', 'bottom'];
const isEdge = (h: Handle): h is CropEdge => (EDGES as string[]).includes(h);

const CURSORS: Record<CropEdge | 'done', string> = { done: 'pointer', left: 'ew-resize', right: 'ew-resize', top: 'ns-resize', bottom: 'ns-resize' };

/** What the free pictures ask of the view. */
export interface FreeFileSurface {
  /** The open document and its undo steps. */
  readonly host: Pick<ViewHost, 'doc' | 'selectedIds' | 'selected' | 'finishEditing' | 'change' | 'viewOnly'>;
  /** Where a picture is loaded from, and the sizes learned. */
  readonly pictures: Pictures;
  /** The map's zoom. */
  scale(): number;
  /** A phone or tablet: one round handle at the right edge instead of four corners, and crop only from the ⋮ menu. */
  mobile(): boolean;
  /** Draws the map again now (the phone's crop mode started or ended). */
  redraw(): void;
  /** A picture with no stored size has loaded and its own size is known: draw again. */
  learned(target: string, size: { w: number; h: number }): void;
  /** The first frames of the videos (the view's, shared with notes and titles). */
  frames: Pick<FrameReader, 'get'>;
  /** Shows picture [src] full screen (ui/pictureview.ts). */
  show(src: string, alt: string, crop: Crop | undefined, id: string): void;
  /** Plays the video or audio file of [card] (an element with data-play) over it (mapview/playerlayer.ts). */
  play(card: HTMLElement): void;
  /** Reads a PDF's pages full screen (ui/pdfview.ts). */
  read(reading: Reading): void;
  /** Opens vault file [target] in Obsidian (a PDF or other file of a card). */
  openFile(target: string): void;
  /** The vault path of file [target] (a link text), null when the vault has no such file. */
  vaultPath(target: string): string | null;
  /** Opens the vault file at [path] in a new tab, as the app's own link to it does (a picture, a video the app cannot play). */
  openPath(path: string): void;
  /** Getting a file out to other apps (Copy file, Show in folder, Open in default app, Share); null where the app has none. */
  readonly out?: FileOut | null;
  /** Free picture [id] goes into a new note box that holds only it (F2, mapview/notepictures.ts). */
  putIntoNote(id: string): void;
  /** Note box [id], only one picture, gives the picture back as a free picture (F2). */
  takeOut(id: string): void;
  /** Says something to the person (a notice). */
  notice(message: string): void;
  /** The time now, for the double press on a handle. */
  now(): number;
  /** What the pages of PDFs need (pdfspots.ts). */
  readonly pdf: PdfSurface;
  /** What the sheets of Excel files need (sheetspots.ts). */
  readonly sheet: SheetSurface;
  /** A sheet shown full screen (ui/sheetview.ts). */
  readSheet(reading: SheetReading): void;
  /** How far books are read, and their covers (books/shelf.ts); null where books are not opened: a book is then its card. */
  readonly books: Pick<BookShelf, 'look' | 'cover' | 'noCover'> | null;
}

/** What one drawn picture keeps, so that a resize drag can move it without drawing the map again. */
interface Drawn { frame: SVGRectElement; base: SVGRectElement; face: SVGElement; /** The window onto the picture: its viewBox is the part that is shown. */ view?: SVGSVGElement; /** A sheet's frame is drawn again for another size. */ fit?: (size: { w: number; h: number }) => void; /** The grey card of a file the vault does not have. */ missing?: MissingCard; /** The card of an audio, PDF or other file, or a video's frame (what a player goes over). */ card?: HTMLElement; handles: { at: Handle; el: SVGGElement }[] }

/** Where handle [at] sits on rectangle [r]: a corner, or the middle of an edge (the phone's round one is at the right). */
function handleAt(at: Handle, r: Rect): [number, number] {
  switch (at) {
    case 'right': return gripAt('e', r);
    case 'left': return [r.x, r.y + r.h / 2];
    case 'top': return [r.x + r.w / 2, r.y];
    case 'bottom': case 'done': return [r.x + r.w / 2, r.y + r.h];
    default: return gripAt(at, r);
  }
}

export class FreeFiles implements SpaceObject {
  readonly kind = 'file';
  readonly field = FILE_KEY;
  readonly placement = 'floating';

  /** The pictures the last layout measured, by their Node's id. */
  private readonly items = new Map<string, Embed>();
  /** Which of them float (a free picture or card); the others are picture children of a Node (F3). */
  private readonly floating = new Set<string>();
  /** What each is cropped to (the last layout's). */
  private readonly crops = new Map<string, Crop>();
  /** The box each was drawn at last (a resize starts from it). */
  private readonly rects = new Map<string, Rect>();
  private readonly drawn = new Map<string, Drawn>();
  /** Reads the own size of pictures whose line does not say it. */
  private readonly sizes: SizeReader;
  /** The pages of the PDFs that show one. */
  readonly pdfs: PdfSpots;
  /** The sheets of the Excel files that show one. */
  private readonly sheets: SheetSpots;
  /** Show pages or Show sheet is opening these Nodes' files. */
  private readonly opening = new Set<string>();
  /** The resize that is running: the rectangle it shows now, so a draw in the middle of it shows the same. */
  private live: { id: string; rect: Rect; crop: Crop } | null = null;
  private stop: (() => void) | null = null;
  /** Copy file is running (one at a time). */
  private copying = false;
  private lastPress: { id: string; at: Handle; t: number } | null = null;
  /** The picture whose crop mode is on (a phone: Crop in the ⋮ menu); the bars and Done show on it until Done. */
  private cropping: string | null = null;
  /** Several pictures selected: the pictures drawn so far this draw (the last one adds the handles of the group), and the box and handles drawn. */
  private readonly groupSeen = new Set<string>();
  private group: { frame: SVGRectElement; handles: { at: Grip; el: SVGGElement }[] } | null = null;
  /** The group resize that is running: the rectangle each picture shows now, so that a draw in the middle of it shows the same. */
  private groupLive: Map<string, Rect> | null = null;

  constructor(private readonly s: FreeFileSurface) {
    this.sizes = new SizeReader(s.pictures, (target, size) => s.learned(target, size));
    this.pdfs = new PdfSpots(s.pdf);
    this.sheets = new SheetSpots(s.sheet);
  }

  /** Is Node [id], whose line is [e], drawn as its file's sheet? Not where sheets are not shown, nor when the file cannot be. */
  private sheetMode(e: Embed): boolean {
    return this.sheets.supported && showsSheet(e) && !this.sheets.trouble(e.target);
  }

  /** Is Node [id], whose line is [e], drawn as a page of its PDF? Not where there is no PDF.js, nor when it cannot be shown. */
  private pageMode(id: string, e: Embed): boolean {
    return this.pdfs.supported && showsPage(e) && !this.pdfs.troubleOf(id);
  }

  /** Is Node [id], whose line is [e], drawn as its book's cover? Not where there is no book to read, nor without a cover. */
  private coverMode(e: Embed): boolean {
    const path = showsCover(e) && this.s.books ? this.s.vaultPath(e.target) : null;
    return path !== null && this.s.books!.noCover(path) === null;
  }

  /** Can Node [id] be resized: a picture, a video, a PDF's page, a sheet or a book's cover. */
  private resizes(id: string, e: Embed): boolean {
    return canResize(e.target) || this.pageMode(id, e) || this.sheetMode(e) || this.coverMode(e);
  }

  /** The least width a resize may give line [e]. */
  private least(e: Embed): number | undefined {
    if (showsSheet(e)) return MIN_SHEET_WIDTH;
    return showsPage(e) || showsCover(e) ? MIN_PAGE_WIDTH : leastWidth(e.target);
  }

  /** What the card or cover of the book of line [e] says and shows. */
  private bookLook(e: Embed): ReturnType<BookShelf['look']> {
    const path = this.s.books ? this.s.vaultPath(e.target) : null;
    return path === null ? null : this.s.books!.look(path);
  }

  /** Does a card on this map show the book at [path]? */
  showsBook(path: string): boolean {
    return [...this.items.values()].some((e) => isEpub(e.target) && this.s.vaultPath(e.target) === path);
  }

  /** Is Node [id] drawn as a free picture now? */
  has(id: string | null | undefined): boolean {
    return !!id && this.items.has(id);
  }

  /**
   * A draw begins (I4: laid out or not): what the last draw drew goes, and the crop mode ends when something else is
   * selected (or the picture is gone: checked with the pictures, in panels).
   */
  drawing(selected: readonly string[]): void {
    this.drawn.clear();
    this.groupSeen.clear();
    this.group = null;
    if (this.cropping && !(selected.length === 1 && selected[0] === this.cropping)) this.cropping = null;
  }

  /** The pictures to draw, measured, for layoutTree. Undefined when none. */
  panels(): BranchPanels | undefined {
    this.items.clear();
    this.floating.clear();
    this.crops.clear();
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!root) return;
    const add = (t: RawTopic, e: Embed, floating: boolean): void => {
      this.items.set(t.id, e);
      this.crops.set(t.id, cropOf(t));
      if (floating) this.floating.add(t.id);
    };
    // A picture child: a Node under a Node that is only a picture (F3). Looked for in every branch, floating ones too.
    const below = (t: RawTopic): void => {
      for (const c of attached(t)) {
        const e = childPicture(c);
        if (e) add(c, e, false);
        else below(c);
      }
      summariesOf(t).forEach(below);
    };
    below(root);
    for (const t of detachedOf(root)) {
      const e = freeFile(t, true);
      if (e) add(t, e, true);
      else below(t);
    }
    if (this.cropping && !this.items.has(this.cropping)) this.cropping = null;
    this.pdfs.keep(new Set([...this.items].filter(([, e]) => showsPage(e)).map(([id]) => id)));
    this.sheets.keep(new Map([...this.items].filter(([, e]) => showsSheet(e)).map(([id, e]) => [id, e.target])));
    if (this.items.size === 0) return;
    return {
      right: null,
      measure: (t) => {
        const e = this.items.get(t.id);
        // A picture child takes no children: nothing is let go into it.
        // (A page that cannot be shown here is its card, at a card's size.)
        const size = e && ((showsPage(e) && !this.pageMode(t.id, e)) || (showsSheet(e) && !this.sheetMode(e)) || (showsCover(e) && !this.coverMode(e)) ? CARD_SIZE : fileBox(e, this.s.pictures.natural(e.target), this.crops.get(t.id)));
        return e ? { ...size!, anchor: CORNER, ...(this.floating.has(t.id) ? {} : { leaf: true }) } : undefined;
      },
    };
  }

  draws(b: Box): boolean {
    return !!b.panel && this.items.has(b.id);
  }

  draw(g: SVGGElement, rect: SVGRectElement, b: Box, selected: boolean): void {
    const e = this.items.get(b.id);
    if (!e) return;
    const doc = g.ownerDocument, s = this.s, scale = s.scale();
    const el = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => doc.createElementNS(SVG, name);
    this.rects.set(b.id, { x: b.x, y: b.y, w: b.w, h: b.h });
    // The outline the map drew is the hit area only: a picture has no frame of its own but the selected one's.
    rect.setAttribute('rx', '0');
    rect.setAttribute('fill', 'transparent');
    rect.setAttribute('stroke', 'none');
    rect.removeAttribute('stroke-width');
    const shown = shownAs(e, s.pictures);
    let face: SVGElement, view: SVGSVGElement | undefined, missing: MissingCard | undefined, card: HTMLElement | undefined, fit: Drawn['fit'];
    if (shown.kind === 'card' && isFreeVideo(e.target)) {
      const video = svgVideo(doc, this.s.frames.get(e.target), shown.file, b);
      // The player (PlayerLayer) finds the file by data-play and goes over this, at its size.
      video.dataset.play = e.target;
      video.dataset.fid = b.id;
      video.dataset.video = '';
      face = video;
      card = video as unknown as HTMLElement;
    } else if (shown.kind === 'card' && this.pageMode(b.id, e)) {
      face = this.pdfs.draw(doc, b.id, e.target, shown.name, { x: b.x, y: b.y, w: b.w, h: b.h }, selected && s.host.selectedIds.length === 1);
    } else if (shown.kind === 'card' && this.sheetMode(e)) {
      ({ face, fit } = this.sheets.draw(doc, b.id, e.target, shown.name, { w: b.w, h: b.h }));
    } else if (shown.kind === 'card' && this.coverMode(e)) {
      const look = this.bookLook(e);
      face = svgCover(doc, look?.cover?.url ?? null, look?.badge ?? '', shown.name);
    } else if (shown.kind === 'card') {
      const trouble = showsPage(e) ? this.pdfs.troubleOf(b.id) : null;
      const words = isEpub(e.target) ? this.bookLook(e)?.words : undefined;
      const path = showsCover(e) && this.s.books ? this.s.vaultPath(e.target) : null;
      const why = path === null ? (showsSheet(e) ? this.sheets.trouble(e.target) : null) : this.s.books!.noCover(path);
      if (trouble) this.pdfs.retry(b.id, e.target, { x: b.x, y: b.y, w: b.w, h: b.h });
      // The card of a note, without a link: its presses are the map's (this is the hit area's job), so it takes none.
      ensureNoteStyles(doc);
      const fo = el('foreignObject');
      fo.setAttribute('class', 'fn-fo');
      // The player (PlayerLayer) finds the file by data-play; only an audio file has one here.
      card = toDom(hel('div', cardBody(trouble ? { ...shown, detail: troubleText(trouble) } : why ? { ...shown, detail: why } : words ? { ...shown, detail: words } : shown), { class: 'fn-card', 'data-fid': b.id, ...(shown.play ? { 'data-play': e.target } : {}) }), doc) as HTMLElement;
      const wrap = doc.createElement('div');
      wrap.className = 'fn-note fn-free';
      wrap.appendChild(card);
      fo.appendChild(wrap);
      face = fo;
    } else if (shown.kind === 'picture') {
      // The picture is one unit square in a window whose viewBox is the part shown: a crop only moves the viewBox.
      view = el('svg');
      view.setAttribute('preserveAspectRatio', 'none');
      view.setAttribute('overflow', 'hidden');
      const img = svgPicture(doc, shown.url);
      img.setAttribute('width', '1');
      img.setAttribute('height', '1');
      view.appendChild(img);
      face = view;
      // A line with no stored size takes the file's own shape once it has loaded (kept for this session, not written to the file).
      if (!hasSize(e)) this.sizes.read(e.target);
    } else {
      missing = svgMissing(doc, shown.file);
      face = missing.card;
    }
    face.dataset.forma = 'file-face';
    g.appendChild(face);
    if (missing) g.appendChild(missing.label);
    const frame = el('rect');
    frame.setAttribute('fill', 'none');
    frame.setAttribute('pointer-events', 'none');
    frame.setAttribute('stroke', selected ? BLUE : 'none');
    frame.setAttribute('stroke-width', `${2 / scale}`);
    g.appendChild(frame);
    const handles: Drawn['handles'] = [];
    // The handles show on a picture or video that is the only thing selected (the cards have a fixed size): edge bars
    // first (a corner wins where they meet). A phone's crop mode (startCrop) shows the bars, big enough for a finger, and Done.
    const lone = selected && s.host.selectedIds.length === 1 && this.resizes(b.id, e);
    const phone = s.mobile();
    const cropMode = phone && lone && this.cropping === b.id && !!view;
    if (lone) {
      const put = (at: Handle, h: SVGGElement, onPress: (ev: PointerEvent) => void = (ev) => this.press(ev, b.id, at)): void => {
        h.addEventListener('pointerdown', onPress);
        g.appendChild(h);
        handles.push({ at, el: h });
      };
      if ((!phone && view) || cropMode) {
        const len0 = cropMode ? TOUCH_BAR_LEN : BAR_LEN, thick0 = cropMode ? TOUCH_BAR_THICK : BAR_THICK, hit0 = cropMode ? TOUCH_BAR_HIT : BAR_HIT;
        for (const edge of EDGES) {
          const across = edge === 'left' || edge === 'right';
          // Short on a small picture, so that the bars do not run into the corners (a finger's still 20 px at least along the edge).
          const len = Math.max(cropMode ? 20 : 8, Math.min(len0, ((across ? b.h : b.w) * scale) / (cropMode ? 2 : 3))) / scale;
          const thick = thick0 / scale, hit = el('rect'), bar = el('rect');
          const w = across ? thick : len, h = across ? len : thick, hw = across ? hit0 / scale : len, hh = across ? len : hit0 / scale;
          // The press area is mostly outside the picture (as thick as the bar inside it): a press on the picture itself moves it.
          // A finger's is centred on the edge: half of its 44 px is inside.
          const out = cropMode ? 0 : (hit0 - thick0) / 2 / scale, sx = edge === 'left' ? -out : edge === 'right' ? out : 0, sy = edge === 'top' ? -out : edge === 'bottom' ? out : 0;
          for (const [r, rw, rh, ox, oy] of [[bar, w, h, 0, 0], [hit, hw, hh, sx, sy]] as const) {
            r.setAttribute('x', `${ox - rw / 2}`); r.setAttribute('y', `${oy - rh / 2}`);
            r.setAttribute('width', `${rw}`); r.setAttribute('height', `${rh}`);
          }
          bar.setAttribute('rx', `${thick / 2}`);
          bar.setAttribute('fill', '#fff');
          bar.setAttribute('stroke', BLUE);
          bar.setAttribute('stroke-width', `${1.5 / scale}`);
          put(edge, handleGroup('file-handle', edge, CURSORS[edge], hit, bar));
        }
      }
      if (cropMode) {
        // Done: a pill under the picture's middle, 44 px to touch (the pill itself is a little smaller). It acts when the finger lifts.
        const hit = el('rect'), pill = el('g'), back = el('rect'), text = el('text');
        const dx = DONE_W / scale, dy = DONE_H / scale, ty = (DONE_GAP + DONE_H / 2) / scale, hh = 44 / scale;
        hit.setAttribute('x', `${-Math.max(DONE_W, 44) / 2 / scale}`); hit.setAttribute('y', `${ty - hh / 2}`);
        hit.setAttribute('width', `${Math.max(DONE_W, 44) / scale}`); hit.setAttribute('height', `${hh}`);
        back.setAttribute('x', `${-dx / 2}`); back.setAttribute('y', `${ty - dy / 2}`);
        back.setAttribute('width', `${dx}`); back.setAttribute('height', `${dy}`); back.setAttribute('rx', `${dy / 2}`);
        back.setAttribute('fill', BLUE);
        text.setAttribute('x', '0'); text.setAttribute('y', `${ty}`);
        text.setAttribute('text-anchor', 'middle'); text.setAttribute('dominant-baseline', 'central');
        text.setAttribute('font-size', `${15 / scale}`); text.setAttribute('font-family', 'sans-serif'); text.setAttribute('fill', '#fff');
        text.textContent = 'Done';
        pill.append(back, text);
        put('done', handleGroup('file-handle', 'done', CURSORS.done, hit, pill), (ev) => this.pressDone(ev, b.id));
      } else {
        // (A phone's one handle of a sheet is at a corner: a frame changes both ways.)
        for (const grip of phone && this.sheetMode(e) ? ['se' as const] : gripsFor(phone)) put(grip, roundHandle(doc, 'file-handle', grip, scale, phone));
      }
    }
    const parts: Drawn = { frame, base: rect, face, view, missing, card, fit, handles };
    this.drawn.set(b.id, parts);
    this.place(parts, this.live?.id === b.id ? this.live.rect : this.groupLive?.get(b.id) ?? b, this.live?.id === b.id ? this.live.crop : (this.crops.get(b.id) ?? NO_CROP));
    // Several pictures selected: one box around them with its own handles, drawn once, with the last of them.
    const members = selected ? this.groupIds() : [];
    if (members.includes(b.id)) {
      this.groupSeen.add(b.id);
      if (members.every((id) => this.groupSeen.has(id))) this.drawGroup(g, members);
    }
  }

  /**
   * The ids of the pictures that are resized together: two or more are selected and every one of them is a free picture
   * or video that can be resized (a card of a PDF has a fixed size, a picture child of a Node is placed by the tree).
   * Empty otherwise: with anything else in the selection, the group has no handles.
   */
  private groupIds(): string[] {
    const ids = this.s.host.selectedIds;
    if (ids.length < 2) return [];
    const ok = ids.every((id) => this.floating.has(id) && this.resizes(id, this.items.get(id)!));
    return ok ? [...ids] : [];
  }

  /** The rectangles [ids] show now (a running group resize's, else where they were drawn), for the box around them. */
  private groupRects(ids: string[]): { id: string; rect: Rect }[] {
    return ids.flatMap((id) => { const rect = this.groupLive?.get(id) ?? this.rects.get(id); return rect ? [{ id, rect }] : []; });
  }

  /** The box around the group and its handles: the four corners with a mouse, the round one at the right edge on a phone. */
  private drawGroup(g: SVGGElement, ids: string[]): void {
    const doc = g.ownerDocument, scale = this.s.scale(), phone = this.s.mobile();
    const frame = pickFrame(doc, 'file-group-frame', scale, true);
    g.appendChild(frame);
    const handles = gripsFor(phone).map((at) => {
      const h = roundHandle(doc, 'file-group-handle', at, scale, phone);
      h.addEventListener('pointerdown', (ev) => this.pressGroup(ev, ids, at));
      g.appendChild(h);
      return { at, el: h };
    });
    this.group = { frame, handles };
    this.placeGroup(this.groupRects(ids).map((x) => x.rect));
  }

  /** Puts the group's box and handles around rectangles [rects]. */
  private placeGroup(rects: Rect[]): void {
    if (!this.group || rects.length === 0) return;
    const box = around(rects);
    putAt(this.group.frame, box);
    for (const h of this.group.handles) moveTo(h.el, gripAt(h.at, box));
  }

  /** Puts everything of one picture at rectangle [r], showing the part of the picture that [crop] leaves. */
  private place(d: Drawn, r: Rect, crop: Crop): void {
    for (const el of [d.base, d.face, d.frame]) putAt(el, r);
    d.missing?.place(r);
    d.fit?.(r);
    d.view?.setAttribute('viewBox', `${crop.l} ${crop.t} ${1 - crop.l - crop.r} ${1 - crop.t - crop.b}`);
    for (const h of d.handles) moveTo(h.el, handleAt(h.at, r));
  }

  // ------------------------------------------------------------- the map's questions

  /** A press on a handle is the picture's own: the map leaves it alone. */
  ownsPress(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest('[data-forma="file-handle"], [data-forma="file-group-handle"]');
  }

  /** In a drag with other Nodes, a free picture or card travels along but lands free (a picture child moves like any Node). */
  landsFree(id: string): boolean {
    return this.floating.has(id);
  }

  /** Is Node [id] a free picture or card (floating), not a picture child of a Node? */
  floats(id: string): boolean {
    return this.floating.has(id);
  }

  /** Lifted alone (or with other pictures) and let go on a Node, a free picture becomes its child (F3); a card does not. */
  canBeChild(id: string): boolean {
    const e = this.items.get(id);
    return this.floating.has(id) && !!e && !isCard(e.target);
  }

  /** Escape during a resize puts the picture back (the drag itself listens for the key; this covers the map's own Escape). */
  cancelDrag(): boolean {
    const was = this.stop !== null;
    this.stop?.();
    return was;
  }

  /** Enter, F2 or the phone's Edit on a picture: it opens full screen. */
  edit(id: string): boolean {
    if (!this.items.has(id)) return false;
    this.open(id);
    return true;
  }

  /** A tap on a sheet's name under its frame. */
  tapAt(target: EventTarget | null): (() => void) | null {
    return this.sheets.tapAt(target);
  }

  /** A new file, or none. */
  reset(): void {
    this.stop?.();
    this.pdfs.reset();
    this.sheets.reset();
    this.opening.clear();
    this.items.clear();
    this.floating.clear();
    this.crops.clear();
    this.rects.clear();
    this.drawn.clear();
    this.lastPress = null;
    this.cropping = null;
    this.groupSeen.clear();
    this.group = null;
    this.groupLive = null;
  }

  // ------------------------------------------------------------- what a person does with it

  /** Opens Node [id]: a picture, a PDF's page or a sheet full screen, a video played where it is (audio over its card), a PDF's card or other file in Obsidian. */
  open(id: string): void {
    const e = this.items.get(id);
    const url = e ? this.s.pictures.url(e.target) : null;
    if (!e) return;
    // (A friend's page has a file's bytes only once it was asked for: opening its card is how it asks.)
    const unfetched = this.s.host.viewOnly && isCard(e.target) && this.s.vaultPath(e.target) !== null;
    if (!url && !unfetched) { this.s.notice(`Forma: ${baseName(e.target)} is not in the vault.`); return; }
    if (!isCard(e.target)) { const crop = this.crops.get(id); this.s.show(url!, baseName(e.target), crop && isCropped(crop) ? crop : undefined, id); return; }
    const card = this.drawn.get(id)?.card;
    if (this.pageMode(id, e)) this.s.read({ name: baseName(e.target), book: (told, gone) => this.pdfs.book(id, e.target, told, gone), elsewhere: (page) => this.s.openFile(atPage(e.target, page)) });
    else if (this.sheetMode(e) && this.s.vaultPath(e.target) !== null) this.readSheet(id, e);
    else if (playKind(e.target) && card) this.s.play(card);
    else this.s.openFile(this.linkOf(id, e));
  }

  /** The sheet of Node [id], full screen. */
  private readSheet(id: string, e: Embed): void {
    const name = baseName(e.target);
    this.s.readSheet({ name, book: (told, gone) => this.sheets.book(id, e.target, name, told, gone), elsewhere: () => this.s.openFile(fileOfTarget(e.target)) });
  }

  /** Is a sheet open full screen? */
  get readingSheet(): boolean { return this.sheets.reading; }

  /** Where the sheet of Node [id] is on the map (for the button under it), null when it shows none. */
  sheetBar(id: string): Rect | null {
    const e = this.items.get(id), box = this.rects.get(id);
    return e && box && this.sheetMode(e) && this.s.vaultPath(e.target) !== null ? box : null;
  }

  /** The link Open in Obsidian follows for line [e] of Node [id]: a page shown opens at that page. */
  private linkOf(id: string, e: Embed): string {
    if (showsSheet(e)) return fileOfTarget(e.target);
    return this.pageMode(id, e) ? atPage(e.target, this.pdfs.pageOf(id, e.target)) : e.target;
  }

  // ------------------------------------------------------------- the pages of a PDF

  /** The PDF items of Node [id]'s menus: 'card' offers Show pages, 'page' Start at this page and Show as card; else none. A sheet's and a book's likewise. */
  private pdfKind(id: string): PdfItems | undefined {
    const e = this.items.get(id);
    if (e && this.s.books && isEpub(e.target) && this.s.vaultPath(e.target) !== null) return showsCover(e) ? 'cover' : 'book';
    if (e && this.sheets.supported && isSheet(e.target) && this.s.vaultPath(e.target) !== null) return showsSheet(e) ? 'sheet' : 'sheet-card';
    if (!e || !this.pdfs.supported || !isPdf(e.target) || this.s.vaultPath(e.target) === null) return;
    return showsPage(e) ? 'page' : 'card';
  }

  /** What the bar under Node [id]'s page shows, null when [id] is no page that was opened. */
  pageBar(id: string): { box: Rect; page: number; pages: number } | null {
    const e = this.items.get(id), box = this.rects.get(id), pages = this.pdfs.pagesOf(id);
    if (!e || !box || !pages || !this.pageMode(id, e) || this.s.vaultPath(e.target) === null) return null;
    this.pdfs.catchUp(id);
    return { box, page: this.pdfs.pageOf(id, e.target), pages };
  }

  /** Turns Node [id] to page [n] (not a change to the file). */
  turnTo(id: string, n: number): void {
    this.pdfs.turn(id, n);
  }

  /** Page Up or Page Down with Node [id] selected: one page on or back. False when it shows no page. */
  turnBy(id: string, by: 1 | -1): boolean {
    const bar = this.pageBar(id);
    if (bar) this.turnTo(id, bar.page + by);
    return !!bar;
  }

  /** Writes what [make] says of Node [id]'s line, as one undo step. */
  private setLine(id: string, make: (e: Embed) => Embed): void {
    this.s.host.change(() => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, id) : null;
      const e = freeFile(t, true);
      if (!t || !e) return null;
      const before = t.title;
      t.title = writeEmbedLine(make(e));
      return t.title === before ? null : id;
    }, false, true);
  }

  /** Show pages: the PDF is opened for its page's shape first, and only then is the line written. */
  private async showPages(id: string): Promise<void> {
    const e = this.items.get(id);
    if (!e || this.opening.has(id)) return;
    this.opening.add(id);
    const slow = this.s.pdf.later(800, () => this.s.notice('Forma: opening the PDF…'));
    const got = await this.pdfs.shape(e.target, this.pdfs.pageOf(id, e.target));
    slow();
    this.opening.delete(id);
    if (!got) return; // (another file is shown by now)
    if ('trouble' in got) { this.s.notice(`Forma: ${troubleText(got.trouble)}`); return; }
    this.setLine(id, (now) => (now.target === e.target && !showsPage(now) ? pageEmbed(now, got.size) : now));
  }

  /** Show sheet: the file is read for its sheet's shape first, and only then is the line written. */
  private async showSheet(id: string): Promise<void> {
    const e = this.items.get(id);
    if (!e || this.opening.has(id)) return;
    this.opening.add(id);
    const slow = this.s.pdf.later(800, () => this.s.notice('Forma: opening the file…'));
    const got = await this.sheets.shape(id, e.target);
    slow();
    this.opening.delete(id);
    if (!got) return; // (another file is shown by now)
    if ('why' in got) { this.s.notice(`Forma: ${got.why}`); return; }
    this.setLine(id, (now) => (now.target === e.target && !showsSheet(now) ? { ...now, width: got.size.w, height: got.size.h } : now));
  }

  /** Show cover: the book is read for its cover's shape first, and only then is the line written. */
  private async showCover(id: string): Promise<void> {
    const e = this.items.get(id), path = e && this.s.vaultPath(e.target);
    if (!e || !path || !this.s.books) return;
    const got = await this.s.books.cover(path);
    if ('trouble' in got) { this.s.notice(`Forma: ${got.trouble}`); return; }
    // (Another file may be shown by now: setLine finds nothing then.)
    this.setLine(id, (now) => {
      if (now.target !== e.target) return now;
      const { w, h } = pageBox(got.size, COVER_WIDTH);
      return { ...now, width: w, height: h };
    });
  }

  /** Can picture [id] be cropped (the ⋮ menu's Crop on a phone)? A picture only: not a video or another card, nor a missing file. */
  canCrop(id: string): boolean {
    const e = this.items.get(id);
    return !!e && fileKind(e.target) === 'image' && !!this.s.pictures.url(e.target);
  }

  /** Is the phone's crop mode on for picture [id]? */
  isCropping(id: string): boolean {
    // Only while it is the one thing selected (the mode ends at the next layout, but nothing may show it until then).
    return this.cropping === id && this.s.host.selectedIds.length === 1 && this.s.host.selectedIds[0] === id;
  }

  /** The phone's crop mode: [id] shows its edge bars and Done (a finger drags a bar, Done ends it). Whether it started. */
  startCrop(id: string): boolean {
    if (!this.canCrop(id)) return false;
    this.cropping = id;
    this.s.redraw();
    return true;
  }

  /** The phone's Done: the finger lifting on it ends the crop mode (the picture stays selected). */
  private pressDone(ev: PointerEvent, id: string): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    const button = ev.currentTarget as Element;
    const doc = button.ownerDocument;
    const end = (up: PointerEvent): void => {
      doc.removeEventListener('pointerup', end, true);
      doc.removeEventListener('pointercancel', end, true);
      if (up.type !== 'pointerup' || this.cropping !== id) return;
      // A finger that slid off the button is not a tap on it (a touch pointer's target is always where it began: look at the point).
      const r = button.getBoundingClientRect();
      if (up.clientX < r.left - 8 || up.clientX > r.right + 8 || up.clientY < r.top - 8 || up.clientY > r.bottom + 8) return;
      this.cropping = null;
      // After the mouse events a phone sends for the tap: they must land on Done, not on what is under it once it is gone.
      window.setTimeout(() => this.s.redraw(), 0);
    };
    doc.addEventListener('pointerup', end, true);
    doc.addEventListener('pointercancel', end, true);
  }

  /**
   * A desktop right-click on a free picture (N7): it becomes the selection unless it is in it already, and its own menu
   * shows (no status, priority, Sprint or board: a picture is no task).
   */
  menuAt(b: Box | null): MenuEntry[] | null {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!b || !root || !this.has(b.id)) return null;
    this.s.host.finishEditing?.(true);
    if (!this.s.host.selectedIds.includes(b.id)) this.s.host.selected = b.id;
    const floating = detachedOf(root).some((x) => x.id === b.id);
    return pictureMenu(this.s.host.selectedIds, b.id, this.resizable(b.id), goesInNote(findTopic(root, b.id), floating), this.outItems(b.id), this.pdfKind(b.id));
  }

  /**
   * A free picture's own items (S5): Crop, Reset size, Put into note box, Open in Obsidian; and Take out of note box on a
   * note box that is only one picture.
   */
  run(c: Command): boolean {
    if (c.do !== 'file') return false;
    const { key, id } = c;
    if (key === 'crop') this.startCrop(id);
    else if (key === 'reset-size') void this.resetSize(id);
    else if (key === 'show-pages') void this.showPages(id);
    else if (key === 'show-cover') void this.showCover(id);
    else if (key === 'show-sheet') void this.showSheet(id);
    else if (key === 'show-card') this.setLine(id, cardEmbed);
    else if (key === 'start-page') this.setLine(id, (e) => ({ ...e, target: atPage(e.target, this.pdfs.pageOf(id, e.target)) }));
    else if (key === 'to-note') this.s.putIntoNote(id);
    else if (key === 'take-out') { this.s.host.finishEditing?.(true); this.s.takeOut(id); }
    else if (key === 'copy-file' || key === 'show-folder' || key === 'open-default' || key === 'share') void this.sendOut(key, id);
    else {
      const target = this.targetOf(id);
      const path = target ? this.s.vaultPath(target) : null;
      if (!target || !path) this.s.notice('Forma: the file is not in the vault.');
      // A picture or PDF opens as a file; any other (a document, a video Obsidian cannot play) as Obsidian's own link does.
      else if (isCard(target)) this.s.openFile(this.linkOf(id, this.items.get(id)!));
      else this.s.openPath(path);
    }
    return true;
  }

  /**
   * The phone's ⋮ menu on a free picture (not a picture child of a Node, which stays a Node): its own list, no status,
   * priority or Move to. Crop is only here, as a phone has no edge bars to drag.
   */
  moreMenu(id: string, multi: boolean): MenuEntry[] | null {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, id) : null;
    if (!root || !t || !this.floats(id)) return null;
    return pictureMoreMenu(multi, id, { crop: this.canCrop(id), resizable: this.resizable(id), intoNote: goesInNote(t, detachedOf(root).includes(t)), pdf: this.s.host.selectedIds.length <= 1 ? this.pdfKind(id) : undefined }, this.outItems(id));
  }

  /** The items that take file [id] out of Forma, for its menu: only a file card gets them, and only what this device can do. */
  private outItems(id: string): FileOutItems | undefined {
    const target = this.targetOf(id);
    // (one card only: with several selected the items would act on one of them)
    return this.s.out && target && this.s.host.selectedIds.length <= 1 ? fileOutMenu(this.s.out.caps, target) : undefined;
  }

  /**
   * Copy file, Show in folder, Open in default app and Share: [id]'s file leaves for other apps. Each says when it did not
   * work; a phone that cannot share opens the file in Obsidian instead, where Obsidian's own share is.
   */
  private async sendOut(key: 'copy-file' | 'show-folder' | 'open-default' | 'share', id: string): Promise<void> {
    const target = this.targetOf(id);
    const path = target ? this.s.vaultPath(target) : null;
    const out = this.s.out;
    if (!target || !path) { this.s.notice('Forma: the file is not in the vault.'); return; }
    if (!out) return;
    if (key === 'copy-file') {
      if (this.copying) return; // (PowerShell takes a moment to start: a second click waits for the first)
      this.copying = true;
      this.s.notice('Forma: copying the file…');
      const ok = await out.copyFile(path).finally(() => { this.copying = false; });
      this.s.notice(ok ? 'Forma: file copied.' : 'Forma: could not copy the file. Windows may be blocking PowerShell.');
    }
    else if (key === 'show-folder') { if (!(await out.reveal(path))) this.s.notice('Forma: could not show the file in its folder.'); }
    else if (key === 'open-default') { if (!(await out.openDefault(path))) this.s.notice('Forma: could not open the file.'); }
    else {
      const done = await out.share(path);
      if (done === 'shared' || done === 'cancelled') return;
      this.s.notice(done === 'toobig' ? 'Forma: the file is too big to share from here. Opened in Obsidian.'
        : done === 'failed' ? 'Forma: could not share the file. Opened in Obsidian.' : 'Forma: this phone cannot share it from here. Opened in Obsidian.');
      this.s.openFile(target);
    }
  }

  /** Picture [id] as the buttons over it see it (a picture the vault has, not a video or a card), or null. */
  pictureOf(id: string): { target: string; url: string; crop: Crop } | null {
    const e = this.items.get(id);
    const url = e && fileKind(e.target) === 'image' ? this.s.pictures.url(e.target) : null;
    return e && url ? { target: e.target, url, crop: this.crops.get(id) ?? NO_CROP } : null;
  }

  /** Is a handle of a picture being dragged? */
  get resizing(): boolean { return this.stop !== null; }

  /**
   * Cuts picture [id] as [crop] says, drawn now at [at]: what is left stays where it was on the map (the file is not
   * changed). One undo step.
   */
  cropTo(id: string, at: Rect, crop: Crop): boolean {
    const from = this.crops.get(id) ?? NO_CROP;
    return this.items.has(id) && this.write(id, recrop(at, from, crop), crop);
  }

  /** Does Reset size mean something for Node [id] (see hasResetSize)? */
  resizable(id: string): boolean {
    const e = this.items.get(id);
    if (e && showsCover(e)) return this.coverMode(e) && e.width !== COVER_WIDTH;
    if (e && showsSheet(e)) return this.sheetMode(e);
    if (!e || !showsPage(e)) return !!e && hasResetSize(e);
    return this.pageMode(id, e) && e.width !== PAGE_WIDTH;
  }

  /** The file picture [id] shows (Open in Obsidian), or null. */
  targetOf(id: string): string | null {
    return this.items.get(id)?.target ?? null;
  }

  /**
   * The picture's size is the default again (the file's own shape, at most 300 wide), as one undo step. The file is read
   * for its size when that is not known yet. Resolves to whether anything changed.
   */
  async resetSize(id: string): Promise<boolean> {
    const e = this.items.get(id);
    if (!e || !this.resizable(id)) return false;
    if (showsSheet(e)) {
      const at = this.rects.get(id), box = this.sheets.boxFor(id, e.target);
      return !!at && !!box && this.write(id, { x: at.x, y: at.y, ...box });
    }
    if (showsPage(e) || showsCover(e)) {
      const at = this.rects.get(id);
      return !!at && this.write(id, { x: at.x, y: at.y, ...pageBox(at, showsCover(e) ? COVER_WIDTH : PAGE_WIDTH) });
    }
    const video = isFreeVideo(e.target);
    const natural = video ? this.s.pictures.natural(e.target) : isCard(e.target) ? null : await this.sizes.ask(e.target);
    // The picture may have moved or gone while the file was read: its rectangle is read now.
    const r = this.rects.get(id);
    if (!r || !this.items.has(id)) return false;
    return this.write(id, video ? { x: r.x, y: r.y, ...fileBox({ target: e.target }, natural) }
      : isCard(e.target) ? defaultFileRect(r) : defaultRect(r, natural, this.crops.get(id)));
  }

  /** Writes [rect] (and [crop], when it changes) into picture [id] as one undo step. Whether anything changed. */
  private write(id: string, rect: Rect, crop?: Crop): boolean {
    let any = false;
    this.s.host.change(() => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      const t: RawTopic | null = root ? findTopic(root, id) : null;
      const floating = !!root && detachedOf(root).includes(t!);
      const e = floating ? freeFile(t, true) : childPicture(t);
      if (!t || !e) return null;
      const mark = (): string => JSON.stringify([t.title, t.position, t[FILE_KEY]]);
      const before = mark();
      setPictureRect(t, e, showsSheet(e) ? sheetRect(rect) : rect, floating);
      if (crop) setPictureCrop(t, crop);
      any = mark() !== before;
      return any ? id : null;
    }, false, true);
    return any;
  }

  /** Writes the rectangles [rects] into their pictures as one undo step; the selection stays. Whether anything changed. */
  private writeGroup(rects: Map<string, Rect>): boolean {
    let any = false;
    this.s.host.change(() => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      if (!root) return null;
      const before = JSON.stringify(root);
      for (const [id, rect] of rects) {
        const t = findTopic(root, id), e = freeFile(t, true);
        if (t && e) setPictureRect(t, e, showsSheet(e) ? sheetRect(rect) : rect, true);
      }
      any = JSON.stringify(root) !== before;
      return any ? [...rects.keys()][0] : null;
    }, false, true);
    return any;
  }

  /** A press on a handle of the group's box: every picture follows by the same ratio; the drop writes them all once. */
  private pressGroup(ev: PointerEvent, ids: string[], at: Grip): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const items = this.groupRects(ids).map(({ id, rect }) => ({ id, rect, least: this.least(this.items.get(id)!) }));
    if (items.length !== ids.length) return;
    ev.preventDefault();
    this.stop?.();
    const doc = (ev.target as Element).ownerDocument;
    const show = (rects: Map<string, Rect>): void => {
      for (const [id, rect] of rects) {
        const d = this.drawn.get(id);
        if (d) this.place(d, rect, this.crops.get(id) ?? NO_CROP);
      }
      this.placeGroup([...rects.values()]);
    };
    let now = new Map(items.map((i) => [i.id, i.rect]));
    this.stop = dragResize(doc, ev, {
      zoom: this.s.scale(),
      threshold: 2,
      move: ({ dx, dy }) => {
        now = scaleGroup(items, at, dx, dy).rects;
        this.groupLive = now;
        show(now);
      },
      end: ({ commit, moved }) => {
        this.stop = null;
        this.groupLive = null;
        if (!commit || !moved) {
          show(new Map(items.map((i) => [i.id, i.rect])));
          return;
        }
        this.writeGroup(now);
      },
    });
  }

  // ------------------------------------------------------------- resizing and cropping

  /** The whole picture again (a double press on an edge bar), as one undo step. */
  private restore(id: string): boolean {
    const r = this.rects.get(id), c = this.crops.get(id);
    return !!r && !!c && isCropped(c) && this.items.has(id) && this.write(id, restoreCrop(r, c), NO_CROP);
  }

  /**
   * A press on a handle: the picture follows the pointer; the drop writes it once. A corner resizes (a double press is the
   * default size); an edge bar crops that side (a double press shows the whole picture).
   */
  private press(ev: PointerEvent, id: string, at: Handle): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const from = this.rects.get(id), e = this.items.get(id), fromCrop = this.crops.get(id) ?? NO_CROP;
    if (!from || !e) return;
    ev.preventDefault();
    this.stop?.();
    const doc = (ev.target as Element).ownerDocument;
    const edge = isEdge(at) ? at : null;
    const sideways = edge === 'left' || edge === 'right';
    let now = from, nowCrop = fromCrop;
    const stop = dragResize(doc, ev, {
      zoom: this.s.scale(),
      threshold: 2,
      // An edge only goes along its own axis.
      along: edge ? (dx, dy) => (sideways ? dx : dy) : undefined,
      move: ({ dx, dy }) => {
        if (edge) ({ rect: now, crop: nowCrop } = cropEdge(from, fromCrop, edge, sideways ? dx : dy));
        else if (showsSheet(e)) now = resizeFrame(from, at as Grip, dx, dy, { w: MIN_SHEET_WIDTH, h: MIN_SHEET_HEIGHT });
        else now = resizeRect(from, at as Grip, dx, dy, this.least(e));
        this.live = { id, rect: now, crop: nowCrop };
        const d = this.drawn.get(id);
        if (d) this.place(d, now, nowCrop);
      },
      end: ({ commit, moved }) => {
        this.stop = null;
        this.live = null;
        const d = this.drawn.get(id);
        if (!commit || !moved) {
          if (d) this.place(d, from, fromCrop);
          // A click: two close together on a handle.
          if (commit && !moved) {
            const t = this.s.now();
            const again = this.lastPress?.id === id && this.lastPress.at === at && t - this.lastPress.t < DOUBLE_MS;
            this.lastPress = again ? null : { id, at, t };
            if (again) void (edge ? this.restore(id) : this.resetSize(id));
          }
          return;
        }
        this.lastPress = null;
        this.write(id, now, edge ? nowCrop : undefined);
      },
    });
    this.stop = stop;
  }
}
