// The editor a card is written in, where it is drawn: an in-place board's card or new card (mapview/localboards.ts) and
// a Sprint card's new subtask (mapview/sprintboxes.ts). It floats over the card at the map's zoom, outside the SVG, so a
// redraw replaces the card, never the editor; it follows the card when the map moves. What the text means is the
// caller's: [save] gets it once, when the editor closes with something new typed.
import type { ViewHost } from '../viewhost';
import { NoteEditor, type NoteEditorHost } from '../note/editor';
import { ensureNoteStyles } from '../note/css';
import type { Pictures } from '../attach/shown';
import { pickChips } from '../note/pickchips';
import { linksInto } from '../note/linkindex';
import type { NoteTokenSurface } from '../note/pm/tokens';
import { type Picked, takesPriority, takesTags } from '../viewmenu';
import { findTopic } from '../xmind';
import { tagsOf } from '../tags';
import { tagRows } from '../tagpick';

export interface CardEditorEffects extends Pick<NoteEditorHost, 'openLink' | 'pastePictures' | 'ownFile' | 'links'> {
  /** A link followed, in the editor or from a card's title. [from]: the Node it is on, where a link to a moved note is mended. */
  openLink(href: string, newTab: boolean, from?: string): void;
  container: HTMLElement;
  /** The editor that has the keys now (the map lends them), or none. */
  editor(editor: NoteEditor | null): void;
  pictures: Pictures;
  /** A phone: the tag list hangs above the caret (the keyboard is under it). */
  above?: boolean;
  /** The tags of the other Forma files, for the list after "#". */
  otherTags?(): Promise<string[]>;
}

/** What "#waiting" and "!1" typed in the card need from the caller: what the card can take and the tags to offer. */
export type CardTokens = Pick<NoteTokenSurface, 'can' | 'rows' | 'others' | 'has'>;

/**
 * What "#waiting" and "!1" typed in the card of Node [id] can do (a card being made has no Node yet: [id] null, which takes both).
 * Undefined when the card takes neither.
 */
export function cardTokens(host: ViewHost, fx: CardEditorEffects, id: string | null): CardTokens | undefined {
  // Looked up again at each use: the file may be replaced while the card is typed in (an undo, a sync).
  const now = () => { const root = host.doc?.sheets[0].rootTopic; return root ? { root, t: id === null ? null : findTopic(root, id) } : null; };
  const c = now();
  if (!c || (id !== null && !c.t)) return undefined;
  const can = c.t ? { tag: takesTags(c.root, c.t), priority: takesPriority(c.root, c.t) } : { tag: true, priority: true };
  if (!can.tag && !can.priority) return undefined;
  return {
    can,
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
   * [picked]: the tags and priority picked from "#word" and "!1" typed in it, when [tokens] were given.
   */
  save(text: string, picked?: Picked): void;
  /** "#waiting" and "!1" typed in the card tag it (design docs/design/typing-tags-priority.md, I3). Not given: nothing is offered. */
  tokens?: CardTokens;
  /** The Node of the card: the list after "[[" does not offer it (none for a card being made). */
  self?: string;
  /** The file the text is written to when it is not the open one (a card behind a door): its links are written for that file. */
  lands?: string;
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
    const p = editor.tokens;
    const picked = p?.any ? { tags: [...p.picks.tags], priority: p.picks.priority } : undefined;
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
  const own = fx.ownFile?.();
  const links = edit.lands && own && fx.links ? linksInto(fx.links, own, edit.lands) : fx.links;
  const editor = new NoteEditor(doc, edit.initial, {
    tokens: edit.tokens ? { ...edit.tokens, parent: container, above: !!fx.above, changed: () => chips.set(editor.tokens!.picks) } : undefined,
    linkButton: !!fx.above, changed: () => {}, openLink: fx.openLink, ownFile: fx.ownFile, links, pastePictures: fx.pastePictures,
    suggest: { parent: container, above: !!fx.above, self: edit.self },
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
