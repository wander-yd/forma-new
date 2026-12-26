// The player of a video or audio file in a note (attachments A2). Video, audio and iframes do not go inside the
// canvas's SVG <foreignObject> (Chromium scales and places them wrongly there), so a click on the file's card opens
// a player in a plain HTML layer over the map, on top of the card. The layer follows the card while the map is moved
// or zoomed, and goes when something else is pressed, on Escape, or when the card goes (note edited, deleted, off
// screen). It never touches the map's own view: opening or closing it moves nothing.
// A video drawn as its first frame (data-video: a free one on the space, or one in a note or a Node's title) plays where it
// is instead: exactly the size of the frame, with no × (a press elsewhere or Escape stops it; the player's own fullscreen
// is for watching it bigger).

import { playKind, playerSize } from '../attach/card';
import { mediaPlayer } from '../attach/draw';
import { elementOf } from '../ui/listen';

/**
 * What a press on [target] would play: the audio (or, without a frame, video) card it is in (a drawn note or a Node's
 * title), or the video whose ▶ it is on (free, in a note or in a Node's title).
 */
export function playUnder(target: EventTarget | null): HTMLElement | null {
  const el = elementOf(target);
  if (!el) return null;
  const video = el.closest('[data-video-play]')?.closest<HTMLElement>('[data-play]');
  return video ?? el.closest<HTMLElement>('.fn-media[data-play]');
}

export class PlayerLayer {
  private box: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  /** Finds the video again when the text it is in is drawn anew (a note whose other file just told its size). */
  private again: (() => HTMLElement | null) | null = null;
  private off: (() => void) | null = null;

  /** [url]: where the file [target], written in the Node or note box [id], can be loaded from (null: the vault has none). */
  constructor(private contentEl: HTMLElement, private url: (target: string, id: string | null) => string | null) {}

  get isOpen(): boolean { return this.box !== null; }

  /** Plays the file that [card] (an element with data-play) stands for, over it. */
  open(card: HTMLElement): void {
    const target = card.getAttribute('data-play') ?? '';
    const kind = playKind(target);
    const owner = card.closest('g[data-id]')?.getAttribute('data-id') ?? null;
    const src = this.url(target, owner);
    this.close();
    if (!kind || !src) return;
    const doc = this.contentEl.ownerDocument;
    const box = doc.createElement('div');
    box.className = `fn-player fn-${kind}`;
    box.setAttribute('data-player', kind);
    const inPlace = card.hasAttribute('data-video');
    if (inPlace) box.classList.add('fn-inplace');
    const media = mediaPlayer(doc, kind, src);
    // Its frame stays until the video has its own picture.
    const frame = inPlace ? card.dataset.poster ?? card.querySelector('image')?.getAttribute('href') : null;
    if (frame) (media as HTMLVideoElement).poster = frame;
    media.addEventListener('error', () => {
      const msg = doc.createElement('span');
      msg.className = 'fn-perr';
      msg.textContent = `Cannot play ${card.querySelector('.fn-cn, .fn-vname')?.textContent ?? target}`;
      media.replaceWith(msg);
    });
    const close = doc.createElement('button');
    close.className = 'fn-pclose';
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', () => { this.close(); this.contentEl.focus({ preventScroll: true }); });
    box.append(media);
    if (!inPlace) box.append(close);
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
    this.again = inPlace && owner && !card.dataset.fid
      ? () => this.contentEl.querySelector<HTMLElement>(`g[data-id="${CSS.escape(owner)}"] .fn-video[data-play="${CSS.escape(target)}"]`)
      : null;
    // A press anywhere else on the map closes it (the press itself still does its own work).
    const away = (e: Event): void => { if (!box.contains(e.target as Node)) this.close(); };
    this.contentEl.addEventListener('pointerdown', away, true);
    // Escape closes it from anywhere on the page, whatever has the focus.
    // It is the player's: the map does not also clear its selection or end an edit.
    const esc = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.close(); } };
    doc.addEventListener('keydown', esc, true);
    // Back from fullscreen the player goes where its card is now.
    const full = (): void => this.follow();
    doc.addEventListener('fullscreenchange', full);
    this.off = () => { this.contentEl.removeEventListener('pointerdown', away, true); doc.removeEventListener('keydown', esc, true); doc.removeEventListener('fullscreenchange', full); };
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
    // The player's own fullscreen: the map behind may be laid out again for the new window (its video may even be off it).
    const full = this.contentEl.ownerDocument.fullscreenElement;
    if (full && box.contains(full)) return;
    const kind = box.getAttribute('data-player') as 'video' | 'audio';
    // A free file's card is drawn again with the map: the new one (same Node) is what the player follows.
    const id = card.dataset.fid;
    if (id) {
      // The Node's card is the one now in the page; none (the Node is gone) closes the player.
      const now = this.contentEl.querySelector<HTMLElement>(`[data-fid="${CSS.escape(id)}"]`);
      if (!now) { this.close(); return; }
      this.card = card = now;
    } else if (!card.isConnected) {
      const now = this.again?.();
      if (now) this.card = card = now;
    }
    const inPlace = box.classList.contains('fn-inplace');
    // (a free video's box is its first child: a long name in it must not widen the player)
    const c = ((id && inPlace ? card.firstElementChild : null) ?? card).getBoundingClientRect();
    const hidden = !card.isConnected || (c.width === 0 && c.height === 0);
    const host = this.contentEl.getBoundingClientRect();
    // Off the screen: nothing to follow.
    if (hidden || c.right < host.left || c.left > host.right || c.bottom < host.top || c.top > host.bottom) { this.close(); return; }
    const size = inPlace ? { w: c.width, h: c.height } : playerSize(kind, { w: c.width, h: c.height });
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
    this.again = null;
  }
}
