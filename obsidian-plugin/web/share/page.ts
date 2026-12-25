// The page a friend sees on opening a link (docs/design/share-link.md §9.4): it reads the share with the key of the link
// (share/receive.ts), shows it on the same map screen, look only (ScreenShell.viewOnly), and looks now and then whether
// the owner sent a newer version or stopped sharing. It keeps nothing on the friend's device and sends nothing but the
// questions for the sealed bytes. No folder, no saving: what the web version (web/shell.ts) does with files is not here.

import { MapScreen } from '../../src/mapscreen';
import { installDomHelpers } from '../../src/planner/dom';
import type { ScreenShell, ShownFile } from '../../src/screen/shell';
import { lookAgain, readShared } from '../../src/share/receive';
import { ShareError, type Wire } from '../../src/share/wire';
import type { TabView } from '../../src/space/viewmemory';
import { MapStores } from '../../src/store/registry';
import { closeDialogs } from '../../src/ui/dialog';
import { isPhoneScreen, visibleHeight } from '../device';
import { setIcon } from '../icons';
import { pressed } from '../keys';
import { Layers } from '../layers';
import { showMenu } from '../menu';
import { platformOf, type Opened, type ShownSpace } from '../../src/share/shown';
import { openSpace } from './space';
import { dayOf, linkIn, messageOf, type Trouble } from './words';

/** How often the server is asked for a newer version while the page is shown (ms). The free plan has 100,000 requests a day. */
export const CHECK_MS = 60_000;

/** The server this page came from, asked with the browser's own fetch. It only ever reads. */
export const fetchWire = (origin: string): Wire => async (method, path) => {
  const r = await fetch(`${origin}/${path}`, { method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  return { status: r.status, bytes: new Uint8Array(await r.arrayBuffer()) };
};

/** Where the friend is looking: the one branch shown alone (null: all), and how far it is moved and zoomed. */
interface Looking { branch: string | null; view: TabView | null }

const troubleOf = (e: unknown): Trouble => {
  if (e instanceof ShareError) return e.why;
  console.error(e);
  return 'server';
};

interface Shown { screen: MapScreen; space: ShownSpace; over: MutationObserver }

/** What lies over the whole map, each with the button that closes it: on a phone Back presses it, and the link stays. */
const OVER = [
  { id: 'picture', open: '.fn-pview', close: '.fn-pview-x' },
  { id: 'dialog', open: '.forma-dialog', close: '.modal-close-button' },
] as const;

export class FriendPage {
  private readonly doc: Document;
  private readonly win: Window;
  private readonly head: HTMLElement;
  private readonly title: HTMLElement;
  private readonly date: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly layers: Layers;
  private readonly front = new Set<() => void>();
  private readonly restyle = new Set<() => void>();
  /** Where the friend was looking: kept while the page is open, so a newer version shows the same place. */
  private readonly places = new Map<string, string>();
  private wire: Wire;
  private link: { id: string; key: Uint8Array } | null = null;
  private shown: Shown | null = null;
  private closeMenu: (() => void) | null = null;
  private newer: HTMLElement | null = null;
  private toast: HTMLElement | null = null;
  private toastTimer = 0;
  private timer = 0;
  /** The version on the screen; 0: none. */
  private version = 0;
  /** A version is being read. */
  private busy = false;
  private asking = false;

  constructor(private readonly root: HTMLElement, options: { wire?: Wire } = {}) {
    installDomHelpers();
    this.doc = root.ownerDocument;
    this.win = this.doc.defaultView ?? window;
    this.wire = options.wire ?? fetchWire(this.win.location.origin);
    this.layers = new Layers(this.win.history);
    root.classList.add('fw-app', 'fs-app');
    const el = (cls: string, parent: HTMLElement): HTMLElement => parent.createDiv({ cls });
    this.head = el('fs-head fs-chrome', root);
    this.title = el('fs-title', this.head);
    this.date = el('fs-date', this.head);
    this.stage = el('fs-stage', root);
    this.head.hidden = true;
  }

  async start(): Promise<void> {
    const link = linkIn(this.win.location.href);
    this.listen();
    if (typeof link === 'string') { this.say(link); return; }
    this.link = link;
    await this.open();
  }

  private listen(): void {
    const { win, doc, root } = this;
    // The keyboard being up (the search box on a phone) leaves less page: the app is as high as what shows.
    const fit = (): void => { root.style.setProperty('--fw-vh', `${visibleHeight(win.visualViewport, win.innerHeight)}px`); };
    fit();
    win.visualViewport?.addEventListener('resize', fit);
    win.addEventListener('popstate', () => this.layers.popped());
    // Another link pasted over this one changes only what is after #: the page starts again with it.
    win.addEventListener('hashchange', () => win.location.reload());
    win.addEventListener('keydown', (e) => this.onKey(e), true);
    // A phone holds back the timers of a page in the background, so it is asked on the way back too.
    const back = (): void => { if (doc.visibilityState !== 'visible') return; for (const f of [...this.front]) f(); void this.check(); };
    doc.addEventListener('visibilitychange', back);
    win.addEventListener('focus', back);
    win.addEventListener('online', back);
    win.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { for (const f of [...this.restyle]) f(); });
    this.timer = win.setInterval(() => void this.check(), CHECK_MS);
  }

  // ------------------------------------------------------------ reading

  /** The version there is now, with its pictures. Read again when another one comes while it is read. */
  private async read(progress?: (done: number, of: number) => void): Promise<Opened> {
    const { id, key } = this.link!;
    for (let tries = 0; ; tries++) {
      try {
        return await openSpace(await readShared(this.wire, id, key), progress);
      } catch (e) {
        if (!(e instanceof ShareError) || e.why !== 'newer' || tries >= 3) throw e;
      }
    }
  }

  private async open(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const waiting = this.say(null);
    try {
      await this.show(await this.read((done, of) => { if (of > 0) waiting.textContent = `Opening… ${done} of ${of} pictures`; }));
    } catch (e) {
      this.close();
      this.say(troubleOf(e));
    } finally {
      this.busy = false;
    }
  }

  // ------------------------------------------------------------ on the screen

  /** Takes the space off the page: nothing of it stays, not the pictures and not an open menu. */
  private close(): void {
    const s = this.shown;
    this.shown = null;
    this.version = 0;
    this.newer?.remove();
    this.newer = null;
    // The menu and the dialogs (Search lists the words of the space) are not inside the map: closed by name, while it is there.
    this.closeMenu?.();
    this.closeMenu = null;
    closeDialogs(this.doc);
    this.toast?.classList.remove('is-shown');
    if (s) { s.over.disconnect(); s.screen.unload(); s.screen.close(); s.space.close(); }
    for (const id of ['page', ...OVER.map((o) => o.id)]) this.layers.closed(id);
    this.stage.replaceChildren();
    this.head.hidden = true;
    this.doc.title = 'Forma';
  }

  /** Shows [opened] in place of what is there; [at]: where the friend was looking. */
  private async show(opened: Opened, at?: Looking): Promise<void> {
    this.close();
    const win = this.win;
    const space = platformOf(opened, (bytes, type) => URL.createObjectURL(new Blob([bytes.slice()], { type })), (url) => URL.revokeObjectURL(url));
    const file: ShownFile = { path: opened.path, name: opened.path, extension: 'forma' };
    const phone = isPhoneScreen(win.matchMedia('(pointer: coarse)').matches, win.innerWidth, win.innerHeight);
    this.root.classList.toggle('fw-phone', phone);
    const shell: ScreenShell = {
      viewOnly: true,
      platform: { files: space.files, vault: space.vault, links: space.links, notice: (m, ms) => this.notice(m, ms), icon: setIcon, isPhone: phone },
      file: () => file,
      menu: (items, at, hidden) => { this.closeMenu = showMenu(this.doc, items, at, hidden); },
      liftBottom: '16px',
      onRestyle: (f) => { this.restyle.add(f); return () => { this.restyle.delete(f); }; },
      onFront: (f) => { this.front.add(f); return () => { this.front.delete(f); }; },
      pageChanged: (open) => { if (phone) { if (open) this.layers.open('page', () => this.shown?.screen.closePage()); else this.layers.closed('page'); } },
      memory: { get: (k) => this.places.get(k) ?? null, set: (k, v) => { this.places.set(k, v); } },
    };
    this.title.textContent = opened.title;
    this.date.textContent = dayOf(opened.sent);
    this.doc.title = opened.title;
    this.head.hidden = false;
    const el = this.stage.createDiv({ cls: 'fw-screen fw-has-map' });
    const screen = new MapScreen(el, shell, new MapStores(space.files, (_path, message) => this.notice(message)));
    this.shown = { screen, space, over: this.watchOver(el, phone) };
    screen.open();
    if (at) {
      screen.restoreFocus(at.branch, false);
      // (The path is made of the title, which the owner may have changed: the place is the same one.)
      if (at.view) screen.place.restore({ ...at.view, path: file.path });
    }
    await screen.load(file);
    this.version = opened.version;
  }

  /** Tells the Back gesture of a phone what has been laid over the map (in [screen] or on the page), and what has gone. */
  private watchOver(screen: HTMLElement, phone: boolean): MutationObserver {
    const look = new MutationObserver(() => {
      for (const o of OVER) {
        const top = Array.from(this.doc.querySelectorAll<HTMLElement>(o.open)).pop();
        if (top && phone) this.layers.open(o.id, () => Array.from(this.doc.querySelectorAll<HTMLElement>(`${o.open} ${o.close}`)).pop()?.click());
        else if (!top) this.layers.closed(o.id);
      }
    });
    look.observe(screen, { childList: true });
    look.observe(this.doc.body, { childList: true });
    return look;
  }

  /** A message in place of the space; null: it is being opened (the returned element says how far it is). */
  private say(why: Trouble | null): HTMLElement {
    this.close();
    const box = this.stage.createDiv({ cls: 'fs-message fs-chrome' });
    box.setAttribute('role', 'status');
    if (why === null) return box.createDiv({ cls: 'fs-words', text: 'Opening…' });
    const m = messageOf(why);
    box.createDiv({ cls: 'fs-heading', text: m.head });
    const words = box.createDiv({ cls: 'fs-words', text: m.words });
    if (m.button) {
      const b = box.createEl('button', { cls: 'fw-btn fs-button', text: m.button });
      b.type = 'button';
      b.addEventListener('click', () => { if (m.button === 'Reload') this.win.location.reload(); else void this.open(); });
    }
    return words;
  }

  notice(message: string, ms = 4000): void {
    this.toast ??= this.root.createDiv({ cls: 'fw-toast' });
    this.toast.setAttribute('role', 'status');
    this.toast.textContent = message;
    this.toast.classList.add('is-shown');
    this.win.clearTimeout(this.toastTimer);
    this.toastTimer = this.win.setTimeout(() => this.toast?.classList.remove('is-shown'), ms);
  }

  // ------------------------------------------------------------ what the owner did since

  /** Asks for a few bytes: is there another version, or has sharing stopped? A stopped one is taken off the page. */
  async check(): Promise<void> {
    const version = this.version;
    if (!version || !this.link || this.busy || this.asking || this.doc.visibilityState !== 'visible') return;
    this.asking = true;
    try {
      const now = await lookAgain(this.wire, this.link.id, version);
      if (version !== this.version || this.busy) return;
      if (now === 'gone') this.say('gone');
      else if (now === 'newer') this.offerNewer();
    } catch { /* no network just now: the next look */ } finally {
      this.asking = false;
    }
  }

  /** The space stays as it is until the friend asks: it must not jump away while it is read. */
  private offerNewer(): void {
    if (this.newer) return;
    const bar = this.root.createDiv({ cls: 'fs-newer fs-chrome' });
    bar.setAttribute('role', 'status');
    bar.createSpan({ text: 'There is a newer version' });
    const b = bar.createEl('button', { text: 'Show' });
    b.type = 'button';
    b.addEventListener('click', () => void this.showNewer(b));
    this.newer = bar;
  }

  private async showNewer(button: HTMLButtonElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    button.textContent = 'Loading…';
    try {
      const opened = await this.read();
      const screen = this.shown?.screen;
      await this.show(opened, screen && { branch: screen.focus, view: screen.place.view() });
    } catch (e) {
      const why = troubleOf(e);
      if (why === 'gone' || why === 'old-forma' || why === 'broken') this.say(why);
      else { button.textContent = 'Show'; this.notice(messageOf(why).head); } // (what is on the screen stays)
    } finally {
      this.busy = false;
    }
  }

  private onKey(e: KeyboardEvent): void {
    const screen = this.shown?.screen;
    if (!screen || (e.target as Element | null)?.closest?.('.fs-chrome')) return;
    for (const k of screen.keys) {
      if (!pressed(e, k)) continue;
      if (k.run(e) === false) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
  }
}
