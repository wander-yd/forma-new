// Resizing the pictures written among the words of a Node's title (![[pic.png|300x90]] in the title; they are drawn by
// space/render.ts drawPictures). A press on a picture picks it (a Ctrl or Shift press adds to the pick); the picked
// pictures of the selected Nodes show handles: the four corners with a mouse, one round handle at the right edge with a
// finger. With several picked, one dashed box goes around all of them and its handles scale them by the same ratio. The
// Nodes are laid out at the new size while the pointer moves; the drop writes the new sizes into the titles once, as one
// undo step (the file format does not change: only the `WxH` of the embed). A Node grows wider (its customWidth) when a
// picture is made wider than the width it has; it never narrows. Escape puts everything back. The sizes are worked out in
// space/titlescale.ts, the drag rules are the shared ones of ui/resize-drag.ts. A drag never moves the map.

import type { Box } from '../layout';
import type { ViewHost } from '../viewhost';
import { type RawTopic, findTopic } from '../xmind';
import { resizeTitlePictures, titlePictureCount } from '../note/titletext';
import type { Grip } from '../attach/free';
import { DEFAULT_WRAP } from '../wrap';
import { dragResize } from '../ui/resize-drag';
import { font } from './font';
import { scaleTitlePictures, titleWidthFor } from './titlescale';

const SVG = 'http://www.w3.org/2000/svg';
const BLUE = '#2f80ed';
/** Screen px: a visible handle, and the touch area around it (the hit area is 8 px with a mouse, 22 px around a finger's). */
const DOT_R = 5, HIT_R_MOUSE = 8, HIT_R_TOUCH = 22, PHONE_DOT_R = 7;
const CURSORS: Record<Grip, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', e: 'ew-resize' };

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

/** A picked picture as drawn: its Node's box, its number in the title and where it is on the map. */
interface Member { key: string; box: Box; index: number; rect: { x: number; y: number; w: number; h: number } }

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

  constructor(private readonly s: TitlePictureSurface) {}

  /** Is a resize running? */
  get active(): boolean { return this.stop !== null; }

  /** A press on a handle is this picture's own: the map leaves it alone. */
  ownsPress(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest('[data-forma="title-picture-handle"]');
  }

  /** A press anywhere on the map (heard before the map's own handling): one off every title picture and its handles lets go of the pick. */
  pressAnywhere(ev: Event): void {
    const t = ev.target;
    if (this.picked.size === 0 || !(t instanceof Element) || t.closest('[data-forma="title-picture"], [data-forma="title-picture-handle"]')) return;
    this.picked.clear();
    this.redrawSoon();
  }

  /** Makes picture [index] of Node [id] listen for the press that picks it (called as render.ts draws it). */
  attach(img: Element, b: Box, index: number): void {
    img.addEventListener('pointerdown', (e) => {
      const ev = e as PointerEvent;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      const key = `${b.id}:${index}`, target = b.pictures?.[index]?.target ?? '';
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
    });
  }

  /** Draws again in the next frame (a press picks while the map's own handling of it goes on). */
  private redrawSoon(): void {
    if (this.soon) return;
    this.soon = this.s.timers.requestAnimationFrame(() => { this.soon = 0; this.s.render(); });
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
      found.set(key, { key, box: b, index, rect: { x: b.x + f.padX + p.x, y: b.y + f.padY + p.y, w: p.w, h: p.h } });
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
    const el = <K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] => doc.createElementNS(SVG, name);
    const x = Math.min(...members.map((m) => m.rect.x)), y = Math.min(...members.map((m) => m.rect.y));
    const box = { x, y, w: Math.max(...members.map((m) => m.rect.x + m.rect.w)) - x, h: Math.max(...members.map((m) => m.rect.y + m.rect.h)) - y };
    const frame = el('rect');
    frame.dataset.forma = 'title-picture-frame';
    for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h })) frame.setAttribute(k, `${v}`);
    frame.setAttribute('fill', 'none');
    frame.setAttribute('pointer-events', 'none');
    frame.setAttribute('stroke', BLUE);
    frame.setAttribute('stroke-width', `${(group ? 1 : 2) / scale}`);
    if (group) frame.setAttribute('stroke-dasharray', `${4 / scale} ${3 / scale}`);
    g.appendChild(frame);
    for (const grip of (phone ? ['e'] : ['nw', 'ne', 'sw', 'se']) as Grip[]) {
      const h = el('g'), hit = el('circle'), dot = el('circle');
      h.dataset.forma = 'title-picture-handle';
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
      const cx = box.x + (grip === 'nw' || grip === 'sw' ? 0 : box.w), cy = grip === 'e' ? box.y + box.h / 2 : box.y + (grip === 'nw' || grip === 'ne' ? 0 : box.h);
      h.setAttribute('transform', `translate(${cx},${cy})`);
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
        const pad = font(members.find((m) => m.box.id === id)!.box.depth).padX;
        const need = titleWidthFor(widest, pad, was.width, DEFAULT_WRAP);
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
