// The player of a video or audio file in a note (attachments A2). Video, audio and iframes do not go inside the
// canvas's SVG <foreignObject> (Chromium scales and places them wrongly there), so a click on the file's card opens
// a player in a plain HTML layer over the map, on top of the card. The layer follows the card while the map is moved
// or zoomed, and goes when something else is pressed, on Escape, or when the card goes (note edited, deleted, off
// screen). It never touches the map's own view: opening or closing it moves nothing.

import { playKind, playerSize } from '../attach/card';

export class PlayerLayer {
  private box: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private off: (() => void) | null = null;

  /** [url]: where a file can be loaded from (null: the vault has none). */
  constructor(private contentEl: HTMLElement, private url: (target: string) => string | null) {}

  get isOpen(): boolean { return this.box !== null; }

  /** Plays the file that [card] (an element with data-play) stands for, over it. */
  open(card: HTMLElement): void {
    const target = card.getAttribute('data-play') ?? '';
    const kind = playKind(target);
    const src = this.url(target);
    this.close();
    if (!kind || !src) return;
    const doc = this.contentEl.ownerDocument;
    const box = doc.createElement('div');
    box.className = `fn-player fn-${kind}`;
    box.setAttribute('data-player', kind);
    const media = doc.createElement(kind);
    media.controls = true;
    media.autoplay = true;
    media.preload = 'metadata';
    if (media instanceof HTMLVideoElement) media.playsInline = true;
    media.src = src;
    media.addEventListener('error', () => {
      const msg = doc.createElement('span');
      msg.className = 'fn-perr';
      msg.textContent = `Cannot play ${card.querySelector('.fn-cn')?.textContent ?? target}`;
      media.replaceWith(msg);
    });
    const close = doc.createElement('button');
    close.className = 'fn-pclose';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', () => { this.close(); this.contentEl.focus({ preventScroll: true }); });
    box.append(media, close);
    // The map must not take presses, keys or the wheel that are for the player (pan, delete, zoom).
    for (const t of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'contextmenu']) {
      box.addEventListener(t, (e) => {
        e.stopPropagation();
        if (t === 'keydown' && (e as KeyboardEvent).key === 'Escape') this.contentEl.focus({ preventScroll: true });
      });
    }
    this.contentEl.appendChild(box);
    this.box = box;
    this.card = card;
    // A press anywhere else on the map closes it (the press itself still does its own work).
    const away = (e: Event): void => { if (!box.contains(e.target as Node)) this.close(); };
    this.contentEl.addEventListener('pointerdown', away, true);
    // Escape closes it from anywhere on the page, whatever has the focus.
    // It is the player's: the map does not also clear its selection or end an edit.
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    this.off = () => { this.contentEl.removeEventListener('pointerdown', away, true); doc.removeEventListener('keydown', esc, true); };
    this.follow();
    if (!this.box) return;
    // Autoplay can be refused (no recent press in some webviews): the controls are there to press play.
    void media.play?.().catch(() => undefined);
  }

  /** Puts the player over its card again (the map moved or was zoomed or redrawn); closes it when the card is gone. */
  follow(): void {
    const box = this.box;
    let card = this.card;
    if (!box || !card) return;
    const kind = box.getAttribute('data-player') as 'video' | 'audio';
    // A free file's card is drawn again with the map: the new one (same Node) is what the player follows.
    const id = card.dataset.fid;
    if (id) {
      // The Node's card is the one now in the page; none (the Node is gone) closes the player.
      const now = this.contentEl.querySelector<HTMLElement>(`[data-fid="${CSS.escape(id)}"]`);
      if (!now) { this.close(); return; }
      this.card = card = now;
    }
    const c = card.getBoundingClientRect();
    const hidden = !card.isConnected || (c.width === 0 && c.height === 0);
    const host = this.contentEl.getBoundingClientRect();
    // Off the screen: nothing to follow.
    if (hidden || c.right < host.left || c.left > host.right || c.bottom < host.top || c.top > host.bottom) { this.close(); return; }
    const size = playerSize(kind, { w: c.width, h: c.height });
    box.style.left = `${Math.round(c.left - host.left)}px`;
    // An audio bar is shorter than its card: it sits in the card's middle.
    box.style.top = `${Math.round(c.top - host.top + (kind === 'audio' ? Math.max(0, c.height - size.h) / 2 : 0))}px`;
    box.style.width = `${size.w}px`;
    box.style.height = `${size.h}px`;
  }

  close(): void {
    this.off?.();
    this.off = null;
    const media = this.box?.querySelector('video,audio') as HTMLMediaElement | null;
    if (media) { media.pause(); media.removeAttribute('src'); media.load(); } // a detached player must not keep sounding
    this.box?.remove();
    this.box = null;
    this.card = null;
  }
}
