// The window with a Node's note while the mouse rests on it (mapview/notepreview.ts) as the map screen uses it: which Node or
// card the mouse is on, where the window stands, and typing in it. Part of the map screen (src/mapscreen.ts).
import { CLEAR } from '../pitch/steps';
import { fingerUsed } from '../mapview/ui';
import { hasNote } from '../layout';
import { noteOf } from '../note';
import { plainTitle } from '../note/words';
import { NotePreview } from '../mapview/notepreview';
import { onMark } from '../space/notemark';
import { findTopic } from '../xmind';
import { baseName } from '../attach/embed';
import type { ScreenParts } from './parts';

/** The note window over the map [s]. */
export function noteWindow(s: Pick<ScreenParts, 'backlinks' | 'bars' | 'boxes' | 'contentEl' | 'editing' | 'gestures' | 'host' | 'linkFiles' | 'links' | 'menus' | 'nodeDrag' | 'noteFiles' | 'notePages' | 'otherLineIds' | 'pictures' | 'screenPictures' | 'shell' | 'stage' | 'viewer' | 'viewport' | 'widthDrag'>): NotePreview {
  /** The page icon of a card the mouse was last on (anchors the window). */
  let iconOver: HTMLElement | null = null;
  const fileOf = (id: string): string | null => s.noteFiles.fileOf(id);
  return new NotePreview({
    viewOnly: s.host.viewOnly,
    contentEl: s.contentEl,
    // (The note of a Node may be in an .md: its links and pictures are as seen from there.)
    pictures: (id) => { const file = fileOf(id); return file === null ? s.pictures : s.pictures.of(file); },
    target: (e) => {
      // The page icon of a card (Kanban or Sprint, NP1b): cards open it from the icon only.
      // (duck-typed: a node of a pop-out window is not an `Element` of this window)
      const icon = (e.target as Element | null)?.closest?.<HTMLElement>('[data-note-icon]') ?? null;
      if (icon?.dataset.noteIcon) { iconOver = icon; return { id: icon.dataset.noteIcon, via: 'icon' }; }
      const p = s.gestures.local(e);
      const b = s.gestures.hit(p);
      if (!b?.noteMark) return null;
      const at = s.viewport.toWorld(p);
      return { id: b.id, via: onMark(b, at.x, at.y) ? 'icon' : 'node' };
    },
    node: (id, bare) => {
      const b = s.boxes.find((x) => x.id === id);
      const doc = s.host.doc;
      const t = doc ? findTopic(doc.sheets[0].rootTopic, id) : null;
      if (!t || (!bare && !hasNote(t))) return null;
      const note = noteOf(t);
      // (A Node getting its first note has no icon yet: the window stands by the Node all the same.)
      if (b && (b.noteMark || (bare && !b.panel && !b.noteLines))) return { title: b.lines.join(' ').trim(), note, rect: s.viewport.rectToScreen({ x: b.x, y: b.y, w: b.w, h: b.h }), side: b.side };
      // A card of a board or a Sprint box: beside the card (its page icon is what the mouse is on), to the right first.
      // The icon the mouse is on (the same Node can be a card in a board and in a Sprint box); after a redraw, the first with its id.
      const over = iconOver?.isConnected && iconOver.dataset.noteIcon === id ? iconOver : null;
      const icon = over ?? [...s.contentEl.querySelectorAll<HTMLElement>('[data-note-icon]')].find((x) => x.dataset.noteIcon === id);
      // (A card, lane title or row with no icon, its note not there yet or shown on it: the thing itself.)
      const card = bare && !icon ? s.contentEl.querySelector<HTMLElement>(['task', 'sub', 'lane-title', 'scard', 'gantt-row'].map((k) => `[data-${k}="${CSS.escape(id)}"]`).join()) : null;
      const at = (icon?.closest<HTMLElement>('[data-task],[data-scard],[data-cand],[data-sub]') ?? icon ?? card)?.getBoundingClientRect();
      if (!at) return null;
      const origin = s.contentEl.getBoundingClientRect();
      return { title: plainTitle(t.title ?? '').trim(), note, rect: { x: at.left - origin.left, y: at.top - origin.top, w: at.width, h: at.height }, side: 1 };
    },
    // Not while a button is down, a Node is dragged or its border pulled, a title or note is typed in, a menu or the list
    // of who links here is open, or a note page covers the map.
    busy: () => s.gestures.pressing || s.nodeDrag.active || s.widthDrag.active || s.host.typing || s.menus.isOpen
      || s.backlinks.isOpen || s.notePages.page.isOpen || s.screenPictures.row.cropping,
    stays: s.stage.on,
    scale: () => s.stage.enlarged,
    clear: s.stage.on ? CLEAR : undefined,
    openLink: (href, id) => { if (s.stage.on) s.stage.link(href, id, true); else s.links.open(href, false, id, true); },
    built: (note, id) => s.links.mark(note, id),
    // Typing in the window (NP4): the same editor and the same one undo step as a note box; the map's keys go to it.
    links: (id) => { const file = fileOf(id); return file === null ? s.linkFiles : s.linkFiles.of(file); },
    ownFile: (id) => fileOf(id) ?? s.shell.file()?.path ?? null,
    otherLineIds: (id) => s.otherLineIds(id),
    pastePictures: (files, id) => s.bars.attachTool?.pastedLines(files, fileOf(id) ?? undefined) ?? Promise.resolve([]),
    notice: (m) => s.shell.platform.notice(m),
    showDiagram: (svg, at) => { if (!at || !fingerUsed(s.shell.platform) || !s.notePages.showDiagram(at.id, at.nth, at.code)) s.viewer.openDiagram(svg); },
    topInset: () => s.bars.topCover,
    icon: (el, name) => s.shell.platform.icon(el, name),
    pictureTools: (id) => {
      const from = fileOf(id);
      return {
        fullScreen: (target, crop) => {
          const url = (from === null ? s.pictures : s.pictures.of(from)).url(target);
          if (url) s.viewer.open(url, baseName(target), crop);
        },
        copy: (target, crop) => s.host.send({ do: 'copy-picture', target, ...(crop ? { crop } : {}), ...(from === null ? {} : { from }) }),
        open: (target) => s.links.open(target, true, id, true), // (from the file the note is in)
      };
    },
    lend: (id, editor, end) => {
      s.editing.pageTyping(editor && end ? { id, editor, end } : null);
      s.bars.update();
    },
    typed: (id, text, initial, save) => s.editing.nodeNoteTyped(id, text, initial, save),
  });
}
