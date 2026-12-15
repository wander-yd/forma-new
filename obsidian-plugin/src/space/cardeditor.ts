// The editor a card is written in, where it is drawn: an in-place board's card or new card (mapview/localboards.ts) and
// a Sprint card's new subtask (mapview/sprintboxes.ts). It floats over the card at the map's zoom, outside the SVG, so a
// redraw replaces the card, never the editor; it follows the card when the map moves. What the text means is the
// caller's: [save] gets it once, when the editor closes with something new typed.
import type { ViewHost } from '../viewhost';
import { NoteEditor, type NoteEditorHost } from '../note/editor';
import { ensureNoteStyles } from '../note/css';
import type { Pictures } from '../note/html';

export interface CardEditorEffects extends Pick<NoteEditorHost, 'openLink' | 'pastePictures' | 'ownFile' | 'links'> {
  container: HTMLElement;
  /** The editor that has the keys now (the map lends them), or none. */
  editor(editor: NoteEditor | null): void;
  pictures: Pictures;
}

export interface CardEditing {
  /** The text it starts with: a card's own, or '' for a new one. */
  initial: string;
  /** The element it covers, found again whenever the map moves (a redraw replaces it). Null: it waits where it is. */
  anchor(): HTMLElement | null;
  /** The editor closed with text that differs from [initial] and is not blank (Escape and a click away both keep it). */
  save(text: string): void;
  /** The editor closed, saved or not, before [save] runs. */
  closed(): void;
}

/**
 * Opens the card editor over [edit].anchor() and gives it the keys; the host's finishEditing closes it. Returns the
 * close call (true: keep what was typed), or null when there is nothing to cover.
 */
export function openCardEditor(host: ViewHost, fx: CardEditorEffects, edit: CardEditing): ((save: boolean) => void) | null {
  const container = fx.container;
  const doc = container.ownerDocument;
  if (!edit.anchor()) return null;
  const wrap = doc.createElement('div');
  wrap.className = 'fk-editor';
  let closed = false;
  const finish = (save: boolean): void => {
    if (closed) return;
    closed = true;
    const text = editor.text;
    host.finishEditing = null;
    fx.editor(null);
    stop();
    const focused = wrap.contains(doc.activeElement);
    editor.destroy();
    wrap.remove();
    // Give the keys back to the map; not when the focus went somewhere else on purpose.
    if (focused || doc.activeElement === doc.body) container.focus({ preventScroll: true });
    edit.closed();
    if (save && text !== edit.initial && text.trim()) edit.save(text);
  };
  ensureNoteStyles(doc);
  const editor = new NoteEditor(doc, edit.initial, {
    changed: () => {}, openLink: fx.openLink, ownFile: fx.ownFile, links: fx.links, pastePictures: fx.pastePictures,
    left: () => finish(true),
    escape: () => finish(true), // a card keeps what was typed, like a note
  }, fx.pictures);
  const put = (): void => {
    const anchor = edit.anchor();
    if (!anchor || !anchor.offsetWidth) return;
    const at = anchor.getBoundingClientRect(), base = container.getBoundingClientRect();
    Object.assign(wrap.style, {
      left: at.left - base.left + 'px', top: at.top - base.top + 'px',
      width: anchor.offsetWidth + 'px', minHeight: anchor.offsetHeight + 'px',
      transform: 'scale(' + at.width / anchor.offsetWidth + ')',
    } as Partial<CSSStyleDeclaration>);
  };
  const stop = host.bus.on('moved', put);
  host.finishEditing = finish;
  fx.editor(editor);
  wrap.appendChild(editor.dom);
  container.appendChild(wrap);
  put();
  editor.focus();
  return finish;
}
