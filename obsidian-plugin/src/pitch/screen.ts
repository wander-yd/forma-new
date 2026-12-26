// A Pitch (docs/design/pitch-mode.md): the space shown full screen, one part after the other, on a layer over the window.
// What the steps are is src/pitch/steps.ts, their order with what was opened src/pitch/playlist.ts, a file on the screen
// src/pitch/space.ts; this file says which step is shown and what a press does, and ends it all.
//
// - One by one (a button, kept on this device): going on brings the items of a step one at a press, in places they already
//   have; going back, up or along a link shows a step whole.
// - The keys: every one of them is held while it runs (ScreenShell.holdKeys, or the window's own), pitch/keys.ts.
// - A press on a number, a door, a link, a video, a note's mark or a PDF opens it (screen/stage.ts under); anywhere else it
//   is the next step. What is in a fold or behind a door comes as steps of its own; the map itself never folds or opens.
// - Full screen is asked for the whole page, so that the app's notices still show. When the browser says no, it fills the
//   window. The browser takes Esc for itself in full screen: leaving full screen ends the Pitch.
// - A phone: it fills the app's window and full screen is not asked for (the Android app's web view leaves it the moment it
//   is there, which would end the Pitch), the back button ends it (PitchHost.catchBack), the path is pressed to go up, a
//   swipe turns the page and a press beside everything does nothing.
// - A change to the space (another device, another window) shows at once, at the same Node (samePlace).
import type { BookShelf } from '../books/shelf';
import type { FormaPlatform } from '../core/platform';
import type { PdfService } from '../attach/pdfreads';
import type { DaywheelMaker } from '../planner/platform';
import type { PitchAsk, PitchRun, PitchedDoor } from '../screen/shell';
import type { FormaIndex } from '../note/linkindex';
import { doorOf } from '../doorkey';
import { fileLabel } from '../door';
import { listen } from '../ui/listen';
import { PitchBar } from './bar';
import { pitchKey } from './keys';
import { Playlist } from './playlist';
import { PitchedSpace } from './space';

/** What a Pitch needs of the app. */
export interface PitchHost {
  /** The element of the tab it is pitched from: the Pitch covers its window, and the keys go back to it. */
  readonly over: HTMLElement;
  readonly platform: Pick<FormaPlatform, 'files' | 'vault' | 'links' | 'notice' | 'icon' | 'isPhone'>;
  readonly index?: FormaIndex;
  /** The pages of PDFs, and the Daywheel of a box; left out: a card, and a plain Node. */
  readonly pdfs?: PdfService;
  /** The covers and percents of books. */
  readonly books?: BookShelf;
  /** Excel and CSV files show their sheets; left out: cards. */
  readonly sheets?: boolean;
  readonly daywheel?: DaywheelMaker;
  onRestyle(f: () => void): () => void;
  /** Every key goes to [press], and to nothing else of the app, until what is returned is called. Left out: they are taken from the window. */
  holdKeys?(press: (e: KeyboardEvent) => void): () => void;
  /** The back button of a phone calls [back], and does nothing else, until what is returned is called. */
  catchBack?(back: () => void): () => void;
  /** A look-only space's (ScreenShell.take): the file of a video or sound may not be here yet; [then] plays it once it is. */
  take?(path: string, then?: () => void): boolean;
  /** What is said of a door whose file cannot be read; left out: that it cannot be found. */
  readonly missing?: string;
}

/** Do the items of a step come one by one? Kept on this device ('1'). */
const ONE_BY_ONE = 'forma-pitch-one-by-one';

/** How long a change waits, for the ones that come with it (ms). */
const SETTLE = 60;

/** Pitches what [ask] names; null: there is nothing to show. */
export function openPitch(ask: PitchAsk, host: PitchHost): PitchRun | null {
  const doc = host.over.ownerDocument, win = doc.defaultView!, { notice } = host.platform;
  const cleanups: (() => void)[] = [], until = (f: () => void): void => { cleanups.push(f); };
  const layer = doc.createElement('div');
  layer.className = 'forma-pitch';
  if (host.over.closest('.forma-dialog')) layer.classList.add('over-dialog'); // (Preview: it is pitched from a dialog)
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Pitch');
  layer.tabIndex = -1;
  const phone = host.platform.isPhone;
  if (phone) {
    layer.classList.add('is-phone');
    layer.dataset.ignoreSwipe = 'true'; // (Obsidian's swipes to its sidebars)
  }

  let list: Playlist<PitchedSpace> | null = null, at = 0, ended = false, timer = 0, seen: PitchedSpace | null = null;
  /** How many items of the step are on the screen, and do they come one by one? */
  let got = 0, one = ask.tab.kept.get(ONE_BY_ONE) === '1';
  /** The files behind doors that are on the layer. */
  const behind = new Map<PitchedSpace, PitchedDoor>();

  // ------------------------------------------------------------ the steps

  /** How many items step [i] has, and how many of them it starts with when it is gone on to. */
  const all = (i: number): number => list!.list[i].step.items.length;
  const first = (i: number): number => (one ? Math.min(1, all(i)) : all(i));

  /** Shows step [i] with [items] of its items; left out: all of them, as going back does. */
  const show = (i: number, fade: boolean, items = all(i)): void => {
    at = i;
    got = items;
    const { run, step } = list!.list[at];
    if (seen !== run.source) seen?.hide();
    seen = run.source;
    seen.show(step, got, fade);
    bar.show(list!.path(at).map(({ source, id }) => source.stage.name(id)), at, list!.list.length, one, got < all(at));
  };

  const go = (i: number, items?: number): void => { if (list && i >= 0 && i < list.list.length && i !== at) show(i, true, items); };

  /** A press led to step [to]: ‹ there comes back to this one. [whole]: all of it at once (a link: what it leads to is there). */
  const jump = (to: number, whole = false): void => {
    if (to === at && whole && got < all(at)) show(at, false); // (what it leads to is in this step, still to come)
    if (to < 0 || to === at) return;
    list!.jumped(at, to);
    go(to, whole ? undefined : first(to));
  };

  /** The steps are worked out again, and the one that is shown stays: the space changed, a picture came in, the window has another size. */
  const again = (): void => {
    timer = 0;
    if (ended || !list) return;
    const was = list.list[at], whole = got >= all(at);
    list.refresh();
    win.clearTimeout(timer); // (reading the space again says that it changed)
    timer = 0;
    if (list.list.length === 0) { end(); return; } // (what was pitched is gone)
    // (At the same step as many stay as were there; a whole one stays whole.)
    const i = list.same(was), now = list.list[i], here = now.run === was.run && now.step.at === was.step.at && now.step.turn === was.step.turn;
    show(i, false, here && !whole ? Math.min(got, all(i)) : all(i));
  };
  const soon = (): void => { if (!timer && !ended && list) timer = win.setTimeout(again, SETTLE); };

  // ------------------------------------------------------------ what a press opens

  const openFold = (id: string): void => {
    const was = list!.list[at], to = list!.openFold(at, id);
    at = list!.same(was);
    jump(to);
  };

  const openDoor = async (id: string): Promise<void> => {
    const steps = list!, was = steps.list[at], before = got, known = steps.opened(at, id, 'door');
    if (known >= 0) { jump(known); return; }
    const from = was.run.source, door = doorOf(from.stage.topic(id));
    if (!door) return;
    const read = await ask.through(door, from.space.file.path, soon);
    // (Gone on, or pressed twice, while it was read: an old press.)
    const now = ended ? undefined : steps.list[at];
    if (!read || !now || now.run !== was.run || now.step.at !== was.step.at || now.step.turn !== was.step.turn || got !== before || steps.opened(at, id, 'door') >= 0) {
      read?.release();
      if (!read && !ended) notice(host.missing ?? `Forma: cannot find ${fileLabel(door.file)}`);
      return;
    }
    const space = made(read);
    behind.set(space, read);
    const to = steps.openDoor(at, id, space);
    if (to < 0) { gone(space); return; }
    jump(to);
  };

  const openLink = (from: PitchedSpace, href: string, owner?: string, note = false): void => {
    const to = from.stage.aim(href, owner, note), steps = list!;
    if (to === null) { notice('Other notes do not open during a Pitch'); return; }
    if ('web' in to) { win.open(to.web, '_blank', 'noopener,noreferrer'); return; }
    if (to.here === null) { notice('Forma: cannot find that note'); return; }
    const way = from.stage.wayTo(to.here), was = steps.list[at];
    const there = steps.reach(at, way.at, way.folds);
    at = steps.same(was);
    if (there < 0) notice('That is not in this Pitch'); else jump(there, true);
  };

  const press = (space: PitchedSpace, e: MouseEvent): void => {
    const { stage } = space;
    if (stage.reading) { stage.closeNote(); return; }
    const hit = space.hit(e);
    if (!hit) { if (!phone) move.next(); return; }
    if (hit.do === 'fold') openFold(hit.id);
    else if (hit.do === 'later') jump(list!.find(at, hit.id));
    else if (hit.do === 'door') void openDoor(hit.id);
    else if (hit.do === 'link') openLink(space, hit.href, hit.from);
    else if (hit.do === 'play') stage.play(hit.card);
    else if (hit.do === 'note') stage.openNote(hit.id);
    else if (hit.do === 'page') stage.pickPage(hit.id, hit.el);
  };

  const made = (space: PitchAsk | PitchedDoor, from?: string): PitchedSpace => {
    const one: PitchedSpace = new PitchedSpace(layer, space, host, { stale: soon, press: (e) => press(one, e), link: (href, owner, note) => openLink(one, href, owner, note), turn: (by) => (by > 0 ? move.next() : move.back()) }, from);
    return one;
  };
  /** The file behind a door goes: the door is not there any more, or there is nothing in it. */
  const gone = (space: PitchedSpace): void => {
    if (seen === space) seen = null;
    space.close();
    behind.get(space)?.release();
    behind.delete(space);
  };

  // ------------------------------------------------------------ the end

  const end = (): void => {
    if (ended) return;
    ended = true;
    win.clearTimeout(timer);
    for (const f of cleanups.splice(0).reverse()) f();
    layer.remove();
    ask.ended();
  };

  const move = {
    next: () => {
      if (got < all(at)) show(at, false, got + 1);
      else if (at + 1 < list!.list.length) go(at + 1, first(at + 1));
    },
    back: () => go(list!.back(at)),
    // (At the top there is nowhere to go, and nothing is forgotten: a phone's title is easily pressed.)
    up: () => { const to = list!.up(at); if (to >= 0) { list!.forget(); go(to); } },
    first: () => { list!.forget(); if (at !== 0 || got !== first(0)) show(0, true, first(0)); },
    end,
  };
  const oneByOne = (): void => {
    one = !one;
    ask.tab.kept.set(ONE_BY_ONE, one ? '1' : '0');
    show(at, false, first(at));
  };
  const bar = new PitchBar(doc, layer, { ...move, one: oneByOne, icon: (el, name) => host.platform.icon(el, name) }, phone);

  doc.body.appendChild(layer);
  const main = made(ask, ask.from);
  until(() => main.close());
  until(() => { for (const space of [...behind.keys()]) gone(space); });
  list = new Playlist(main, gone);
  if (list.list.length === 0) { end(); return null; }
  show(0, false, first(0));

  // ------------------------------------------------------------ what it listens to

  // (Before the keys are held: what it puts in the app is under them.)
  if (host.catchBack) until(host.catchBack(end));

  const key = (e: KeyboardEvent): void => { const what = pitchKey(e); if (what) move[what](); };
  if (host.holdKeys) until(host.holdKeys(key));
  else {
    const take = (e: KeyboardEvent): void => { e.preventDefault(); e.stopImmediatePropagation(); key(e); };
    win.addEventListener('keydown', take, true);
    until(() => win.removeEventListener('keydown', take, true));
  }
  for (const type of ['contextmenu', 'wheel'] as const) listen(until, layer, type, (e) => e.preventDefault(), { passive: false });
  // (Nothing pressed here is the app's under it.)
  for (const type of ['pointerdown', 'mousedown', 'dblclick'] as const) listen(until, layer, type, (e) => e.stopPropagation());

  let size = `${layer.clientWidth} ${layer.clientHeight}`;
  const sized = new win.ResizeObserver(() => {
    const now = `${layer.clientWidth} ${layer.clientHeight}`;
    if (now === size) return;
    size = now;
    show(at, false, got); // (at once where it fits, then with the steps for this size)
    soon();
  });
  sized.observe(layer);
  until(() => sized.disconnect());

  const focused = doc.activeElement;
  layer.focus({ preventScroll: true });
  until(() => { if (focused instanceof win.HTMLElement && focused.isConnected) focused.focus({ preventScroll: true }); else host.over.focus({ preventScroll: true }); });
  // A player or a box that was pressed does not keep the keys: → is the next step, not further in the video.
  listen(until, layer, 'focusin', (e) => { if (e.target !== layer && !ended) layer.focus({ preventScroll: true }); });

  if (!phone) fullScreen(doc, layer, end, until);
  stayAwake(doc, until);
  return { end, stale: soon };
}

/** The pages that are leaving full screen now: it takes a moment. */
const leaving = new WeakMap<Document, Promise<void>>();

/**
 * The whole page goes full screen, when the browser lets it; [left] runs when full screen is left by another way than the
 * end of the Pitch. A video in [layer] has a full screen of its own: leaving that goes on with the Pitch.
 */
function fullScreen(doc: Document, layer: HTMLElement, left: () => void, until: (f: () => void) => void): void {
  const page = doc.documentElement;
  if (typeof page.requestFullscreen !== 'function') return;
  let over = false, on = false, video = false, asked: Promise<void> | null = null;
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
  listen(until, doc, 'fullscreenchange', () => {
    if (leaving.has(doc)) return;
    const now = doc.fullscreenElement, was = video;
    video = !!now && layer.contains(now);
    if (video) return;
    if (now) on = true;
    // (Esc in a video's leaves the page's too: it goes back there, when the browser lets it.)
    else if (was) { on = false; enter(); }
    else if (on) left();
  });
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
