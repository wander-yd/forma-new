// The editor a card is written in, where it is drawn: an in-place board's card or new card (mapview/localboards.ts) and
// a Sprint card's new subtask (mapview/sprintboxes.ts). It floats over the card at the map's zoom, outside the SVG, so a
// redraw replaces the card, never the editor; it follows the card when the map moves. What the text means is the
// caller's: [save] gets it once, when the editor closes with something new typed.
import type { ViewHost } from '../viewhost';
import { NoteEditor, type NoteEditorHost } from '../note/editor';
import { ensureNoteStyles } from '../note/css';
import type { PicturesOf } from '../attach/shown';
import { pickChips } from '../note/pickchips';
import { linksInto } from '../note/linkindex';
import type { NoteTokenSurface } from '../note/pm/tokens';
import { type Picked } from '../viewmenu';
import { takesPriority, takesTags } from '../takes';
import { findTopic } from '../xmind';
import { takesWhen } from '../whenmarks';
import type { Words } from '../whenwords';
import { tagsOf } from '../tags';
import { tagRows } from '../tagpick';

export interface CardEditorEffects extends Pick<NoteEditorHost, 'openLink' | 'ownFile' | 'links' | 'notice'> {
  /** Files pasted while typing, saved: their lines, as the text of the file [from] has them (left out: the open one). */
  pastePictures?(files: File[], from?: string): Promise<string[]>;
  /** A link followed, in the editor or from a card's title. [from]: the Node it is on, where a link to a moved note is mended ([under]: in the words under it, a card that is being made). */
  openLink(href: string, newTab: boolean, from?: string, under?: boolean): void;
  container: HTMLElement;
  /** The editor that has the keys now (the map lends them), or none. */
  editor(editor: NoteEditor | null): void;
  pictures: PicturesOf;
  /** A phone: the tag list hangs above the caret (the keyboard is under it). */
  above?: boolean;
  /** The tags of the other Forma files, for the list after "#". */
  otherTags?(): Promise<string[]>;
}

/** What "#waiting", "!1" and a time's words typed in the card need from the caller: what the card can take and the tags to offer. */
export type CardTokens = Pick<NoteTokenSurface, 'can' | 'rows' | 'others' | 'has' | 'time'>;

/**
 * What "#waiting", "!1" and a time's words typed in the card of Node [id] can do (a card being made has no Node yet: [id]
 * null, which takes all). Undefined when the card takes none.
 */
export function cardTokens(host: ViewHost, fx: CardEditorEffects, id: string | null): CardTokens | undefined {
  // Looked up again at each use: the file may be replaced while the card is typed in (an undo, a sync).
  const now = () => { const root = host.doc?.sheets[0].rootTopic; return root ? { root, t: id === null ? null : findTopic(root, id) } : null; };
  const c = now();
  if (!c || (id !== null && !c.t)) return undefined;
  const can = c.t ? { tag: takesTags(c.root, c.t), priority: takesPriority(c.root, c.t) } : { tag: true, priority: true };
  const timed = c.t ? takesWhen(c.root, c.t) : true;
  if (!can.tag && !can.priority && !timed) return undefined;
  return {
    can,
    ...(timed ? { time: (line: string, caret: number, plain?: readonly Words[]) => host.offerTime(line, caret, plain) } : {}),
    rows: (query, others) => { const n = now(); return n ? tagRows(n.root, n.t ? [n.t] : [], others, query) : []; },
    others: () => fx.otherTags?.() ?? Promise.resolve([]),
    has: (name) => { const t = now()?.t; return !!t && tagsOf(t).some((x) => x.toLowerCase() === name.toLowerCase()); },
  };
}

export interface CardEditing {
  /** The text it starts with: a card's own, or '' for a new one. */
  initial: string;
  /** The element it covers, found again whenever the map moves (a redraw replaces it). Null: it waits where it is. */
  anchor(): HTMLElement | null;
  /**
   * The editor closed with text that differs from [initial] and is not blank (Escape and a click away both keep it).
   * [picked]: the tags, priority and time picked from "#word", "!1" and a time's words typed in it, when [tokens] were given.
   */
  save(text: string, picked?: Picked): void;
  /** "#waiting" and "!1" typed in the card tag it (design docs/design/typing-tags-priority.md, I3). Not given: nothing is offered. */
  tokens?: CardTokens;
  /** The Node of the card: the list after "[[" does not offer it (none for a card being made). */
  self?: string;
  /** The Node a card being made goes under. */
  under?: string;
  /** The file the text is written to when it is not the open one (a card behind a door): its links are written for that file. */
  lands?: string;
  /** The .md the card is in (its board, or a Node above it, shows it), or null: links and pictures are as seen from there. */
  file?: string | null;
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
    editor.settle();
    const text = editor.text;
    const picked = editor.tokens?.picked();
    host.finishEditing = null;
    fx.editor(null);
    stop();
    const focused = wrap.contains(doc.activeElement);
    editor.destroy();
    wrap.remove();
    // Give the keys back to the map; not when the focus went somewhere else on purpose.
    if (focused || doc.activeElement === doc.body) container.focus({ preventScroll: true });
    edit.closed();
    if (save && (text !== edit.initial || picked) && text.trim()) edit.save(text, picked);
  };
  ensureNoteStyles(doc);
  const chips = pickChips(doc);
  const own = fx.ownFile?.(), file = edit.file ?? null, paste = fx.pastePictures;
  // (In an .md, "#^id" alone is a line of it: a place of the file behind the door keeps that file's name.)
  const from = file !== null ? fx.links?.of?.(file) ?? fx.links : fx.links;
  const links = edit.lands && own && from ? linksInto(from, own, file ?? edit.lands) : from;
  const editor = new NoteEditor(doc, edit.initial, {
    tokens: edit.tokens ? { ...edit.tokens, parent: container, above: !!fx.above, changed: () => chips.set(editor.tokens!.picks) } : undefined,
    linkButton: !!fx.above, changed: () => {}, notice: fx.notice, openLink: (href, newTab) => fx.openLink(href, !!newTab, edit.self ?? edit.under, edit.self === undefined), ownFile: file !== null ? () => file : fx.ownFile, links, pastePictures: paste && ((files) => paste(files, file ?? undefined)),
    suggest: { parent: container, above: !!fx.above, self: edit.self },
    left: () => finish(true),
    escape: () => finish(true), // a card keeps what was typed, like a note
  }, file !== null ? fx.pictures.of(file) : fx.pictures);
  const put = (): void => {
    const anchor = edit.anchor();
    if (!anchor || !anchor.offsetWidth) return;
    const at = anchor.getBoundingClientRect(), base = container.getBoundingClientRect();
    Object.assign(wrap.style, {
      left: at.left - base.left + 'px', top: at.top - base.top + 'px',
      width: anchor.offsetWidth + 'px', minHeight: anchor.offsetHeight + 'px',
      transform: 'scale(' + at.width / anchor.offsetWidth + ')',
    } as Partial<CSSStyleDeclaration>);
    editor.placeLists(); // an open list stays at the caret when the map moves
  };
  const stop = host.bus.on('moved', put);
  host.finishEditing = finish;
  fx.editor(editor);
  wrap.append(editor.dom, chips.el);
  container.appendChild(wrap);
  put();
  editor.focus();
  return finish;
}

export interface NameBox {
  initial: string;
  /** The look of the box: its class, its hint while it is empty, what it is called for a screen reader, and its font. */
  className: string; hint: string; label: string; font: string;
  /** Where it is in the container now (px), its zoom and its colour; null: it waits where it is. */
  at(): { x: number; y: number; w: number; h: number; scale: number; colour: string } | null;
  changed(text: string): void;
  /** It closed; [name]: what was typed, trimmed (null: Escape, or nothing changed). */
  closed(name: string | null): void;
}

/**
 * A one-line box over a name drawn on the map that is no Node's (a boundary's, space/boundaries.ts). Enter or a press
 * elsewhere keeps what was typed (an empty name too), Escape does not. Returns the box and what puts it in place again.
 */
export function openNameBox(host: ViewHost, container: HTMLElement, edit: NameBox): { input: HTMLInputElement; place(): void } {
  const input = container.ownerDocument.createElement('input');
  Object.assign(input, { type: 'text', value: edit.initial.replace(/\s+/g, ' '), className: edit.className, placeholder: edit.hint, enterKeyHint: 'done' });
  input.setAttribute('aria-label', edit.label);
  Object.assign(input.style, {
    position: 'absolute', zIndex: '6', boxSizing: 'border-box', minHeight: '0', margin: '0', padding: '0 3px', border: 'none', borderRadius: '3px',
    background: 'var(--forma-background-primary, #fff)', outline: '1.5px solid #2ebdff', boxShadow: 'none', font: edit.font, transformOrigin: '0 0',
  } as Partial<CSSStyleDeclaration>);
  const was = input.value.trim(); // (one line: a name with a line break is not changed by looking at it)
  let open = true;
  const finish = (save: boolean): void => {
    if (!open) return;
    open = false;
    if (host.finishEditing === finish) host.finishEditing = null;
    stop();
    const focused = input.ownerDocument.activeElement === input;
    input.remove();
    if (focused) container.focus({ preventScroll: true });
    const name = input.value.trim();
    edit.closed(save && name !== was ? name : null);
  };
  const place = (): void => {
    const at = open ? edit.at() : null;
    if (!at) return;
    Object.assign(input.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px`, transform: `scale(${at.scale})`, color: at.colour } as Partial<CSSStyleDeclaration>);
  };
  const stop = host.bus.on('moved', place);
  input.addEventListener('input', () => edit.changed(input.value));
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
    e.preventDefault();
    finish(e.key === 'Enter');
  });
  host.finishEditing = finish;
  container.appendChild(input);
  return { input, place };
}
