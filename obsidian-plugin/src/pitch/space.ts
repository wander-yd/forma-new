// One file in a Pitch (src/pitch/screen.ts): a map screen over all of the layer, look only and with a copy of the file of
// its own, so nothing in it can change the file, its undo steps or where a tab was. The space that is pitched is one; each
// door gone through adds another, and one of them is seen at a time.
//
// The map takes no press: a cover lies on it, and what of the step is under a press is asked of the screen
// (screen/stage.ts under). Only what opens over the step (a player, the note window, a PDF's bar) is above the cover.
//
// On a phone the step is planned for an upright screen (the branches all on the right), a finger swipes and zooms on the
// cover (pitch/touch.ts), and a tap need not hit a small number exactly.
import { MapScreen } from '../mapscreen';
import type { PitchSpace, ScreenShell } from '../screen/shell';
import type { KeyValue } from '../space/viewmemory';
import type { Pan, Rect } from '../space/viewport';
import { MapStores } from '../store/registry';
import type { StoreView } from '../store/mapstore';
import { listen } from '../ui/listen';
import type { PitchSource } from './playlist';
import type { PitchHost } from './screen';
import { CLEAR, CLEAR_PHONE, type PitchStep, deskScreen, phoneScreen } from './steps';
import { pitchTouch } from './touch';
import { NO_ZOOM, type Zoom, kept } from './zoom';

const FADE = 160;
/** How far from a small thing a finger may land: it has 44 px to be pressed. */
const FINGER = [11, 22];

/** [kept] to read: what is written stays here. */
function readOnly(kept: KeyValue): KeyValue {
  const own = new Map<string, string>();
  return { get: (key) => own.get(key) ?? kept.get(key), set: (key, value) => { own.set(key, value); } };
}

export interface PitchedEnds {
  /** Its steps have to be worked out again. */
  stale(): void;
  /** A press on the map; a link in the open note was pressed. */
  press(e: MouseEvent): void;
  link(href: string, from?: string, note?: boolean): void;
  /** A finger swiped over it. */
  turn(by: -1 | 1): void;
}

export class PitchedSpace implements PitchSource {
  private readonly map: HTMLElement;
  private readonly cover: HTMLElement;
  private readonly screen: MapScreen;
  private readonly cleanups: (() => void)[] = [];
  /** The file changed since it was read. */
  private dirty = false;
  private frame = 0;
  private readonly phone: boolean;
  /** The step that is shown, how two fingers zoomed into it, and the draw that waits for them. */
  private shown: PitchStep | null = null;
  /** How many of its items are on the screen. */
  private items = 0;
  private zoom: Zoom = NO_ZOOM;
  private zoomed = '';
  private redraw = 0;

  /** [space] over [layer], under what is in it already; [from]: only this part of it. */
  constructor(private readonly layer: HTMLElement, readonly space: PitchSpace, host: PitchHost, ends: PitchedEnds, private readonly from?: string) {
    const doc = layer.ownerDocument, until = (f: () => void): void => { this.cleanups.push(f); };
    this.phone = host.platform.isPhone;
    this.map = doc.createElement('div');
    this.map.className = 'forma-pitch-map';
    layer.prepend(this.map);
    until(() => this.map.remove());
    const shell: ScreenShell = {
      viewOnly: true,
      staged: space.tab,
      platform: host.platform,
      index: host.index,
      memory: readOnly(space.tab.kept),
      // (What was read is told to nobody: it was shown, not read.)
      pdfs: host.pdfs && { pages: host.pdfs.pages, read: () => {} },
      books: host.books,
      sheets: host.sheets,
      daywheel: host.daywheel,
      file: () => space.file,
      menu: () => {},
      liftBottom: '16px',
      onRestyle: (f) => host.onRestyle(f),
      onFront: () => () => {},
      // (A file that is still to be fetched plays only if the step it was pressed in is still the one shown.)
      take: host.take && ((path, then) => {
        const at = this.shown;
        return host.take!(path, then && (() => { if (at && this.shown?.at === at.at && this.shown.turn === at.turn) then(); }));
      }),
    };
    this.screen = new MapScreen(this.map, shell, new MapStores(host.platform.files, () => {}));
    until(() => { this.screen.unload(); this.screen.close(); });
    this.screen.open();
    this.cover = this.map.appendChild(doc.createElement('div'));
    this.cover.className = 'forma-pitch-cover';
    void this.screen.load(space.file);
    this.stage.loaded();
    this.stage.stale = ends.stale;
    this.stage.link = ends.link;

    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mouseover', 'dblclick', 'touchstart', 'touchmove', 'touchend'] as const) listen(until, this.cover, type, (e) => e.stopPropagation());
    for (const type of ['contextmenu', 'wheel'] as const) listen(until, this.cover, type, (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    const dragged = this.phone ? pitchTouch(this.cover, until, { zoom: () => this.zoom, zoomTo: (z) => this.zoomTo(z), turn: ends.turn }) : () => false;
    listen(until, this.cover, 'click', (e) => { e.stopPropagation(); if (!dragged()) ends.press(e); });
    until(() => doc.defaultView!.cancelAnimationFrame(this.redraw));
    // What opens has a hand.
    const win = doc.defaultView!;
    let at: MouseEvent | null = null;
    listen(until, this.cover, 'pointermove', (e) => { at = e; this.frame ||= win.requestAnimationFrame(() => { this.frame = 0; if (at) this.point(at); }); });
    until(() => win.cancelAnimationFrame(this.frame));

    const follow: StoreView = { settle: () => {}, changed: () => { this.dirty = true; ends.stale(); }, typing: false };
    space.store.attach(follow);
    until(() => space.store.detach(follow));
  }

  get stage(): MapScreen['stage'] { return this.screen.stage; }

  private point(e: { clientX: number; clientY: number }): void { this.cover.classList.toggle('is-hit', this.stage.under(e) !== null); }

  /** What opens at a press; on a phone, also what is a finger's width beside it, the nearest first. */
  hit(e: { clientX: number; clientY: number }): ReturnType<MapScreen['stage']['under']> {
    let hit = this.stage.under(e);
    for (const r of this.phone ? FINGER : []) {
      for (let i = 0; i < 8 && !hit; i++) hit = this.stage.under({ clientX: e.clientX + r * Math.cos((i * Math.PI) / 4), clientY: e.clientY + r * Math.sin((i * Math.PI) / 4) });
    }
    return hit;
  }

  private plan(): PitchStep[] {
    const { clientWidth: w, clientHeight: h } = this.layer;
    // (A phone held upright is too narrow for branches on two sides.)
    return this.stage.plan(this.from, this.phone ? phoneScreen(w, h) : deskScreen(w, h), this.phone && h > w);
  }

  steps(): PitchStep[] {
    if (this.dirty) { this.dirty = false; this.stage.refresh(); }
    return this.plan();
  }

  into(opened: readonly string[]): PitchStep[] { return this.stage.into(opened); }

  /** Where [r] of the map goes: as large as planned, in the middle of what the buttons leave free. Of a box shown in parts, only this part. */
  private placed(step: PitchStep, r: Rect): { pan: Pan; clip: string } {
    const { clientWidth: W, clientHeight: H } = this.layer;
    const clear = this.phone ? CLEAR_PHONE : CLEAR, { k, x, y } = this.zoom;
    const w = Math.max(1, W - 2 * clear.side), h = Math.max(1, H - clear.top - clear.bottom);
    const fit = Math.min(step.scale, w / Math.max(1, r.w), h / Math.max(1, r.h));
    const scale = fit * k, left = (clear.side + (w - r.w * fit) / 2) * k + x, top = (clear.top + (h - r.h * fit) / 2) * k + y;
    const clip = step.part ? `inset(${top}px ${W - left - r.w * scale}px ${H - top - r.h * scale}px ${left}px)` : '';
    return { pan: { scale, tx: left - r.x * scale, ty: top - r.y * scale }, clip };
  }

  /** Shows [step] of it with [items] of its items, and it is the one that is seen. */
  show(step: PitchStep, items: number, fade: boolean): void {
    this.items = items;
    this.map.classList.remove('is-away');
    this.cover.classList.remove('is-hit');
    // (Another step, or the screen has another size: as planned again.)
    const which = `${step.at} ${step.turn} ${this.layer.clientWidth} ${this.layer.clientHeight}`;
    if (which !== this.zoomed) { this.zoomed = which; this.zoom = NO_ZOOM; }
    this.shown = step;
    this.draw();
    if (fade && !this.layer.ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches) this.map.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' });
  }

  private draw(): void {
    const step = this.shown;
    if (step) this.stage.show(step, (r) => this.placed(step, r), this.items);
  }

  private zoomTo(zoom: Zoom): void {
    this.zoom = kept(zoom, this.layer.clientWidth, this.layer.clientHeight);
    this.redraw ||= this.layer.ownerDocument.defaultView!.requestAnimationFrame(() => { this.redraw = 0; this.draw(); });
  }

  /** Another one is seen. (Its layout is asked for all the same, so it stays on the page.) */
  hide(): void {
    this.shown = null;
    this.zoomed = '';
    this.stage.leave();
    this.map.classList.add('is-away');
  }

  close(): void { for (const f of this.cleanups.splice(0).reverse()) f(); }
}
