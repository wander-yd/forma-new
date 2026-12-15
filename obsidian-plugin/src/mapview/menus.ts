// Map-specific menu lists. Shared items and rendering live in viewmenu.ts.
import { RawTopic, detachedOf, findTopic } from '../xmind';
import { canBeBoard } from '../board/model';
import { canSplitBoard, canTurnIntoBoard } from '../note';
import { displayOf } from '../board/display';
import type { Box } from '../layout';
import { selectFloating, selectSameLevel, selectSiblings, selectSubtopics } from '../selection';
import type { MenuEntry } from '../viewhost';
import { type Sprint } from '../sprint/model';
import { sprintBoxMenu, sprintItems } from '../sprint/menu';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { childPicture } from '../attach/free';
import { goesInNote } from '../attach/intonote';
import { CUT, COPY, COPY_LINK, DUPLICATE, DELETE, laneItem, noteItems, priorityMenu, referenceItem, statusMenu } from '../viewmenu';

const MOVE_TO: MenuEntry = { title: 'Move to…', icon: 'folder-input', cmd: { do: 'move-to' } };

const hasChildren = (t: RawTopic | null): boolean => (t?.children?.attached?.length ?? 0) > 0;

function foldItem(t: RawTopic): MenuEntry {
  const folded = t.branch === 'folded';
  return { title: folded ? 'Unfold' : 'Fold', icon: folded ? 'chevrons-up-down' : 'chevrons-down-up', cmd: { do: 'fold' } };
}

/**
 * Desktop Xmind's right-click menu on topic [box] (the XMind research notes (not published), "Desktop Xmind"), with the items
 * this plugin supports, in Xmind's order. [selectedIds] already holds the right-clicked topic.
 */
export function topicMenu(root: RawTopic, boxes: Box[], selectedIds: string[], box: Box, sprints: Sprint[] | null = null, sprintBox = false, lineLink: MenuEntry | null = null): MenuEntry[] {
  // [sprintBox]: [box] is drawn as a Sprint box (on the master map); elsewhere its Node gets the usual menu.
  const own = findTopic(root, box.id);
  if (sprintBox && own && isSprintBox(own)) return sprintBoxMenu(own, sprints);
  const isRoot = selectedIds.includes(root.id);
  const m: MenuEntry[] = [];
  if (!isRoot) m.push(CUT);
  m.push(COPY);
  m.push({ title: 'Paste', icon: 'clipboard-paste', cmd: { do: 'paste' } });
  if (!isRoot) {
    m.push(DUPLICATE, MOVE_TO);
    m.push('-', DELETE);
  }
  const st = statusMenu(root, selectedIds);
  // Not when the central topic is selected too: this is its menu, and it takes no priority.
  const pr = isRoot ? null : priorityMenu(root, selectedIds);
  const ref = isRoot ? null : referenceItem(root, selectedIds);
  const marks = [st, pr, ref].filter((x): x is MenuEntry => !!x);
  if (marks.length) m.push('-', ...marks);
  // Sprints: only on the master map, and not for the central Node.
  const pins = isRoot ? [] : sprintItems(root, selectedIds, sprints);
  if (pins.length) m.push('-', ...pins);
  // Xmind's Select submenu: items depend on the right-clicked topic's kind.
  const picks: [string, string[]][] = [];
  if (box.floating) picks.push(['All Floating Nodes', selectFloating(boxes)]);
  const subtopics = selectSubtopics(boxes, selectedIds);
  if (subtopics.length > 0) picks.push(['All Descendants', subtopics]);
  if (!isRoot && !box.floating) {
    picks.push(['All Siblings', selectSiblings(boxes, selectedIds)]);
    picks.push(['All Same Level Nodes', selectSameLevel(boxes, selectedIds)]);
  }
  const sub: MenuEntry[] = picks.map(([title, ids]) => ({ title, cmd: { do: 'select', ids } }));
  sub.push('-', { title: 'Select All', cmd: { do: 'select', ids: boxes.map((b) => b.id) } });
  m.push('-', { title: 'Select', icon: 'mouse-pointer-2', sub });
  const t = findTopic(root, box.id);
  if (!isRoot && !box.panel && t && hasChildren(t)) m.push('-', foldItem(t));
  m.push('-');
  // Reference material is no task, so it is no board either; a board that is open can always be closed.
  // A Note Box becomes one board too (Kanban 6b): its text read as a tree.
  if (selectedIds.length === 1 && box.noteLines && canTurnIntoBoard(root, box.id)) {
    m.push({ title: 'Turn into Kanban', icon: 'kanban', cmd: { do: 'toggle-kanban', id: box.id } });
  } else if (selectedIds.length === 1 && !box.noteLines && (box.panel || canBeBoard(root, findTopic(root, box.id)))) {
    m.push({ title: box.panel ? 'Turn into Mind Map' : 'Turn into Kanban', icon: box.panel ? 'network' : 'kanban',
      cmd: { do: 'toggle-kanban', id: box.id } });
  }
  // A board that came from a note can read the note's text by line (Kanban 6c): the headings stay lanes, every other line a card.
  if (selectedIds.length === 1 && box.panel && box.floating && canSplitBoard(root, box.id)) {
    m.push({ title: 'Split by line', icon: 'split', checked: displayOf(t!).split, cmd: { do: 'split-lines', id: box.id, on: !displayOf(t!).split } });
  }
  m.push(...noteItems(root, box.id));
  // Right-click on a line of a note box: a link to that line (the plain Copy link is to the whole box).
  if (lineLink && selectedIds.length === 1) m.push(lineLink);
  return m;
}

/**
 * Right-click on a free picture [id] (docs/design/free-attachments.md): Cut, Copy, Duplicate, Delete, and for a lone picture
 * Open in Obsidian, Reset size and Put into note box ([intoNote]: not for a cropped picture). A picture is no task, so no Status, Priority, Sprint or Kanban; it is no branch either,
 * so no Move to or Paste into it.
 */
export function pictureMenu(selectedIds: string[], id: string, resizable = true, intoNote = true): MenuEntry[] {
  const m: MenuEntry[] = [CUT, COPY, DUPLICATE, '-', DELETE];
  if (selectedIds.length === 1) {
    m.push('-',
      { title: 'Open in Obsidian', icon: 'external-link', cmd: { do: 'file', key: 'open', id } },
      ...(resizable ? [{ title: 'Reset size', icon: 'move-diagonal-2', cmd: { do: 'file', key: 'reset-size', id } } as MenuEntry] : []),
      ...(intoNote ? [{ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id } } as MenuEntry] : []));
  }
  return m;
}

/**
 * The phone's ⋮ menu on a selected free picture [id] (the dark bar has Cut, Copy, Paste and Delete already): Crop (when
 * [crop]: a picture, not a video or card), Duplicate, Open in Obsidian, Reset size, Put into note box and Multi-select.
 */
export function pictureMoreMenu(multiMode: boolean, id: string, opts: { crop: boolean; resizable: boolean; intoNote: boolean }): MenuEntry[] {
  return [
    ...(opts.crop ? [{ title: 'Crop', icon: 'crop', cmd: { do: 'file', key: 'crop', id } } as MenuEntry] : []),
    DUPLICATE,
    { title: 'Open in Obsidian', icon: 'external-link', cmd: { do: 'file', key: 'open', id } },
    ...(opts.resizable ? [{ title: 'Reset size', icon: 'move-diagonal-2', cmd: { do: 'file', key: 'reset-size', id } } as MenuEntry] : []),
    ...(opts.intoNote ? [{ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id } } as MenuEntry] : []),
    { title: multiMode ? 'Done selecting' : 'Multi-select', icon: multiMode ? 'check' : 'list-checks', cmd: { do: 'multi-select' } },
  ];
}

/** Right-click on a card of a board inside the map: the shared items that act on the selection alone. [edit]: false on a phone's list, which has no card editor. */
export function cardMenu(root: RawTopic, selectedIds: string[], sprints: Sprint[] | null = null, edit = true): MenuEntry[] {
  const m: MenuEntry[] = [];
  // A picture card has no text to edit: it opens full screen, and is not moved to a branch (F3b).
  const picture = selectedIds.length === 1 && childPicture(findTopic(root, selectedIds[0])) !== null;
  if (edit && selectedIds.length === 1) m.push({ title: picture ? 'Open' : 'Edit', icon: picture ? 'maximize-2' : 'pencil', cmd: { do: 'edit' } }, '-');
  m.push(CUT, COPY, ...(selectedIds.length === 1 ? [COPY_LINK] : []), DUPLICATE, ...(picture ? [] : [MOVE_TO]), '-', DELETE);
  const st = statusMenu(root, selectedIds);
  const pr = priorityMenu(root, selectedIds);
  const ref = referenceItem(root, selectedIds);
  const lane = laneItem(root, selectedIds);
  const marks = [st, pr, ref, lane].filter((x): x is MenuEntry => !!x);
  if (marks.length) m.push('-', ...marks);
  const pins = sprintItems(root, selectedIds, sprints);
  if (pins.length) m.push('-', ...pins);
  return m;
}

/**
 * Desktop right-click on empty space: paste there. On the master map ([boxes]): New Sprint here… (while fewer than two
 * Sprints are open), and Show Sprint ▸ with the Sprints that have no box, to put one there.
 */
export function blankMenu(boxes: { canNew: boolean; without: Sprint[] } | null = null): MenuEntry[] {
  const here: MenuEntry[] = [];
  if (boxes?.canNew) here.push({ title: 'New Sprint here…', icon: 'pin', cmd: { do: 'sprint-new', pin: false, here: true } });
  if (boxes && boxes.without.length > 0) {
    here.push({ title: 'Show Sprint', icon: 'pin', sub: boxes.without.map((s): MenuEntry => ({ title: s.ended ? `${s.name} (ended)` : s.name, cmd: { do: 'sprint-show', id: s.id, here: true } })) });
  }
  return [
    ...(here.length ? [...here, '-' as const] : []),
    { title: 'Paste', icon: 'clipboard-paste', cmd: { do: 'paste' } },
    { title: 'Paste as separate notes', icon: 'clipboard-list', cmd: { do: 'paste-separate' } },
  ];
}

/**
 * The phone's ⋮ menu for the active topic [t]. [box]: where it is drawn. A phone draws a board as a list (Kanban on a phone), so
 * a note box offers Turn into Kanban, and a board Turn into Mind Map (the same commands as on a desktop).
 */
export function moreMenu(root: RawTopic, t: RawTopic, multiMode: boolean, box?: Box): MenuEntry[] {
  const m: MenuEntry[] = [];
  if (t.id !== root.id) m.push(DUPLICATE, ...(hasFileKey(t) ? [] : [MOVE_TO]));
  const st = statusMenu(root, [t.id]);
  if (st) m.push(st);
  const pr = priorityMenu(root, [t.id]);
  if (pr) m.push(pr);
  const ref = t.id === root.id ? null : referenceItem(root, [t.id]);
  if (ref) m.push(ref);
  if (hasChildren(t) && !box?.panel) m.push(foldItem(t));
  m.push({ title: multiMode ? 'Done selecting' : 'Multi-select', icon: multiMode ? 'check' : 'list-checks', cmd: { do: 'multi-select' } });
  if (box?.noteLines && canTurnIntoBoard(root, t.id)) m.push({ title: 'Turn into Kanban', icon: 'kanban', cmd: { do: 'toggle-kanban', id: t.id } });
  else if (box?.panel && !box.noteLines) m.push({ title: 'Turn into Mind Map', icon: 'network', cmd: { do: 'toggle-kanban', id: t.id } });
  m.push(...noteItems(root, t.id));
  if (goesInNote(t, detachedOf(root).includes(t))) m.push({ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id: t.id } });
  // Xmind offers "reset width" only when the topic has one.
  if (t.customWidth !== undefined) m.push({ title: 'Reset width', icon: 'move-horizontal', cmd: { do: 'reset-width' } });
  return m;
}
