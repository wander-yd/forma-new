// Resizing the pictures written among the words of a Node's title (![[pic.png|300x90]] in the title; the note renderer
// draws them, note/titlehtml.ts). A press on a picture picks it (a Ctrl or Shift press adds to the pick); the picked
// pictures of the selected Nodes show handles: the four corners with a mouse, one round handle at the right edge with a
// finger. With several picked, one dashed box goes around all of them and its handles scale them by the same ratio. The
// Nodes are laid out at the new size while the pointer moves; the drop writes the new sizes into the titles once, as one
// undo step (the file format does not change: only the `WxH` of the embed). A Node grows wider (its customWidth) when a
// picture is made wider than the width it has; it never narrows. Escape puts everything back. The sizes are worked out in
// space/titlescale.ts, the drag rules are the shared ones of ui/resize-drag.ts. A drag never moves the map.

import { textLeft, whenRoom, type Box } from '../layout';
import type { ViewHost } from '../viewhost';
import { type RawTopic, findTopic } from '../xmind';
import { resizeTitlePictures, setTitlePicture, titlePictureCount, titlePictureEmbed } from '../note/titletext';
import { type Crop, NO_CROP, cleanCrop, isCropped, wholeSize } from '../attach/crop';
import { TITLE_PICTURE } from '../note/titlehtml';
import { putAt } from '../attach/draw';
import { gripAt, gripsFor, moveTo, pickFrame, roundHandle } from '../attach/handles';
import { type Grip, type Rect, around } from '../attach/resize';
import { DEFAULT_WRAP } from '../wrap';
import { dragResize } from '../ui/resize-drag';
import { font } from './font';
import type { Embed } from '../note/syntax/embed';
import { scaleTitlePictures, titleWidthFor } from './titlescale';

/** What the resize asks of the view. */
export interface TitlePictureSurface {
  /** The open document and its undo steps. */
  readonly host: Pick<ViewHost, 'doc' | 'selectedIds' | 'change'>;
  /** The Nodes as drawn now. */
  boxes(): readonly Box[];
  /** The map's zoom. */
  scale(): number;
  /** A phone or tablet: one round handle at the right edge instead of four corners. */
  mobile(): boolean;
  /** Draws the map again now. */
  render(): void;
  /** The page's frames: the live layout is drawn once a frame. */
  readonly timers: { requestAnimationFrame(f: () => void): number; cancelAnimationFrame(id: number): void };
}

/** The one picture picked, for the buttons over it (desktop) and its full screen (phone). */
export interface PickedPicture {
  /** "<Node id>:<number in its title>". */
  key: string;
  id: string;
  target: string;
  crop: Crop;
  /** The part drawn, on the map. */
  rect: Rect;
  /** Its line as the title says it now. */
  line: string;
}

/** A picked picture as drawn: its Node's box, its number in the title and where it is on the map. */
interface Member { key: string; box: Box; index: number; rect: Rect }

/** The padding titleWidthFor takes for Node [b]: a number and a time label take room too. */
const widthPad = (b: Box): number => font(b.depth).padX + ((b.num?.w ?? 0) + whenRoom(b)) / 2;

export class TitlePictures {
  /** The pictures picked: "<Node id>:<number in its title>" and the file each was (a pick that no longer matches its picture is let go). */
  private picked = new Map<string, string>();
  /** A press on a picture is still down: its Node may not be selected yet, so the pick is kept. */
  private pressing = false;
  /** The members worked out for the boxes and selection of the last draw. */
  private cache: { boxes: readonly Box[]; ids: readonly string[]; members: Member[] } | null = null;
  private stop: (() => void) | null = null;
  private frame = 0;
  private soon = 0;
  /** The sizes shown while a drag runs (key to size); null when none is. */
  private live: Map<string, { w: number; h: number }> | null = null;
  /** A finger pressed the picture that was picked already, on the one Node selected: a tap opens it full screen. */
  private again: string | null = null;

  constructor(private readonly s: TitlePictureSurface) {}

  /** Is a resize running? */
  get active(): boolean { return this.stop !== null; }

  /** A press on a handle is this picture's own: the map leaves it alone. */
  ownsPress(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest('[data-forma="title-picture-handle"]');
  }

  /**
   * A press anywhere on the map (heard before the map's own handling): on a title's picture it picks that picture, off
   * every one and their handles it lets go of the pick.
   */
  pressAnywhere(ev: PointerEvent): void {
    const t = ev.target;
    this.again = null;
    if (!(t instanceof Element)) return;
    if (t.closest('.fn-pic-bar, .fn-cropframe')) return; // the buttons over the picture keep it picked
    const img = t.closest(`[data-forma="${TITLE_PICTURE}"]`); // (the picture, or the box that crops it)
    if (img) { this.pick(img, ev); return; }
    if (this.picked.size === 0 || t.closest('[data-forma="title-picture-handle"]')) return;
    this.picked.clear();
    this.redrawSoon();
  }

  /** The press [ev] on picture [img] of a title picks it (with Ctrl or Shift: adds it to the pick, or takes it out). */
  private pick(img: Element, ev: PointerEvent): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const group = img.closest<SVGElement>('g[data-id]'), id = group?.dataset.id;
    const index = group ? Array.from(group.querySelectorAll(`[data-forma="${TITLE_PICTURE}"]`)).indexOf(img) : -1;
    const target = this.s.boxes().find((b) => b.id === id)?.pictures?.[index]?.target;
    if (id === undefined || target === undefined) return;
    const key = `${id}:${index}`;
    const ids = this.s.host.selectedIds;
    if (ev.pointerType !== 'mouse' && this.picked.size === 1 && this.picked.has(key) && ids.length === 1 && ids[0] === id) this.again = id;
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
      if (!this.picked.delete(key)) this.picked.set(key, target);
    } else this.picked = new Map([[key, target]]);
    this.cache = null;
    // Until the button is up the Node is not selected yet (the map selects on the release): the pick waits for it.
    this.pressing = true;
    const win = img.ownerDocument.defaultView;
    const up = (): void => {
      win?.removeEventListener('pointerup', up, true);
      win?.removeEventListener('pointercancel', up, true);
      this.pressing = false;
      this.redrawSoon();
    };
    win?.addEventListener('pointerup', up, true);
    win?.addEventListener('pointercancel', up, true);
    this.redrawSoon();
  }

  /** Draws again in the next frame (a press picks while the map's own handling of it goes on). */
  private redrawSoon(): void {
    if (this.soon) return;
    this.soon = this.s.timers.requestAnimationFrame(() => { this.soon = 0; this.s.render(); });
  }

  /** The picture picked, when it is exactly one and it is drawn at a size that is known. */
  one(): PickedPicture | null {
    if (this.picked.size !== 1) return null;
    const m = this.members()[0];
    return m ? this.pictureOf(m.key) : null;
  }

  /** Was Node [id]'s picked picture tapped again (a finger)? Then which one. Asked once for each press. */
  tappedAgain(id: string): PickedPicture | null {
    if (this.again !== id) return null;
    this.again = null;
    return this.one();
  }

  /** Picture "<Node id>:<number>" of a title as it is drawn now; null when the Node or the picture is not there. */
  pictureOf(key: string): PickedPicture | null {
    const id = key.slice(0, key.lastIndexOf(':')), index = Number(key.slice(key.lastIndexOf(':') + 1));
    const b = this.s.boxes().find((x) => x.id === id), p = b?.pictures?.[index];
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const t = root && b ? findTopic(root, id) : null;
    if (!b || !p || p.guess || !t || titlePictureCount(t.title ?? '') !== b.pictures!.length) return null;
    const e = titlePictureEmbed(t.title ?? '', index);
    if (!e || e.target !== p.target) return null;
    const f = font(b.depth);
    return { key, id, target: p.target, crop: e.crop ?? NO_CROP, rect: { x: textLeft(b, f.padX) + p.x, y: b.y + f.padY + p.y, w: p.w, h: p.h }, line: JSON.stringify(e) };
  }

  /** Cuts picture [key] as [crop] says (the file is not changed): one undo step. */
  setCrop(key: string, crop: Crop): void {
    const now = this.pictureOf(key);
    if (!now) return;
    const { id, rect } = now;
    this.rewrite(key, (e) => {
      // A line with no size gets the one drawn, taken back to the whole picture's.
      const drawn = wholeSize(rect, e.crop ?? NO_CROP);
      const whole = e.width !== undefined && e.height !== undefined ? { w: e.width, h: e.height } : { w: Math.round(drawn.w), h: Math.round(drawn.h) };
      return { ...e, width: whole.w, height: whole.h, crop: isCropped(crop) ? cleanCrop(crop) : undefined };
    }, id);
  }

  /** Takes picture [key] out of its title: one undo step. The file stays in the vault. */
  remove(key: string): void {
    this.picked.clear();
    this.rewrite(key, () => null, key.slice(0, key.lastIndexOf(':')));
  }

  /** Writes picture [key] at [size] (the part shown), its Node made wider when the picture needs it: one undo step. */
  setSize(key: string, size: { w: number; h: number }): void {
    const now = this.pictureOf(key);
    const b = now && this.s.boxes().find((x) => x.id === now.id);
    if (!now || !b) return;
    const index = Number(key.slice(key.lastIndexOf(':') + 1));
    this.s.host.change(() => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, now.id) : null;
      if (!t) return null;
      const next = resizeTitlePictures(t.title ?? '', new Map([[index, size]]));
      if (next === t.title) return null;
      t.title = next;
      const need = titleWidthFor(size.w, widthPad(b), typeof t.customWidth === 'number' ? t.customWidth : undefined, DEFAULT_WRAP);
      if (need !== null) t.customWidth = need;
      return t.id;
    }, false, true);
  }

  private rewrite(key: string, to: (e: Embed) => Embed | null, id: string): void {
    const index = Number(key.slice(key.lastIndexOf(':') + 1));
    this.s.host.change(() => {
      const root = this.s.host.doc?.sheets[0].rootTopic;
      const t = root ? findTopic(root, id) : null;
      const e = t ? titlePictureEmbed(t.title ?? '', index) : null;
      if (!t || !e) return null;
      const next = setTitlePicture(t.title ?? '', index, to(e));
      if (next === t.title) return null;
      t.title = next;
      return t.id;
    }, false, true);
  }

  /**
   * The picked pictures of the selected Nodes, in the order the Nodes are drawn; those whose size is a guess have no
   * handles yet. A pick whose Node is no longer selected (after the press that made it), whose Node has no such picture
   * now (it is being typed in, or the title changed) or whose picture is another file is let go.
   */
  private members(): Member[] {
    if (this.picked.size === 0) return [];
    const boxes = this.s.boxes(), ids = this.s.host.selectedIds;
    if (this.cache && this.cache.boxes === boxes && this.cache.ids === ids) return this.cache.members;
    const byId = new Map(boxes.map((b) => [b.id, b]));
    const found = new Map<string, Member>();
    for (const [key, target] of [...this.picked]) {
      const id = key.slice(0, key.lastIndexOf(':')), index = Number(key.slice(key.lastIndexOf(':') + 1));
      const b = byId.get(id), p = b?.pictures?.[index];
      if (!b || !p || p.target !== target) { this.picked.delete(key); continue; }
      if (!ids.includes(id)) { if (!this.pressing) this.picked.delete(key); continue; }
      if (p.guess) continue;
      const f = font(b.depth);
      found.set(key, { key, box: b, index, rect: { x: textLeft(b, f.padX) + p.x, y: b.y + f.padY + p.y, w: p.w, h: p.h } });
    }
    // In the order the Nodes are drawn, then the order in the title.
    const order = new Map(boxes.map((b, i) => [b.id, i]));
    const out = [...found.values()].sort((a, c) => (order.get(a.box.id)! - order.get(c.box.id)!) || a.index - c.index);
    this.cache = { boxes, ids, members: out };
    return out;
  }

  /** What [draw] adds to the group of Node [b] now, as text: '' for nothing, else the handles' places and sizes. */
  keyOf(b: Box): string {
    const members = this.members();
    if (members.length === 0 || b.id !== members[members.length - 1].box.id) return '';
    return JSON.stringify([members.map((m) => [m.key, m.rect]), this.s.scale(), this.s.mobile()]);
  }

  /** Draws the handles of the picked pictures into [g], the group of Node [b]: the last Node that holds one draws the group's. */
  draw(g: SVGGElement, b: Box): void {
    const members = this.members();
    if (members.length === 0) return;
    const last = members[members.length - 1].box.id;
    if (members.length === 1) {
      if (b.id === last) this.drawHandles(g, members, false);
    } else if (b.id === last) this.drawHandles(g, members, true);
  }

  private drawHandles(g: SVGGElement, members: Member[], group: boolean): void {
    const doc = g.ownerDocument, scale = this.s.scale(), phone = this.s.mobile();
    const box = around(members.map((m) => m.rect));
    const frame = pickFrame(doc, 'title-picture-frame', scale, group);
    putAt(frame, box);
    g.appendChild(frame);
    for (const grip of gripsFor(phone)) {
      const h = roundHandle(doc, 'title-picture-handle', grip, scale, phone);
      moveTo(h, gripAt(grip, box));
      h.addEventListener('pointerdown', (ev) => this.press(ev, grip));
      g.appendChild(h);
    }
  }

  /** A press on a handle: the Nodes follow the pointer; the drop writes the titles once. */
  private press(ev: PointerEvent, grip: Grip): void {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const host = this.s.host, root = host.doc?.sheets[0].rootTopic;
    // A picture is numbered by the layout and by the title the same way; if the two ever disagree nothing is written.
    const members = this.members().filter((m) => {
      const t = root ? findTopic(root, m.box.id) : null;
      return !!t && titlePictureCount(t.title ?? '') === m.box.pictures?.length;
    });
    if (members.length === 0 || !root) return;
    ev.preventDefault();
    this.stop?.();
    const items = members.map((m) => ({ key: m.key, ...m.rect }));
    // What each Node had, to put back before the drop writes (one undo step) and when the drag is cancelled.
    const original = new Map<string, { title: string; width: number | undefined }>();
    for (const m of members) {
      const t = findTopic(root, m.box.id);
      if (t && !original.has(t.id)) original.set(t.id, { title: t.title ?? '', width: typeof t.customWidth === 'number' ? t.customWidth : undefined });
    }
    /** The title and width each Node has at [sizes] (key to size). */
    const apply = (sizes: Map<string, { w: number; h: number }>): Map<string, { title: string; width: number | undefined }> => {
      const out = new Map<string, { title: string; width: number | undefined }>();
      for (const [id, was] of original) {
        const mine = new Map<number, { w: number; h: number }>();
        let widest = 0;
        for (const m of members) {
          const size = m.box.id === id ? sizes.get(m.key) : undefined;
          if (!size) continue;
          mine.set(m.index, size);
          widest = Math.max(widest, size.w);
        }
        const own = members.find((m) => m.box.id === id)!.box;
        const need = titleWidthFor(widest, widthPad(own), was.width, DEFAULT_WRAP);
        out.set(id, { title: resizeTitlePictures(was.title, mine), width: need !== null ? need : was.width });
      }
      return out;
    };
    const set = (what: Map<string, { title: string; width: number | undefined }>): void => {
      const r = host.doc?.sheets[0].rootTopic;
      if (!r) return;
      for (const [id, v] of what) {
        const t: RawTopic | null = findTopic(r, id);
        if (!t) continue;
        t.title = v.title;
        if (v.width === undefined) delete t.customWidth;
        else t.customWidth = v.width;
      }
    };
    let now = new Map<string, { w: number; h: number }>();
    this.stop = dragResize((ev.target as Element).ownerDocument, ev, {
      zoom: this.s.scale(),
      threshold: 2,
      move: ({ dx, dy }) => {
        now = scaleTitlePictures(items, grip, dx, dy);
        this.live = now;
        set(apply(now));
        if (!this.frame) {
          this.frame = this.s.timers.requestAnimationFrame(() => { this.frame = 0; if (this.live) this.s.render(); });
        }
      },
      end: ({ commit, moved }) => {
        this.stop = null;
        this.live = null;
        this.s.timers.cancelAnimationFrame(this.frame);
        this.frame = 0;
        const final = commit && moved ? apply(now) : null;
        set(new Map([...original].map(([id, v]) => [id, v])));
        this.s.render();
        if (!final) return;
        host.change(() => {
          set(final);
          return [...final.keys()][0] ?? null;
        }, false, true);
      },
    });
  }
}
