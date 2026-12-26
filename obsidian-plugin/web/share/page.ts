// The page a friend sees on opening a link (docs/design/share-link.md §9.4): it reads the share with the key of the link
// (share/receive.ts), shows it on the same map screen, look only (ScreenShell.viewOnly), and looks now and then whether
// the owner sent a newer version or stopped sharing. It keeps nothing on the friend's device and sends nothing but the
// questions for the sealed bytes. No folder, no saving: what the web version (web/shell.ts) does with files is not here.
// A file card's file is fetched when it is pressed (a video or sound then plays, and every file can be saved), and a
// door whose file was sent along is gone through, with a button back (S6).

import { MapScreen } from '../../src/mapscreen';
import { openPitch } from '../../src/pitch/screen';
import { installDomHelpers } from '../../src/planner/dom';
import type { PitchAsk, PitchRun, ScreenShell, ShownFile } from '../../src/screen/shell';
import { formatSize } from '../../src/attach/store';
import { lookAgain, readShared, type SharedSpace } from '../../src/share/receive';
import { ShareError, type Wire } from '../../src/share/wire';
import type { TabView } from '../../src/space/viewmemory';
import { MapStores } from '../../src/store/registry';
import { closeDialogs } from '../../src/ui/dialog';
import { NOT_SHARED } from '../../src/viewonly';
import { provideDiagrams } from '../../src/note/diagram';
import { scriptDiagrams } from '../diagrams';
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

/** Where the friend is looking: the map (and those gone through to it), the one branch shown alone (null: all), and how far it is moved and zoomed. */
interface Looking { path: string; trail: string[]; branch: string | null; view: TabView | null }

const troubleOf = (e: unknown): Trouble => {
  if (e instanceof ShareError) return e.why;
  console.error(e);
  return 'server';
};

/** A version as it was read: [from] fetches its files. */
interface Read { opened: Opened; from: SharedSpace }

const mapAt = (path: string): ShownFile => ({ path, name: path, extension: 'forma' });

interface Shown extends Read { screen: MapScreen; space: ShownSpace; over: MutationObserver; file: ShownFile; trail: string[] }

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
  private readonly pitch: HTMLButtonElement;
  private readonly stage: HTMLElement;
  private readonly layers: Layers;
  private readonly front = new Set<() => void>();
  private readonly restyle = new Set<() => void>();
  /** Where the friend was looking: kept while the page is open, so a newer version shows the same place. */
  private readonly places = new Map<string, string>();
  private wire: Wire;
  private link: { id: string; key: Uint8Array; pitch?: true } | null = null;
  /** A link that opens as a Pitch has done so: once, not again for a newer version. */
  private opened = false;
  /** A Pitch covers the page: it has the keys. */
  private pitching = false;
  private shown: Shown | null = null;
  private readonly up: HTMLButtonElement;
  /** The line of a file that was asked for: how far it is, then Save. */
  private fileBar: HTMLElement | null = null;
  /** The space that a file is being fetched for; what was asked for an older one counts no more. */
  private fetching: Shown | null = null;
  /** The addresses made for saving files. */
  /** The address under which each fetched file is saved, one for each however often it is pressed. */
  private readonly saves = new Map<string, string>();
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
    // (From the root of the site: the page's own address is /s/<id>.)
    provideDiagrams(scriptDiagrams('/diagrams.js', this.doc));
    this.win = this.doc.defaultView ?? window;
    this.wire = options.wire ?? fetchWire(this.win.location.origin);
    this.layers = new Layers(this.win.history);
    root.classList.add('fw-app', 'fs-app');
    const el = (cls: string, parent: HTMLElement): HTMLElement => parent.createDiv({ cls });
    this.head = el('fs-head fs-chrome', root);
    this.up = this.head.createEl('button', { cls: 'fs-back' });
    this.up.type = 'button';
    this.up.hidden = true;
    this.up.addEventListener('click', () => void this.back());
    this.title = el('fs-title', this.head);
    this.date = el('fs-date', this.head);
    this.pitch = this.head.createEl('button', { cls: 'fs-pitch', text: 'Pitch' });
    this.pitch.type = 'button';
    // (It does not keep the keys: Space after the Pitch would start another.)
    this.pitch.addEventListener('mousedown', (e) => e.preventDefault());
    this.pitch.addEventListener('click', () => this.shown?.screen.pitch.open());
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
  private async read(progress?: (done: number, of: number) => void): Promise<Read> {
    const { id, key } = this.link!;
    for (let tries = 0; ; tries++) {
      try {
        const from = await readShared(this.wire, id, key);
        return { from, opened: await openSpace(from, progress) };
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
      if (this.link!.pitch && !this.opened) this.shown?.screen.pitch.open();
      this.opened = true;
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
    this.dropFileBar();
    for (const url of this.saves.values()) URL.revokeObjectURL(url);
    this.saves.clear();
    for (let i = 1; i <= (s?.trail.length ?? 0); i++) this.layers.closed(`door${i}`);
    this.up.hidden = true;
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

  /** Shows [read] in place of what is there; [at]: where the friend was looking. */
  private async show(read: Read, at?: Looking): Promise<void> {
    this.close();
    const win = this.win, { opened } = read;
    const space = platformOf(opened, (bytes, type) => URL.createObjectURL(new Blob([bytes.slice()], { type })), (url) => URL.revokeObjectURL(url), (path) => this.go(path));
    // (The map the friend was on may not be sent any more: the first one then.)
    const stays = at !== undefined && opened.titles.has(at.path);
    const trail = stays ? at.trail.filter((p) => opened.titles.has(p)) : [];
    const file = mapAt(stays ? at.path : opened.path);
    const phone = isPhoneScreen(win.matchMedia('(pointer: coarse)').matches, win.innerWidth, win.innerHeight);
    this.root.classList.toggle('fw-phone', phone);
    const shell: ScreenShell = {
      viewOnly: true,
      platform: { files: space.files, vault: space.vault, links: space.links, notice: (m, ms) => this.notice(m, ms), icon: setIcon, isPhone: phone },
      file: () => this.shown?.file ?? file,
      take: (path, then) => this.take(path, then),
      pitch: (ask) => this.startPitch(ask, el, shell, phone),
      back: () => this.back(),
      menu: (items, at, hidden) => { this.closeMenu = showMenu(this.doc, items, at, hidden); },
      liftBottom: '16px',
      onRestyle: (f) => { this.restyle.add(f); return () => { this.restyle.delete(f); }; },
      onFront: (f) => { this.front.add(f); return () => { this.front.delete(f); }; },
      pageChanged: (open) => { if (phone) { if (open) this.layers.open('page', () => this.shown?.screen.closePage()); else this.layers.closed('page'); } },
      memory: { get: (k) => this.places.get(k) ?? null, set: (k, v) => { this.places.set(k, v); } },
    };
    this.date.textContent = dayOf(opened.sent);
    this.head.hidden = false;
    const el = this.stage.createDiv({ cls: 'fw-screen fw-has-map' });
    const screen = new MapScreen(el, shell, new MapStores(space.files, (_path, message) => this.notice(message)));
    this.shown = { ...read, screen, space, over: this.watchOver(el, phone), file, trail };
    this.named();
    screen.open();
    if (at) {
      screen.restoreFocus(at.branch, false);
      // (The path is made of the title, which the owner may have changed: the place is the same one.)
      if (at.view) screen.place.restore({ ...at.view, path: file.path });
    }
    await screen.load(file);
    this.version = opened.version;
  }

  // ------------------------------------------------------------ Pitch

  /** A Pitch of what is on the page (pitch-mode.md section 8): the whole space, part by part, over everything but a notice. */
  private startPitch(ask: PitchAsk, over: HTMLElement, shell: ScreenShell, phone: boolean): PitchRun | null {
    const shown = (on: boolean): void => { this.pitching = on; this.root.classList.toggle('is-pitching', on); };
    this.closeMenu?.();
    shown(true); // (before: a Pitch with nothing to show ends at once)
    return openPitch({ ...ask, ended: () => { shown(false); ask.ended(); } }, {
      over, platform: shell.platform, onRestyle: (f) => shell.onRestyle(f), missing: NOT_SHARED,
      // (Back ends the Pitch, and the link stays.)
      catchBack: phone ? (back) => { this.layers.open('pitch', back); return () => this.layers.closed('pitch'); } : undefined,
      take: (path, then) => this.take(path, then, true),
    });
  }

  // ------------------------------------------------------------ through a door, and back

  /** The head says which map is shown, and offers the way back when a door led to it. */
  private named(): void {
    const s = this.shown;
    if (!s) return;
    const title = s.opened.titles.get(s.file.path) ?? s.opened.title, before = s.trail[s.trail.length - 1];
    this.title.textContent = title;
    this.doc.title = title;
    this.up.hidden = before === undefined;
    if (before !== undefined) this.up.textContent = `‹ ${s.opened.titles.get(before) ?? ''}`;
    // (A phone's Back goes back through the doors before it leaves the link.)
    if (this.root.classList.contains('fw-phone')) for (let i = 1; i <= s.trail.length; i++) this.layers.open(`door${i}`, () => void this.back());
  }

  private turn(path: string): void {
    const s = this.shown!;
    this.closeMenu?.();
    this.closeMenu = null;
    closeDialogs(this.doc);
    s.screen.closePage();
    s.file = mapAt(path);
    this.named();
    void s.screen.load(s.file);
  }

  private go(path: string): void {
    const s = this.shown;
    if (!s || s.file.path === path) return;
    s.trail.push(s.file.path);
    this.turn(path);
  }

  private back(): boolean {
    const s = this.shown, before = s?.trail.pop();
    if (!s || before === undefined) return false;
    this.layers.closed(`door${s.trail.length + 1}`);
    this.turn(before);
    return true;
  }

  // ------------------------------------------------------------ a file

  /** [quiet]: a Pitch is playing it: how far it is shows, but not the line that offers to save it. */
  private take(path: string, then?: () => void, quiet = false): boolean {
    const s = this.shown, got = s?.opened.files.get(path);
    if (!s || !got || !s.opened.cards.has(path)) return false;
    if (got.bytes) {
      if (!quiet) this.offerSave(path, got.bytes);
      then?.();
    } else void this.fetchFile(path, then, quiet);
    return true;
  }

  private async fetchFile(path: string, then?: () => void, quiet = false): Promise<void> {
    const s = this.shown!, got = s.opened.files.get(path)!;
    if (this.fetching === s) { this.notice('One file at a time: wait for the other one.'); return; }
    this.fetching = s;
    const words = this.newFileBar(quiet), say = (part: string): void => { words.textContent = `Downloading ${path}… ${part}`; };
    say(formatSize(got.size));
    try {
      const bytes = await s.from.file(path, (done, of) => { if (of > 1) say(`${Math.floor((done / of) * 100)}%`); });
      if (this.shown !== s) return; // (another version took its place)
      if (!bytes) { this.dropFileBar(); this.notice('Not shared'); return; }
      got.bytes = bytes;
      if (quiet) this.dropFileBar(); else this.offerSave(path, bytes);
      then?.();
    } catch (e) {
      if (this.shown !== s) return;
      this.dropFileBar();
      const why = troubleOf(e);
      if (why === 'gone' || why === 'broken') this.say(why);
      // (The Show line waits under a Pitch.)
      else if (why === 'newer') { this.offerNewer(); this.notice(this.pitching ? 'This changed. End the Pitch, then press Show.' : 'This changed. Press Show first.'); }
      else this.notice(messageOf(why).head);
    } finally {
      if (this.fetching === s) this.fetching = null;
    }
  }

  private dropFileBar(): void { this.fileBar?.remove(); this.fileBar = null; }

  /** [playing]: of a file that a Pitch waits for; any other line is put aside while a Pitch runs (share.css). */
  private newFileBar(playing = false): HTMLElement {
    this.dropFileBar();
    const bar = this.fileBar = this.root.createDiv({ cls: playing ? 'fs-file fs-chrome is-playing' : 'fs-file fs-chrome' });
    bar.setAttribute('role', 'status');
    return bar.createSpan();
  }

  /** The file is here: the friend keeps it with a press of their own (a browser may refuse a download that no press asked for). */
  private offerSave(path: string, bytes: Uint8Array): void {
    this.newFileBar().textContent = `${path} · ${formatSize(bytes.length)}`;
    const save = this.fileBar!.createEl('a', { text: 'Save' });
    let url = this.saves.get(path);
    if (url === undefined) this.saves.set(path, url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/octet-stream' })));
    save.href = url;
    save.download = path;
    const shut = this.fileBar!.createEl('button', { text: '×' });
    shut.type = 'button';
    shut.setAttribute('aria-label', 'Close');
    shut.addEventListener('click', () => this.dropFileBar());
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
      const read = await this.read();
      const s = this.shown;
      await this.show(read, s ? { path: s.file.path, trail: [...s.trail], branch: s.screen.focus, view: s.screen.place.view() } : undefined);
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
    if (!screen || this.pitching || (e.target as Element | null)?.closest?.('.fs-chrome')) return;
    for (const k of screen.keys) {
      if (!pressed(e, k)) continue;
      if (k.run(e) === false) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
  }
}
