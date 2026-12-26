// The Share window (docs/design/share-link.md §2 and §9.5): what goes along and what stays, Preview, Create link, and for
// a space that is shared its link, what friends have not seen yet, Update and Stop sharing. It draws and asks
// (sharing/desk.ts does the work, and goes on when this is closed). Nothing leaves the device before Create link or
// Update is pressed.

import type { Dialogs } from '../core/platform';
import { ShareError } from '../share/wire';
import { openedCopy } from '../share/shown';
import type { Share } from '../share/send';
import { openDialog } from '../ui/dialog';
import { countOf } from './changes';
import type { Looked, ShareDesk } from './desk';
import { type Choices, type Made, choose } from './make';
import { type PreviewHost, openPreview } from './preview';
import { type Line, type Seen, type Ticked, changeWords, ticksOf, toldOf, troubleWords, whenWords } from './words';

export interface WindowHost extends PreviewHost {
  desk: ShareDesk;
  doc: Document;
  dialogs: Dialogs;
  /** The path of the file, and what only its screen knows. */
  path: string;
  seen: Seen;
  openSettings(): void;
}

type Tag = keyof HTMLElementTagNameMap;

/** Opens the window of [h.path]; one at a time on a page. */
export function openShareWindow(h: WindowHost): void {
  const { doc, desk, path } = h;
  if (doc.querySelector('.forma-share')) return;
  let made: Made | null = null, looked: Looked | null = null, link = '';
  /** [asking]: the server is asked whether it is shared. [away]: what is being done now. */
  let asking = false, away: 'stop' | 'preview' | 'tick' | null = null, trouble = '', said = '', left: string[] = [], making = '';
  /** What was ticked here and is not sent yet; undefined: what it was sent with last. */
  let chosen: Choices | undefined;
  let turn = 0, mine = false, checking = false, sending = desk.jobOf(path) !== null, open = true;

  const off = desk.watch(() => {
    const now = desk.jobOf(path) !== null, ended = sending && !now;
    sending = now;
    // (A sending that this window did not start has ended: what it made of the space is asked again.)
    if (ended && !mine) void look(); else if (looked?.lacks && !mine && !sending && !away) void again().then(draw, draw); else draw();
  });
  const dialog = openDialog(doc, { className: 'forma-share', onClose: () => { open = false; off(); } });
  const add = <K extends Tag>(to: HTMLElement, tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
    const el = to.appendChild(doc.createElement(tag));
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const why = (e: unknown, doing: 'look' | 'send' | 'stop'): string => {
    if (e instanceof ShareError) return troubleWords(e.why, doing);
    console.error(e);
    return `This did not work: ${e instanceof Error ? e.message : String(e)}`;
  };

  // ------------------------------------------------------------ what is done

  /** Reads the space, and with sharing set up asks whether it is shared. */
  const look = async (): Promise<void> => {
    const now = ++turn;
    trouble = '';
    asking = desk.ready;
    try {
      made ??= await desk.make(path, chosen);
      if (now !== turn) return;
      draw();
      if (!asking) return;
      const got = await desk.look(made, chosen), at = got.share && got.share.version > 0 ? await desk.linkOf(got.share) : '';
      if (now !== turn) return;
      looked = got;
      made = got.made ?? made;
      link = at;
    } catch (e) {
      if (now !== turn) return;
      trouble = why(e, 'look');
    }
    asking = false;
    draw();
  };

  /** Reads the space again, and compares it with what friends see: a sync may have brought or taken something. */
  const again = async (): Promise<void> => {
    if (checking || asking || !looked?.share) return;
    checking = true;
    try {
      const { share } = looked, now = ++turn, fresh = await desk.asSent(share, await desk.make(path, chosen), chosen), got = await desk.compare(share, fresh);
      if (now === turn) { made = fresh; looked = got; }
    } finally { checking = false; }
  };

  /** What the owner must agree to before friends see it; false: not now. */
  const agreed = async (): Promise<boolean> => {
    await again().catch(() => {}); // (sending says what is wrong)
    if (!looked?.share || !made) return true;
    draw();
    const { from, lacks } = looked, n = made.report.missing;
    if (from !== null && !await h.dialogs.confirm(`Is this the space you shared from ${from}? This is another file, with the same Nodes. Friends with that link will see this space instead.`, 'Yes, send this one', 'Cancel')) return false;
    return !lacks || h.dialogs.confirm(`${n === 1 ? 'One file that this space shows is' : `${n} files that this space shows are`} not on this device. Friends will see only ${n === 1 ? 'its name' : 'their names'}, also where they see more now. If a sync is still running, wait for it.`, 'Update anyway', 'Wait');
  };

  const send = async (): Promise<void> => {
    if (mine) return;
    mine = true;
    draw();
    if (!await agreed()) { mine = false; draw(); return; }
    const first = !link, title = made?.copy.title ?? '';
    turn++;
    asking = false;
    trouble = said = '';
    left = [];
    try {
      const sent = await desk.send(path, looked?.share?.id, chosen);
      if (!open) { h.platform.notice(first ? `Forma: friends can look at ${title} now. The link is in its Share window.` : `Forma: friends see the new ${title} now.`); return; }
      left = sent.left;
      chosen = undefined;
      made = await desk.make(path, desk.picked(sent.share));
      looked = await desk.compare(sent.share, made); // (it may have been changed while it was sent)
      said = first ? 'Friends can look now. Send them the link.' : looked.changes && countOf(looked.changes) > 0 ? 'Sent.' : 'Friends see it as it is now.';
      link = await desk.linkOf(sent.share);
    } catch (e) {
      const words = why(e, 'send');
      if (!open) h.platform.notice(`Forma: ${title} was not sent. ${words}`, 10000);
      if (e instanceof ShareError && (e.why === 'gone' || e.why === 'changed')) { looked = null; link = ''; await look(); }
      trouble = words;
    } finally { mine = false; }
    draw();
  };

  const stop = async (share: Share): Promise<void> => {
    if (!await h.dialogs.confirm(stopWords(share.title), 'Stop sharing', 'Keep sharing')) return;
    away = 'stop';
    trouble = said = '';
    draw();
    try {
      await desk.stop(share);
      turn++; // (what was still being read of it does not count)
      looked = { share: null, changes: null, from: null, lacks: false };
      link = '';
      left = [];
      said = 'Stopped. The link shows nothing any more.';
      if (!open) h.platform.notice(`Forma: ${share.title} is not shared any more.`);
    } catch (e) {
      trouble = why(e, 'stop');
      if (!open) h.platform.notice(`Forma: ${trouble}`, 10000);
    }
    away = null;
    draw();
  };

  /** Open as Pitch: only the link changes, nothing is sent. */
  const pitchTick = async (space: string, on: boolean): Promise<void> => {
    desk.setAsPitch(space, on);
    const share = looked?.share;
    if (share && link) link = await desk.linkOf(share);
    draw();
  };
  const pitchBox = (to: HTMLElement, space: string): void => {
    const row = add(to, 'label', 'forma-share-row forma-share-tick forma-share-pitch'), box = add(row, 'input');
    box.type = 'checkbox';
    box.checked = desk.asPitch(space);
    box.setAttribute('data-tick', 'pitch');
    box.addEventListener('change', () => void pitchTick(space, box.checked));
    add(row, 'span', 'forma-share-name', 'Open as Pitch');
    add(row, 'span', 'forma-share-detail', box.checked ? 'the link starts a Pitch' : '');
  };

  /** A box was ticked or not: the space is read again with that. */
  const tick = async (row: Ticked, on: boolean): Promise<void> => {
    if (!made) return;
    const next = choose(made.choices, row, on);
    away = 'tick';
    trouble = said = '';
    const now = ++turn;
    draw();
    try {
      const fresh = await desk.make(path, next), got = looked?.share ? await desk.compare(looked.share, fresh) : looked;
      // (Only now is it what Update sends: a box never shows something else than that.)
      if (now === turn) { chosen = fresh.choices; made = fresh; looked = got; }
    } catch (e) { trouble = why(e, 'look'); }
    away = null;
    draw();
  };

  const preview = async (): Promise<void> => {
    if (!made) return;
    away = 'preview';
    const opened = openedCopy(made.copy, 0, ''), of = made.pictures.length;
    let done = 0;
    if (of > 0) { making = `Making the pictures: 0 of ${of}`; draw(); }
    for await (const p of desk.pictures(made)) {
      if (!open) return;
      if (p.bytes) opened.files.set(p.name, { bytes: p.bytes, size: p.bytes.length });
      making = `Making the pictures: ${++done} of ${of}`;
      draw();
    }
    away = null;
    making = '';
    draw();
    const shown = made;
    openPreview(doc, opened, h, (name) => desk.card(shown, name), desk.asPitch(looked?.share?.space ?? shown.space));
  };

  // ------------------------------------------------------------ what is drawn

  const lines = (to: HTMLElement, title: string, list: readonly Line[]): void => {
    if (list.length === 0) return;
    if (title) add(to, 'h4', '', title);
    for (const l of list) {
      const row = add(to, 'div', 'forma-share-row');
      add(row, 'span', 'forma-share-name', l.name);
      add(row, 'span', 'forma-share-detail', l.detail);
    }
  };
  const ticks = (to: HTMLElement, made: Made, off: boolean): void => {
    const { rows, over } = ticksOf(made);
    if (rows.length === 0) return;
    add(to, 'h4', '', 'Files and doors');
    for (const r of rows) {
      const row = add(to, 'label', 'forma-share-row forma-share-tick'), box = add(row, 'input');
      box.type = 'checkbox';
      box.checked = r.on;
      box.disabled = off || !r.can;
      box.setAttribute('data-tick', `${r.kind} ${r.key}`);
      box.addEventListener('change', () => void tick(r, box.checked));
      add(row, 'span', 'forma-share-name', r.name);
      add(row, 'span', 'forma-share-detail', r.detail);
    }
    note(to, 'is-warning', over);
  };
  const note = (to: HTMLElement, cls: string, text: string): void => { if (text) add(to, 'div', `forma-share-note ${cls}`, text).setAttribute('role', 'status'); };
  const button = (to: HTMLElement, text: string, act: () => void, o: { cls?: string; off?: boolean } = {}): HTMLButtonElement => {
    const b = add(to, 'button', o.cls ?? '', text);
    b.type = 'button';
    b.disabled = !!o.off;
    b.addEventListener('click', act);
    return b;
  };
  /** Was the list of what goes along opened by hand? (The window is drawn anew at each change.) */
  let unfolded = false;

  const draw = (): void => {
    if (!open) return;
    const el = dialog.el, focused = (doc.activeElement as HTMLElement | null)?.textContent, had = el.contains(doc.activeElement);
    const ticking = had ? (doc.activeElement as HTMLElement).getAttribute('data-tick') : null;
    el.replaceChildren();
    add(el, 'h3', '', `Share ${made?.copy.title ?? ''}`.trim());
    add(el, 'p', 'forma-share-sub', 'Anyone with the link can look. Nobody can change it.');
    const share = looked?.share ?? null, on = share !== null && share.version > 0, busy = sending || mine || away !== null;
    if (made) {
      const told = toldOf(made, h.seen);
      if (on && link) {
        add(el, 'h4', '', 'Link');
        const row = add(el, 'div', 'forma-share-link'), field = add(row, 'input');
        field.type = 'text';
        field.readOnly = true;
        field.value = link;
        field.setAttribute('aria-label', 'Link');
        field.addEventListener('focus', () => field.select());
        button(row, 'Copy', () => void copy());
        if (sheet()) button(row, 'Send…', () => void sheet()!({ title: share.title, url: link }).catch(() => {}));
        pitchBox(el, share.space);
        const c = looked!.changes, rows: Line[] = [{ name: 'Friends see', detail: whenWords(share.sent, new Date()) }];
        if (c) rows.push({ name: 'Changed since then', detail: countOf(c) === 0 ? 'nothing' : changeWords(c) });
        if (looked!.from !== null) rows.push({ name: 'Shared from', detail: looked!.from });
        lines(el, '', rows);
        if (looked!.lacks) note(el, 'is-warning', 'Something this space shows is not on this device. After an Update friends would see only its name.');
      }
      // (Once shared, what goes along is a click away: it goes with every Update.)
      let list: HTMLElement = el;
      if (on) {
        const more = add(el, 'details', 'forma-share-more');
        more.open = unfolded;
        more.addEventListener('toggle', () => { unfolded = more.open; });
        add(more, 'summary', '', 'What goes along');
        list = more;
      }
      lines(list, on ? '' : 'Goes along', told.goes);
      // (Not before it is known what was ticked when it was sent last: a tick made without that would lose it.)
      ticks(list, made, busy || asking || (desk.ready && !looked));
      lines(list, 'Stays with you', told.stays);
      note(list, 'is-warning', told.hidden);
      // (With a link it is by the link; before that, the Preview shows what it does.)
      if (!(on && link)) pitchBox(el, share?.space ?? made.space);
    } else if (!trouble) note(el, '', 'Reading the space…');
    if (!desk.ready) note(el, '', 'Sharing is not set up on this device yet. It needs a small server of your own, which is free: Settings, Forma, Sharing.');
    if (share && !on) note(el, '', 'The first sending did not end, so the link shows nothing yet.');
    if (left.length > 0) note(el, 'is-warning', `${left.length === 1 ? 'This file was' : `These ${left.length} files were`} not sent, because this device cannot read ${left.length === 1 ? 'it' : 'them'}: ${left.map((p) => p.slice(p.lastIndexOf('/') + 1)).join(', ')}`);
    const job = desk.jobOf(path);
    if (job) {
      const part = job.of > 0 ? Math.min(1, job.done / job.of) : 0, bar = add(el, 'progress');
      bar.max = 1;
      bar.value = part;
      note(el, '', `Sending… ${Math.floor(part * 100)}%. You can close this window.`);
    }
    note(el, '', asking ? 'Asking your server whether it is shared…' : away === 'stop' ? 'Stopping…' : making || (mine && !job ? 'Reading the space…' : busy ? '' : said));
    note(el, 'is-error', trouble);

    const foot = add(el, 'div', 'forma-share-foot');
    if (share) button(foot, 'Stop sharing', () => void stop(share), { cls: 'forma-share-stop', off: busy });
    add(foot, 'span', 'forma-share-gap');
    button(foot, 'Preview', () => void preview(), { off: !made || busy });
    if (!desk.ready) button(foot, 'Open Settings', () => { dialog.close(); h.openSettings(); }, { cls: 'mod-cta' });
    else if (!looked && trouble) button(foot, 'Try again', () => void look(), { cls: 'mod-cta' });
    else button(foot, on ? 'Update' : share ? 'Send again' : 'Create link', () => void send(), { cls: on && looked?.changes && countOf(looked.changes) === 0 ? '' : 'mod-cta', off: !looked || busy || asking });
    // The button that had the keyboard keeps it.
    if (had) {
      const again = ticking === null ? Array.from(el.querySelectorAll('button')).find((b) => b.textContent === focused && !b.disabled)
        : Array.from(el.querySelectorAll<HTMLInputElement>('input[data-tick]')).find((b) => b.getAttribute('data-tick') === ticking && !b.disabled);
      (again ?? dialog.el.parentElement!).focus();
    }
  };

  /** The phone's own sheet for sending a link on, where there is one. */
  const sheet = (): ((what: { title: string; url: string }) => Promise<void>) | null => {
    const n = doc.defaultView?.navigator;
    return h.platform.isPhone && typeof n?.share === 'function' ? (what) => n.share(what) : null;
  };
  const copy = async (): Promise<void> => {
    try {
      await (doc.defaultView ?? window).navigator.clipboard.writeText(link);
      h.platform.notice('Link copied');
    } catch {
      const field = dialog.el.querySelector('input');
      field?.focus();
      field?.select();
      h.platform.notice('Could not copy. The link is selected: copy it from there.');
    }
  };

  draw();
  void look();
}

/** What is asked before a share is stopped (the window, Settings). */
export const stopWords = (title: string): string => `Stop sharing ${title}? The link stops working for everyone, and never works again. Who has looked already may have kept a picture of it.`;
