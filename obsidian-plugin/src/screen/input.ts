// Which part hears a mouse or a finger on the map: the gestures (space/gestures.ts), the note window, the quick keys on
// hover, the count of who links; and whether one is down. Part of the map screen (src/mapscreen.ts).
import { backlinkBadgeUnder } from '../mapview/badge';
import { listen } from '../ui/listen';
import type { ScreenParts } from './parts';

export class ScreenInput {
  constructor(private readonly s: Pick<ScreenParts, 'backlinks' | 'contentEl' | 'drawing' | 'gestures' | 'keyboard' | 'preview' | 'titlePictures'>) {}

  /** The pointers down on the map now (space/render.ts refill). */
  private readonly down = new Set<number>();

  /** A finger or a mouse button is down on the map. */
  get held(): boolean { return this.down.size > 0; }

  /** The map's element is made: listens to the page. [until] is handed what stops it. */
  watch(until: (off: () => void) => void): void {
    const el = this.s.contentEl;
    // The pointers on the map (space/gestures.ts).
    listen(until, el, 'pointerdown', (e) => this.s.titlePictures.pressAnywhere(e), { capture: true });
    // Which pointers are down anywhere on the map, its objects' handles too: while one is, a move of the view takes
    // nothing off the page (space/render.ts refill). Let go anywhere in the window.
    // When the last one is let go, what a held move left far away is taken off. A pointer whose release never comes here
    // (the window lost the focus, the app went to the background) is forgotten then, or nothing would ever be taken off.
    listen(until, el, 'pointerdown', (e) => { this.down.add(e.pointerId); }, { capture: true });
    const release = (id: number | null): void => {
      if (id === null) this.down.clear();
      else this.down.delete(id);
      if (this.down.size === 0) this.s.drawing.refill(true);
    };
    const page = this.s.contentEl.ownerDocument;
    for (const type of ['pointerup', 'pointercancel'] as const) listen(until, page, type, (e) => release(e.pointerId), { capture: true });
    listen(until, page, 'visibilitychange', () => { if (page.visibilityState === 'hidden') release(null); });
    const win = page.defaultView;
    if (win) {
      const blur = (): void => release(null);
      win.addEventListener('blur', blur);
      until(() => win.removeEventListener('blur', blur));
    }
    listen(until, el, 'pointerdown', (e) => this.s.gestures.down(e));
    listen(until, el, 'pointermove', (e) => this.s.gestures.move(e));
    listen(until, el, 'pointerup', (e) => this.s.gestures.up(e));
    listen(until, el, 'pointercancel', (e) => this.s.gestures.up(e, true));
    listen(until, el, 'wheel', (e) => this.s.gestures.wheel(e), { passive: false });
    listen(until, el, 'contextmenu', (e) => this.s.gestures.contextMenu(e));
    listen(until, el, 'click', (e) => {
      const badge = backlinkBadgeUnder(e.target);
      if (badge?.dataset.id) { e.stopPropagation(); this.s.backlinks.show(badge.dataset.id); }
    });
    listen(until, el, 'pointerleave', (e) => this.s.gestures.pointerLeave(e.buttons !== 0));
    // The note window of a Node (mapview/notepreview.ts): opens when the mouse rests, closes on a press, the wheel or leaving.
    listen(until, el, 'pointermove', (e) => this.s.preview.move(e));
    // Where the mouse is, for the quick keys on hover (hoverkeys.ts); a finger is never hovering.
    listen(until, el, 'pointermove', (e) => { this.s.keyboard.mouseAt = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }; });
    listen(until, el, 'pointerleave', () => { this.s.keyboard.mouseAt = null; });
    listen(until, el, 'pointerdown', () => this.s.preview.close('press'));
    listen(until, el, 'wheel', () => this.s.preview.close(), { passive: true });
    listen(until, el, 'pointerleave', () => this.s.preview.away());
    // Obsidian mobile's side panels must not hear the touches on the map.
    listen(until, el, 'touchstart', (e) => this.s.gestures.keepTouch(e), { passive: false });
    listen(until, el, 'touchmove', (e) => this.s.gestures.keepTouch(e), { passive: false });
  }
}
