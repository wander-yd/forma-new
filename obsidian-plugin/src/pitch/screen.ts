// A Pitch (docs/design/pitch-mode.md): the space shown full screen, one part after the other. It is a second map screen
// (src/mapscreen.ts) laid over the window, look only and with a copy of the space of its own, so nothing in it can change
// the file, its undo steps or where the tab under it was. What the steps are is src/pitch/steps.ts, laid out and drawn by
// screen/stage.ts; this file says which one is shown, and ends it all.
//
// - The keys: every one of them is held while it runs (ScreenShell.holdKeys, or the window's own), pitch/keys.ts.
// - Full screen is asked for the whole page, so that the app's notices still show. When the browser says no, it fills the
//   window. The browser takes Esc for itself in full screen: leaving full screen ends the Pitch.
// - A change to the space (another device, another window) shows at once, at the same Node (samePlace).
import type { FormaPlatform } from '../core/platform';
import { MapScreen } from '../mapscreen';
import type { PitchAsk, PitchRun, ScreenShell } from '../screen/shell';
import type { FormaIndex } from '../note/linkindex';
import { MapStores } from '../store/registry';
import type { StoreView } from '../store/mapstore';
import type { Pan, Rect } from '../space/viewport';
import { listen } from '../ui/listen';
import { PitchBar } from './bar';
import { pitchKey } from './keys';
import { type PitchStep, deskScreen, samePlace, stepUp } from './steps';

/** What a Pitch needs of the app. */
export interface PitchHost {
  /** The element of the tab it is pitched from: the Pitch covers its window, and the keys go back to it. */
  readonly over: HTMLElement;
  readonly platform: Pick<FormaPlatform, 'files' | 'vault' | 'links' | 'notice' | 'icon' | 'isPhone'>;
  readonly index?: FormaIndex;
  onRestyle(f: () => void): () => void;
  /** Every key goes to [press], and to nothing else of the app, until what is returned is called. Left out: they are taken from the window. */
  holdKeys?(press: (e: KeyboardEvent) => void): () => void;
}

/** Px of the screen a step keeps clear of: the path above it, the buttons under it, the sides. */
const CLEAR = { top: 68, bottom: 76, side: 70 };
/** How long a change waits, for the ones that come with it (ms). */
const SETTLE = 60;
const FADE = 160;

/** Pitches what [ask] names; null: there is nothing to show. */
export function openPitch(ask: PitchAsk, host: PitchHost): PitchRun | null {
  const doc = host.over.ownerDocument, win = doc.defaultView!;
  const cleanups: (() => void)[] = [], until = (f: () => void): void => { cleanups.push(f); };
  const layer = doc.createElement('div');
  layer.className = 'forma-pitch';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Pitch');
  layer.tabIndex = -1;
  const map = layer.appendChild(doc.createElement('div'));
  map.className = 'forma-pitch-map';
  // The map takes no press: nothing in it can be picked, moved or opened.
  const cover = layer.appendChild(doc.createElement('div'));
  cover.className = 'forma-pitch-cover';

  let steps: PitchStep[] = [], at = 0, ended = false, timer = 0, dirty = false;

  // ------------------------------------------------------------ the map screen

  const shell: ScreenShell = {
    viewOnly: true,
    staged: ask.tab,
    platform: host.platform,
    index: host.index,
    file: () => ask.file,
    menu: () => {},
    liftBottom: '16px',
    onRestyle: (f) => host.onRestyle(f),
    onFront: () => () => {},
  };
  const screen = new MapScreen(map, shell, new MapStores(host.platform.files, () => {}));

  const plan = (): PitchStep[] => screen.stage.plan(ask.from, deskScreen(layer.clientWidth, layer.clientHeight));

  /** Where [r] of the map goes: as large as planned, in the middle of what the buttons leave free. */
  const placed = (step: PitchStep, r: Rect): Pan => {
    const w = Math.max(1, layer.clientWidth - 2 * CLEAR.side), h = Math.max(1, layer.clientHeight - CLEAR.top - CLEAR.bottom);
    const scale = Math.min(step.scale, w / Math.max(1, r.w), h / Math.max(1, r.h));
    const left = CLEAR.side + (w - r.w * scale) / 2, top = CLEAR.top + (h - r.h * scale) / 2;
    // Of a box shown in parts, only this part.
    map.style.clipPath = step.part ? `inset(${top}px ${layer.clientWidth - left - r.w * scale}px ${layer.clientHeight - top - r.h * scale}px ${left}px)` : '';
    return { scale, tx: left - r.x * scale, ty: top - r.y * scale };
  };

  const show = (i: number, fade: boolean): void => {
    at = i;
    const step = steps[at];
    screen.stage.show(step, (r) => placed(step, r));
    bar.show(step.path.map((id) => screen.stage.name(id)), at, steps.length);
    if (fade && !win.matchMedia('(prefers-reduced-motion: reduce)').matches) map.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease-out' });
  };

  const go = (i: number): void => { if (i >= 0 && i < steps.length && i !== at) show(i, true); };

  /** The steps are worked out again, and the one that is shown stays: the space changed, a picture came in, the window has another size. */
  const again = (): void => {
    timer = 0;
    if (ended) return;
    if (dirty) { dirty = false; screen.stage.refresh(); win.clearTimeout(timer); timer = 0; }
    const was = steps[at], next = plan();
    if (next.length === 0) { end(); return; } // (what was pitched is gone)
    steps = next;
    show(Math.max(0, samePlace(steps, was)), false);
  };
  const soon = (): void => { if (!timer && steps.length > 0) timer = win.setTimeout(again, SETTLE); };

  // ------------------------------------------------------------ the end

  const end = (): void => {
    if (ended) return;
    ended = true;
    win.clearTimeout(timer);
    for (const f of cleanups.splice(0).reverse()) f();
    layer.remove();
    ask.ended();
  };

  const move = { next: () => go(at + 1), back: () => go(at - 1), up: () => go(stepUp(steps, at)), first: () => go(0), end };
  const bar = new PitchBar(doc, layer, { ...move, icon: (el, name) => host.platform.icon(el, name) });

  doc.body.appendChild(layer);
  until(() => { screen.unload(); screen.close(); });
  screen.open();
  void screen.load(ask.file);
  screen.stage.loaded();
  steps = plan();
  if (steps.length === 0) { end(); return null; }
  screen.stage.stale = soon;
  show(0, false);

  // ------------------------------------------------------------ what it listens to

  const follow: StoreView = { settle: () => {}, changed: () => { dirty = true; soon(); }, typing: false };
  ask.store.attach(follow);
  until(() => ask.store.detach(follow));

  const press = (e: KeyboardEvent): void => { const what = pitchKey(e); if (what) move[what](); };
  if (host.holdKeys) until(host.holdKeys(press));
  else {
    const take = (e: KeyboardEvent): void => { e.preventDefault(); e.stopImmediatePropagation(); press(e); };
    win.addEventListener('keydown', take, true);
    until(() => win.removeEventListener('keydown', take, true));
  }
  listen(until, cover, 'click', move.next);
  for (const type of ['contextmenu', 'wheel'] as const) listen(until, layer, type, (e) => e.preventDefault(), { passive: false });
  // (Nothing pressed here is the app's under it.)
  for (const type of ['pointerdown', 'mousedown', 'dblclick'] as const) listen(until, layer, type, (e) => e.stopPropagation());

  let size = `${layer.clientWidth} ${layer.clientHeight}`;
  const sized = new win.ResizeObserver(() => {
    const now = `${layer.clientWidth} ${layer.clientHeight}`;
    if (now === size) return;
    size = now;
    show(at, false); // (at once where it fits, then with the steps for this size)
    soon();
  });
  sized.observe(layer);
  until(() => sized.disconnect());

  const focused = doc.activeElement;
  layer.focus({ preventScroll: true });
  until(() => { if (focused instanceof win.HTMLElement && focused.isConnected) focused.focus({ preventScroll: true }); else host.over.focus({ preventScroll: true }); });

  fullScreen(doc, end, until);
  stayAwake(doc, until);
  return { end, stale: soon };
}

/** The pages that are leaving full screen now: it takes a moment. */
const leaving = new WeakMap<Document, Promise<void>>();

/** The whole page goes full screen, when the browser lets it; [left] runs when full screen is left by another way than the end of the Pitch. */
function fullScreen(doc: Document, left: () => void, until: (f: () => void) => void): void {
  const page = doc.documentElement;
  if (typeof page.requestFullscreen !== 'function') return;
  let over = false, on = false, asked: Promise<void> | null = null;
  const enter = (): void => {
    if (over) return;
    if (doc.fullscreenElement) { on = true; return; } // (it was full screen before: it stays so after)
    asked = page.requestFullscreen().catch(() => {}); // (no: it fills the window)
  };
  until(() => {
    over = true;
    if (!asked) return;
    // (Ended while it was still going full screen: it leaves as soon as it is there.)
    const gone: Promise<void> = asked.then(() => (doc.fullscreenElement === page ? doc.exitFullscreen() : undefined)).catch(() => {})
      .then(() => { if (leaving.get(doc) === gone) leaving.delete(doc); });
    leaving.set(doc, gone);
  });
  listen(until, doc, 'fullscreenchange', () => { if (leaving.has(doc)) return; if (doc.fullscreenElement) on = true; else if (on) left(); });
  // (One that ended just now is still leaving it.)
  const last = leaving.get(doc);
  if (last) void last.then(enter); else enter();
}

/** The screen does not go dark by itself while a Pitch runs, where that can be asked for. */
function stayAwake(doc: Document, until: (f: () => void) => void): void {
  const { wakeLock } = doc.defaultView!.navigator as Partial<Pick<Navigator, 'wakeLock'>>;
  if (!wakeLock) return;
  let lock: WakeLockSentinel | null = null, over = false;
  const ask = (): void => {
    if (doc.visibilityState !== 'visible') return;
    wakeLock.request('screen').then((l) => { if (over) void l.release(); else lock = l; }, () => {});
  };
  until(() => { over = true; void lock?.release().catch(() => {}); });
  listen(until, doc, 'visibilitychange', ask); // (it is taken back whenever the page is hidden)
  ask();
}
