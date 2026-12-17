// The free picture and file card as a space object (docs/design/free-attachments.md, F1 and F4): a floating Node that
// is only a picture, or the card of a video, audio, PDF or other file, with no note box. The layout measures it (its size is in its embed line, attach/free.ts) and keeps its top-left
// corner where its position says; this draws it, its outline and its handles. A corner handle resizes it (the shared
// drag, ui/resize-drag.ts, one undo step at the drop); an edge bar crops it, like Canva (F5: the file is never changed,
// a double click on a bar shows the whole picture again); on a phone a round handle at the right edge resizes it, and
// Crop in the ⋮ menu (startCrop) shows the bars with a 44 px touch area and a Done button until it is pressed. Moving,
// selecting and deleting are the map's own, for a Node; a drag with other Nodes lets it land free (landsFree).
// A card (F4) is the card of a note (attach/card.ts) in a foreignObject at the Node's size; a double click (or on a phone
// a tap on the one selected) opens a PDF or other file in Obsidian and plays a video or audio file over the card. A
// picture or video resizes; the other cards have a fixed size (and no crop: that is for pictures).

import type { Box, BranchPanels } from '../../layout';
import type { Pictures } from '../../note/html';
import { ensureNoteStyles } from '../../note/css';
import type { ViewHost } from '../../viewhost';
import { type RawTopic, attached, detachedOf, findTopic } from '../../xmind';
import { baseName, fileKind } from '../../attach/embed';
import { cardDetail, cardIcon, isCard, playKind } from '../../attach/card';
import {
  type Crop, type CropEdge, type Embed, FILE_KEY, type Grip, MIN_CARD_WIDTH, NO_CROP, type Rect, canResize, childPicture, cropEdge, cropOf, defaultFileRect, defaultRect, fileBox, freeFile,
  hasResetSize, isCropped, resizeRect, restoreCrop, scaleGroup, setPictureCrop, setPictureRect,
} from '../../attach/free';
import { dragResize } from '../../ui/resize-drag';
import type { SpaceObject } from './object';
import type { Command, MenuEntry } from '../../viewhost';
import { goesInNote } from '../../attach/intonote';
import { type FileOutItems, fileOutMenu } from '../../attach/fileout';
import type { FileOut } from '../../core/platform';
import { pictureMenu, pictureMoreMenu } from './filemenu';

const SVG = 'http://www.w3.org/2000/svg';
const BLUE = '#2f80ed';
/** The top-left corner is the position (like a Sprint box). */
const CORNER = { w: 0, h: 0 };
/** Two presses on a handle this close in time make the size the default again. */
const DOUBLE_MS = 400;
/** Screen px: a visible handle, and the touch area around it (the hit area is 12 px with a mouse, 44 px across with a finger). */
const DOT_R = 5, HIT_R_MOUSE = 8, HIT_R_TOUCH = 22, PHONE_DOT_R = 7;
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

const CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', e: 'ew-resize', done: 'pointer', left: 'ew-resize', right: 'ew-resize', top: 'ns-resize', bottom: 'ns-resize' };

/** What the free pictures ask of the view. */
export interface FreeFileSurface {
  /** The open document and its undo steps. */
  readonly host: Pick<ViewHost, 'doc' | 'selectedIds' | 'selected' | 'finishEditing' | 'change'>;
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
  /** Shows picture [src] full screen (ui/pictureview.ts). */
  show(src: string, alt: string): void;
  /** Plays the video or audio file of [card] (an element with data-play) over it (mapview/playerlayer.ts). */
  play(card: HTMLElement): void;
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
}

/** What one drawn picture keeps, so that a resize drag can move it without drawing the map again. */
interface Drawn { frame: SVGRectElement; base: SVGRectElement; face: SVGElement; /** The window onto the picture: its viewBox is the part that is shown. */ view?: SVGSVGElement; label?: SVGTextElement; /** The card of a video, audio, PDF or other file. */ card?: HTMLElement; handles: { at: Handle; el: SVGGElement }[] }

/** Where handle [at] sits on rectangle [r]: a corner, or the middle of an edge (the phone's round one is at the right). */
function handleAt(at: Handle, r: Rect): [number, number] {
  switch (at) {
    case 'e': case 'right': return [r.x + r.w, r.y + r.h / 2];
    case 'left': return [r.x, r.y + r.h / 2];
    case 'done': return [r.x + r.w / 2, r.y + r.h];
    case 'top': return [r.x + r.w / 2, r.y];
    case 'bottom': return [r.x + r.w / 2, r.y + r.h];
    default: return [r.x + (at.endsWith('e') ? r.w : 0), r.y + (at.startsWith('s') ? r.h : 0)];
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
  /** Files whose own size is being read (once each). */
  private readonly probing = new Set<string>();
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

  constructor(private readonly s: FreeFileSurface) {}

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
    };
    below(root);
    for (const t of detachedOf(root)) {
      const e = freeFile(t, true);
      if (e) add(t, e, true);
      else below(t);
    }
    if (this.cropping && !this.items.has(this.cropping)) this.cropping = null;
    if (this.items.size === 0) return;
    return {
      right: null,
      measure: (t) => {
        const e = this.items.get(t.id);
        // A picture child takes no children: nothing is let go into it.
        return e ? { ...fileBox(e, this.s.pictures.natural(e.target), this.crops.get(t.id)), anchor: CORNER, ...(this.floating.has(t.id) ? {} : { leaf: true }) } : undefined;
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
    const url = s.pictures.url(e.target);
    let face: SVGElement, view: SVGSVGElement | undefined, label: SVGTextElement | undefined, card: HTMLElement | undefined;
    if (url && isCard(e.target)) {
      // The card of a note: icon, name, type and size. Its presses are the map's (this is the hit area's job), so it takes none.
      ensureNoteStyles(doc);
      const fo = el('foreignObject');
      fo.setAttribute('class', 'fn-fo');
      card = this.cardOf(doc, e, b.id);
      const wrap = doc.createElement('div');
      wrap.className = 'fn-note fn-free';
      wrap.appendChild(card);
      fo.appendChild(wrap);
      face = fo;
    } else if (url) {
      // The picture is one unit square in a window whose viewBox is the part shown: a crop only moves the viewBox.
      view = el('svg');
      view.setAttribute('preserveAspectRatio', 'none');
      view.setAttribute('overflow', 'hidden');
      const img = el('image');
      img.setAttribute('width', '1');
      img.setAttribute('height', '1');
      img.setAttribute('href', url);
      img.setAttribute('preserveAspectRatio', 'none');
      img.setAttribute('draggable', 'false');
      view.appendChild(img);
      face = view;
      this.learn(e);
    } else {
      // A file the vault does not have: a gray card as big as the picture (the line keeps its size).
      const card = el('rect');
      card.setAttribute('fill', '#d9d9d9');
      card.setAttribute('stroke', '#bdbdbd');
      face = card;
      label = el('text');
      label.setAttribute('font-size', '12');
      label.setAttribute('font-family', 'sans-serif');
      label.setAttribute('fill', '#555');
      label.textContent = `Missing: ${baseName(e.target)}`;
    }
    face.dataset.forma = 'file-face';
    g.appendChild(face);
    if (label) g.appendChild(label);
    const frame = el('rect');
    frame.setAttribute('fill', 'none');
    frame.setAttribute('pointer-events', 'none');
    frame.setAttribute('stroke', selected ? BLUE : 'none');
    frame.setAttribute('stroke-width', `${2 / scale}`);
    g.appendChild(frame);
    const handles: Drawn['handles'] = [];
    // The handles show on a picture or video that is the only thing selected (the other cards have a fixed size): edge bars
    // first (a corner wins where they meet). A phone's crop mode (startCrop) shows the bars, big enough for a finger, and Done.
    const lone = selected && s.host.selectedIds.length === 1 && canResize(e.target);
    const phone = s.mobile();
    const cropMode = phone && lone && this.cropping === b.id && !!url && !card;
    if (lone) {
      const shape = (at: Handle, hit: SVGElement, dot: SVGElement, onPress: (ev: PointerEvent) => void = (ev) => this.press(ev, b.id, at)): void => {
        const h = el('g');
        h.dataset.forma = 'file-handle';
        h.dataset.grip = at;
        h.style.cursor = CURSORS[at];
        hit.setAttribute('fill', 'transparent');
        dot.setAttribute('pointer-events', 'none');
        h.append(hit, dot);
        h.addEventListener('pointerdown', onPress);
        g.appendChild(h);
        handles.push({ at, el: h });
      };
      if ((!phone && url && !card) || cropMode) {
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
          shape(edge, hit, bar);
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
        shape('done', hit, pill, (ev) => this.pressDone(ev, b.id));
      } else {
        for (const grip of (phone ? ['e'] : ['nw', 'ne', 'sw', 'se']) as Grip[]) {
          const hit = el('circle'), dot = el('circle');
          dot.setAttribute('r', `${(phone ? PHONE_DOT_R : DOT_R) / scale}`);
          dot.setAttribute('fill', phone ? BLUE : '#fff');
          dot.setAttribute('stroke', phone ? '#fff' : BLUE);
          dot.setAttribute('stroke-width', `${(phone ? 1.5 : 2) / scale}`);
          hit.setAttribute('r', `${(phone ? HIT_R_TOUCH : HIT_R_MOUSE) / scale}`);
          shape(grip, hit, dot);
        }
      }
    }
    const parts: Drawn = { frame, base: rect, face, view, label, card, handles };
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
    const ok = ids.every((id) => this.floating.has(id) && canResize(this.items.get(id)!.target));
    return ok ? [...ids] : [];
  }

  /** The rectangles [ids] show now (a running group resize's, else where they were drawn), for the box around them. */
  private groupRects(ids: string[]): { id: string; rect: Rect }[] {
    return ids.flatMap((id) => { const rect = this.groupLive?.get(id) ?? this.rects.get(id); return rect ? [{ id, rect }] : []; });
  }

  /** The box around the group and its handles: the four corners with a mouse, the round one at the right edge on a phone. */
  private drawGroup(g: SVGGElement, ids: string[]): void {
    const doc = g.ownerDocument, scale = this.s.scale(), phone = this.s.mobile();
    const el = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => doc.createElementNS(SVG, name);
    const frame = el('rect');
    frame.dataset.forma = 'file-group-frame';
    frame.setAttribute('fill', 'none');
    frame.setAttribute('pointer-events', 'none');
    frame.setAttribute('stroke', BLUE);
    frame.setAttribute('stroke-width', `${1 / scale}`);
    frame.setAttribute('stroke-dasharray', `${4 / scale} ${3 / scale}`);
    g.appendChild(frame);
    const handles: { at: Grip; el: SVGGElement }[] = [];
    for (const grip of (phone ? ['e'] : ['nw', 'ne', 'sw', 'se']) as Grip[]) {
      const h = el('g'), hit = el('circle'), dot = el('circle');
      h.dataset.forma = 'file-group-handle';
      h.dataset.grip = grip;
      h.style.cursor = CURSORS[grip];
      dot.setAttribute('r', `${(phone ? PHONE_DOT_R : DOT_R) / scale}`);
      dot.setAttribute('fill', phone ? BLUE : '#fff');
      dot.setAttribute('stroke', phone ? '#fff' : BLUE);
      dot.setAttribute('stroke-width', `${(phone ? 1.5 : 2) / scale}`);
      dot.setAttribute('pointer-events', 'none');
      hit.setAttribute('r', `${(phone ? HIT_R_TOUCH : HIT_R_MOUSE) / scale}`);
      hit.setAttribute('fill', 'transparent');
      h.append(hit, dot);
      h.addEventListener('pointerdown', (ev) => this.pressGroup(ev, ids, grip));
      g.appendChild(h);
      handles.push({ at: grip, el: h });
    }
    this.group = { frame, handles };
    this.placeGroup(this.groupRects(ids).map((x) => x.rect));
  }

  /** Puts the group's box and handles around rectangles [rects]. */
  private placeGroup(rects: Rect[]): void {
    if (!this.group || rects.length === 0) return;
    const x = Math.min(...rects.map((r) => r.x)), y = Math.min(...rects.map((r) => r.y));
    const box: Rect = { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
    for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h })) this.group.frame.setAttribute(k, `${v}`);
    for (const h of this.group.handles) {
      const [cx, cy] = handleAt(h.at, box);
      h.el.setAttribute('transform', `translate(${cx},${cy})`);
    }
  }

  /** Puts everything of one picture at rectangle [r], showing the part of the picture that [crop] leaves. */
  private place(d: Drawn, r: Rect, crop: Crop): void {
    const at = (el: Element, x: number, y: number, w: number, h: number): void => {
      el.setAttribute('x', `${x}`);
      el.setAttribute('y', `${y}`);
      el.setAttribute('width', `${w}`);
      el.setAttribute('height', `${h}`);
    };
    at(d.base, r.x, r.y, r.w, r.h);
    at(d.face, r.x, r.y, r.w, r.h);
    at(d.frame, r.x, r.y, r.w, r.h);
    d.label?.setAttribute('x', `${r.x + 8}`);
    d.label?.setAttribute('y', `${r.y + 18}`);
    d.view?.setAttribute('viewBox', `${crop.l} ${crop.t} ${1 - crop.l - crop.r} ${1 - crop.t - crop.b}`);
    for (const h of d.handles) {
      const [cx, cy] = handleAt(h.at, r);
      h.el.setAttribute('transform', `translate(${cx},${cy})`);
    }
  }

  /** A line with no stored size takes the file's own shape once it has loaded (kept for this session, not written to the file). */
  private learn(e: Embed): void {
    if ((e.width !== undefined && e.height !== undefined) || this.s.pictures.natural(e.target) || this.probing.has(e.target)) return;
    const url = this.s.pictures.url(e.target);
    if (!url || typeof Image === 'undefined') return;
    this.probing.add(e.target);
    const img = new Image();
    img.onload = () => { this.probing.delete(e.target); if (img.naturalWidth > 0) this.s.learned(e.target, { w: img.naturalWidth, h: img.naturalHeight }); };
    img.onerror = () => { this.probing.delete(e.target); };
    img.src = url;
  }

  /** The card of file [e] for Node [id]: the markup of a note's card (note/html.ts), without a link: a press selects it. */
  private cardOf(doc: Document, e: Embed, id: string): HTMLElement {
    const card = doc.createElement('div');
    card.className = 'fn-card';
    card.dataset.fid = id;
    // The player (PlayerLayer) finds the file by data-play; only a video or audio file has one.
    if (playKind(e.target)) card.setAttribute('data-play', e.target);
    const icon = doc.createElement('span');
    icon.className = 'fn-ic';
    icon.textContent = cardIcon(e.target);
    const body = doc.createElement('span');
    body.className = 'fn-cb';
    const name = doc.createElement('span');
    name.className = 'fn-cn';
    name.textContent = e.alias ?? baseName(e.target);
    const detail = doc.createElement('span');
    detail.className = 'fn-cd';
    detail.textContent = cardDetail(e.target, this.s.pictures.info?.(e.target)?.size ?? null);
    body.append(name, detail);
    card.append(icon, body);
    return card;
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

  /** A new file, or none. */
  reset(): void {
    this.stop?.();
    this.items.clear();
    this.floating.clear();
    this.crops.clear();
    this.rects.clear();
    this.drawn.clear();
    this.probing.clear();
    this.lastPress = null;
    this.cropping = null;
    this.groupSeen.clear();
    this.group = null;
    this.groupLive = null;
  }

  // ------------------------------------------------------------- what a person does with it

  /** Opens Node [id]: a picture full screen, a video or audio file played over its card, a PDF or other file in Obsidian. */
  open(id: string): void {
    const e = this.items.get(id);
    const url = e ? this.s.pictures.url(e.target) : null;
    if (!e) return;
    if (!url) { this.s.notice(`Forma: ${baseName(e.target)} is not in the vault.`); return; }
    if (!isCard(e.target)) { this.s.show(url, baseName(e.target)); return; }
    const card = this.drawn.get(id)?.card;
    if (playKind(e.target) && card) this.s.play(card);
    else this.s.openFile(e.target);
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
    return pictureMenu(this.s.host.selectedIds, b.id, this.resizable(b.id), goesInNote(findTopic(root, b.id), floating), this.outItems(b.id));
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
    else if (key === 'to-note') this.s.putIntoNote(id);
    else if (key === 'take-out') { this.s.host.finishEditing?.(true); this.s.takeOut(id); }
    else if (key === 'copy-file' || key === 'show-folder' || key === 'open-default' || key === 'share') void this.sendOut(key, id);
    else {
      const target = this.targetOf(id);
      const path = target ? this.s.vaultPath(target) : null;
      if (!target || !path) this.s.notice('Forma: the file is not in the vault.');
      // A picture or PDF opens as a file; any other (a document, a video Obsidian cannot play) as Obsidian's own link does.
      else if (isCard(target)) this.s.openFile(target);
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
    return pictureMoreMenu(multi, id, { crop: this.canCrop(id), resizable: this.resizable(id), intoNote: goesInNote(t, detachedOf(root).includes(t)) }, this.outItems(id));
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

  /** Does Reset size mean something for Node [id] (see hasResetSize)? */
  resizable(id: string): boolean {
    const e = this.items.get(id);
    return !!e && hasResetSize(e);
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
    if (!e || !hasResetSize(e)) return false;
    const natural = isCard(e.target) ? null : this.s.pictures.natural(e.target) ?? await this.probe(e.target);
    // The picture may have moved or gone while the file was read: its rectangle is read now.
    const r = this.rects.get(id);
    return !!r && this.items.has(id) && this.write(id, isCard(e.target) ? defaultFileRect(r) : defaultRect(r, natural, this.crops.get(id)));
  }

  /** The size of picture file [target], by loading it; null when it cannot be (the vault lacks it, or no image). */
  private probe(target: string): Promise<{ w: number; h: number } | null> {
    const url = this.s.pictures.url(target);
    if (!url || typeof Image === 'undefined') return Promise.resolve(null);
    return new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null);
      img.onerror = () => done(null);
      img.src = url;
    });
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
      setPictureRect(t, e, rect, floating);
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
        if (t && e) setPictureRect(t, e, rect, true);
      }
      any = JSON.stringify(root) !== before;
      return any ? [...rects.keys()][0] : null;
    }, false, true);
    return any;
  }

  /** A press on a handle of the group's box: every picture follows by the same ratio; the drop writes them all once. */
  private pressGroup(ev: PointerEvent, ids: string[], at: Grip): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const items = this.groupRects(ids).map(({ id, rect }) => ({ id, rect, least: isCard(this.items.get(id)!.target) ? MIN_CARD_WIDTH : undefined }));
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
        else now = resizeRect(from, at as Grip, dx, dy, isCard(e.target) ? MIN_CARD_WIDTH : undefined);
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
