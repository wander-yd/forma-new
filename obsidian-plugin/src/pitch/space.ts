// One file in a Pitch (src/pitch/screen.ts): a map screen over all of the layer, look only and with a copy of the file of
// its own, so nothing in it can change the file, its undo steps or where a tab was. The space that is pitched is one; each
// door gone through adds another, and one of them is seen at a time.
//
// The map takes no press: a cover lies on it, and what of the step is under a press is asked of the screen
// (screen/stage.ts under). Only what opens over the step (a player, the note window, a PDF's bar) is above the cover.
import { MapScreen } from '../mapscreen';
import type { PitchSpace, ScreenShell } from '../screen/shell';
import type { KeyValue } from '../space/viewmemory';
import type { Pan, Rect } from '../space/viewport';
import { MapStores } from '../store/registry';
import type { StoreView } from '../store/mapstore';
import { listen } from '../ui/listen';
import type { PitchSource } from './playlist';
import type { PitchHost } from './screen';
import { type PitchScreen, type PitchStep, deskScreen } from './steps';

/** Px of the screen a step keeps clear of: the path above it, the buttons under it, the sides. */
const CLEAR = { top: 68, bottom: 76, side: 70 };
const FADE = 160;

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
}

export class PitchedSpace implements PitchSource {
  private readonly map: HTMLElement;
  private readonly cover: HTMLElement;
  private readonly screen: MapScreen;
  private readonly cleanups: (() => void)[] = [];
  /** The file changed since it was read. */
  private dirty = false;
  private frame = 0;

  /** [space] over [layer], under what is in it already; [from]: only this part of it. */
  constructor(private readonly layer: HTMLElement, readonly space: PitchSpace, host: PitchHost, ends: PitchedEnds, private readonly from?: string) {
    const doc = layer.ownerDocument, until = (f: () => void): void => { this.cleanups.push(f); };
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
      daywheel: host.daywheel,
      file: () => space.file,
      menu: () => {},
      liftBottom: '16px',
      onRestyle: (f) => host.onRestyle(f),
      onFront: () => () => {},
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
    listen(until, this.cover, 'click', (e) => { e.stopPropagation(); ends.press(e); });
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

  private get room(): PitchScreen { return deskScreen(this.layer.clientWidth, this.layer.clientHeight); }

  steps(): PitchStep[] {
    if (this.dirty) { this.dirty = false; this.stage.refresh(); }
    return this.stage.plan(this.from, this.room);
  }

  into(opened: readonly string[]): PitchStep[] { return this.stage.into(opened); }

  /** Where [r] of the map goes: as large as planned, in the middle of what the buttons leave free. Of a box shown in parts, only this part. */
  private placed(step: PitchStep, r: Rect): { pan: Pan; clip: string } {
    const { clientWidth: W, clientHeight: H } = this.layer;
    const w = Math.max(1, W - 2 * CLEAR.side), h = Math.max(1, H - CLEAR.top - CLEAR.bottom);
    const scale = Math.min(step.scale, w / Math.max(1, r.w), h / Math.max(1, r.h));
    const left = CLEAR.side + (w - r.w * scale) / 2, top = CLEAR.top + (h - r.h * scale) / 2;
    const clip = step.part ? `inset(${top}px ${W - left - r.w * scale}px ${H - top - r.h * scale}px ${left}px)` : '';
    return { pan: { scale, tx: left - r.x * scale, ty: top - r.y * scale }, clip };
  }

  /** Shows [step] of it, and it is the one that is seen. */
  show(step: PitchStep, fade: boolean): void {
    this.map.classList.remove('is-away');
    this.cover.classList.remove('is-hit');
    this.stage.show(step, (r) => this.placed(step, r));
    if (fade && !this.layer.ownerDocument.defaultView!.matchMedia('(prefers-reduced-motion: reduce)').matches) this.map.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' });
  }

  /** Another one is seen. (Its layout is asked for all the same, so it stays on the page.) */
  hide(): void {
    this.stage.leave();
    this.map.classList.add('is-away');
  }

  close(): void { for (const f of this.cleanups.splice(0).reverse()) f(); }
}
