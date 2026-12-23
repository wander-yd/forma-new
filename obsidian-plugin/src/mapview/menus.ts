// Map-specific menu lists. Shared items and rendering live in viewmenu.ts.
import { RawTopic, detachedOf, findTopic } from '../xmind';
import { canBeBoard } from '../board/model';
import { canSplitBoard, canTurnIntoBoard, isNoteAt } from '../note';
import { displayOf } from '../board/display';
import { type Box, hasNote } from '../layout';
import { selectAll, selectFloating, selectSameLevel, selectSiblings, selectSubtopics } from '../selection';
import type { MenuEntry } from '../viewhost';
import type { ContextItem } from './host';
import { type Sprint } from '../sprint/model';
import { sprintBoxMenu, sprintItems } from '../sprint/menu';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { isPage } from '../page';
import { childPicture } from '../attach/free';
import { goesInNote } from '../attach/intonote';
import { canFocusHere } from '../space/focus';
import { ADD_LINK, CUT, COPY, COPY_LINK, COPY_OUTLINE, DUPLICATE, DELETE, laneItem, noteConversions, noteItems, noteTakeOut, priorityMenu, referenceItem, statusMenu, tagsItem, takesLink } from '../viewmenu';
import { canBeDoor, doorOf } from '../door';
import { canMoveOut } from '../doormove';
import { isBalanced } from '../sides';
import { TURN_BACK_LABEL, TURN_INTO_PAGE_LABEL } from '../labels';

/** A door leads to the file picked instead (its file was lost, or another one is meant). */
const FIND_FILE = (id: string): MenuEntry => ({ title: 'Find the file…', icon: 'search', cmd: { do: 'door', act: 'make', id } });
/** A branch to a file of its own, the Node staying as a door (map-levels.md, LV3), and back. */
const MOVE_OUT = (id: string): MenuEntry => ({ title: 'Move to its own file', icon: 'split', cmd: { do: 'door', act: 'out', id } });
const BRING_BACK = (id: string): MenuEntry => ({ title: 'Bring back into this map', icon: 'map', cmd: { do: 'door', act: 'back', id } });

const MOVE_TO: MenuEntry = { title: 'Move to…', icon: 'folder-input', cmd: { do: 'move-to' } };

/**
 * A page's title (docs/design/page-space.md) is no Node: it is renamed and linked to, nothing else (no Cut, no branches,
 * no marks). Rename types in it, as Edit does on a Node.
 */
const RENAME: MenuEntry = { title: 'Rename', icon: 'pencil', cmd: { do: 'edit' } };
const pageTitleMenu = (): MenuEntry[] => [RENAME, COPY_LINK];
const onPageTitle = (root: RawTopic, ids: readonly string[]): boolean => ids.length === 1 && ids[0] === root.id && isPage(root);

/** A Node or card that holds a note shows it on the phone's note page; a note box already has its text in view (NP3). */
function showNote(root: RawTopic, t: RawTopic | null): MenuEntry[] {
  return t && hasNote(t) && !isNoteAt(root, t.id) ? [{ title: 'Show note', icon: 'file-text', cmd: { do: 'show-note', id: t.id } }] : [];
}

const hasChildren = (t: RawTopic | null): boolean => (t?.children?.attached?.length ?? 0) > 0;

function foldItem(t: RawTopic): MenuEntry {
  const folded = t.branch === 'folded';
  return { title: folded ? 'Unfold' : 'Fold', icon: folded ? 'chevrons-up-down' : 'chevrons-down-up', cmd: { do: 'fold' } };
}

/**
 * Looking at one branch (space/focus.ts) and folding a whole branch to a level: for the one Node [t]. [focused]: the Node whose
 * branch alone is shown now, or null. A Node with no children only offers going back.
 */
function branchItems(root: RawTopic, t: RawTopic, focused: string | null): MenuEntry[] {
  const m: MenuEntry[] = [];
  if (focused !== null && (t.id === focused || t.id === root.id)) m.push({ title: 'Show all branches', icon: 'map', cmd: { do: 'focus-branch', id: null } });
  else if (canFocusHere(root, t)) m.push({ title: detachedOf(root).some((f) => f.id === t.id) ? 'Show this only' : 'Show this branch only', icon: 'locate-fixed', cmd: { do: 'focus-branch', id: t.id } });
  if (hasChildren(t)) {
    m.push({ title: 'Fold to level', icon: 'list-tree', sub: ([1, 2, 3] as const).map((level): MenuEntry => ({ title: `Level ${level}`, cmd: { do: 'fold-level', id: t.id, level } })) });
    m.push({ title: 'Unfold all', icon: 'chevrons-up-down', cmd: { do: 'unfold-all', id: t.id } });
    // A Node standing on the space by itself: its children split on both sides by themselves, or each where it was put.
    if (detachedOf(root).includes(t)) m.push({ title: 'Balance both sides', icon: 'move-horizontal', checked: isBalanced(t), cmd: { do: 'balance', id: t.id, on: !isBalanced(t) } });
  }
  return m;
}

/**
 * The top bar's buttons while no text is typed (owner choice 5, 2026-12-16): nothing selected, New note and Paste; else what
 * the selection can do, from the same lists as the right-click menu. [focused]: the Node whose branch alone is shown;
 * [sprintBox]: is that id drawn as a Sprint box (no topic: the bar offers nothing and stays the format bar, grey); [freeFile]:
 * is it a free picture or file (it takes no sibling and no child, as Enter and Tab do not).
 */
export function contextItems(root: RawTopic, boxes: Box[], selectedIds: string[], focused: string | null, sprintBox: (id: string) => boolean, freeFile: (id: string) => boolean = () => false): ContextItem[] {
  if (selectedIds.length === 0) {
    return [
      { id: 'new-note', group: 'new', label: 'New note', icon: 'sticky-note' },
      { id: 'paste', group: 'new', label: 'Paste', icon: 'clipboard-paste', cmd: { do: 'paste' } },
    ];
  }
  if (selectedIds.some(sprintBox)) return [];
  if (onPageTitle(root, selectedIds)) return [{ id: 'edit', group: 'add', label: 'Rename', icon: 'pencil', cmd: { do: 'edit' } }];
  const one = selectedIds.length === 1 ? selectedIds[0] : null;
  const t = one ? findTopic(root, one) : null;
  const box = one ? boxes.find((b) => b.id === one) : undefined;
  const isRoot = selectedIds.includes(root.id);
  const out: ContextItem[] = [];
  if (one) {
    if (!freeFile(one)) {
      out.push(
        { id: 'sibling', group: 'add', label: 'Sibling', icon: 'plus', cmd: { do: 'add-sibling' } },
        { id: 'child', group: 'add', label: 'Child', icon: 'corner-down-right', cmd: { do: 'add-child' } },
      );
    }
    out.push({ id: 'edit', group: 'add', label: 'Edit', icon: 'pencil', cmd: { do: 'edit' } });
  }
  const st = statusMenu(root, selectedIds);
  if (st && st !== '-' && 'sub' in st) out.push({ id: 'status', group: 'mark', label: 'Status', icon: 'circle-dot', entries: st.sub });
  const pr = isRoot ? null : priorityMenu(root, selectedIds);
  if (pr && pr !== '-' && 'sub' in pr) out.push({ id: 'priority', group: 'mark', label: 'Priority', icon: 'flag', entries: pr.sub });
  if (tagsItem(root, selectedIds)) out.push({ id: 'tags', group: 'mark', label: 'Tags', icon: 'tag', cmd: { do: 'tags' } });
  // Fold, one branch alone, fold to a level: for one Node at a time (a board is drawn as a whole, it has no levels).
  if (one && t && !box?.panel) {
    const entries = [...(!isRoot && hasChildren(t) ? [foldItem(t)] : []), ...branchItems(root, t, focused)];
    if (entries.length) out.push({ id: 'branch', group: 'branch', label: 'Branch', icon: 'list-tree', entries });
  }
  // The whole right-click menu, for what is drawn on the map (a card of a board is not: its own menu opens on the card).
  if (selectedIds.some((id) => boxes.some((b) => b.id === id))) out.push({ id: 'more', group: 'more', label: 'More', icon: 'more-horizontal' });
  return out;
}

/**
 * The right-click menu on topic [box]: the items of Desktop Xmind's menu (the XMind research notes (not published),
 * "Desktop Xmind") that this plugin supports, and its own, in the owner's order. [selectedIds] already holds the
 * right-clicked topic.
 */
export function topicMenu(root: RawTopic, boxes: Box[], selectedIds: string[], box: Box, sprints: Sprint[] | null = null, sprintBox = false, lineLink: MenuEntry | null = null, linked: MenuEntry | null = null, picture: MenuEntry | null = null, focused: string | null = null): MenuEntry[] {
  // [sprintBox]: [box] is drawn as a Sprint box (on the master map); elsewhere its Node gets the usual menu.
  const own = findTopic(root, box.id);
  if (sprintBox && own && isSprintBox(own)) return sprintBoxMenu(own, sprints);
  if (box.page && onPageTitle(root, selectedIds)) return pageTitleMenu();
  const isRoot = selectedIds.includes(root.id);
  const one = selectedIds.length === 1;
  const t = findTopic(root, box.id);
  // The owner's order (2026-12-23): what is right-clicked for stays on the menu, in groups that are easy to keep in mind
  // (links; move or change form; marks; the rest); what has a key (Edit, add, clipboard, status, priority, tags) is under
  // More. Empty groups leave no separator.
  // First, what is about the very thing under the pointer: a door's file, a picture inside a Node.
  const first: MenuEntry[] = [];
  if (one && !box.panel && doorOf(t)) first.push({ title: 'Open its file', icon: 'arrow-down-right', cmd: { do: 'door', act: 'open', id: box.id } });
  if (picture && one) first.push(picture);
  // Edit, Add child, Add sibling: for one Node. A board takes none of them (its keys are swallowed); a note box only Edit
  // (Tab and Enter on it still make a Node of it, but the menu does not advertise that).
  const add: MenuEntry[] = [];
  if (one && !box.panel) {
    add.push(keyed({ title: 'Edit', icon: 'pencil', cmd: { do: 'edit' } }, 'Space'));
    if (!box.noteLines) add.push(keyed({ title: 'Add child', icon: 'corner-down-right', cmd: { do: 'add-child' } }, 'Tab'), keyed({ title: 'Add sibling', icon: 'plus', cmd: { do: 'add-sibling' } }, 'Enter'));
  }
  const clip: MenuEntry[] = [];
  if (!isRoot) clip.push(keyed(CUT, 'Mod+X'));
  clip.push(keyed(COPY, 'Mod+C'));
  clip.push(keyed({ title: 'Paste', icon: 'clipboard-paste', cmd: { do: 'paste' } }, 'Mod+V'));
  if (!isRoot) clip.push(keyed(DUPLICATE, 'Mod+D'), keyed(DELETE, 'Del'));
  const st = statusMenu(root, selectedIds);
  // Not when the central topic is selected too: this is its menu, and it takes no priority.
  const pr = isRoot ? null : priorityMenu(root, selectedIds);
  const tags = tagsItem(root, selectedIds);
  // Sprints: only on the master map, and not for the central Node.
  const pins = isRoot ? [] : sprintItems(root, selectedIds, sprints);
  // Branch: Fold, one branch alone and folding to a level (for one Node at a time; a board is drawn as a whole, it has no
  // levels), then Xmind's Select submenu, whose items depend on the right-clicked topic's kind.
  const picks: [string, string[]][] = [];
  if (box.floating) picks.push(['All Floating Nodes', selectFloating(boxes)]);
  const subtopics = selectSubtopics(boxes, selectedIds);
  if (subtopics.length > 0) picks.push(['All Descendants', subtopics]);
  if (!isRoot && !box.floating) {
    picks.push(['All Siblings', selectSiblings(boxes, selectedIds)]);
    picks.push(['All Same Level Nodes', selectSameLevel(boxes, selectedIds)]);
  }
  const select: MenuEntry[] = picks.map(([title, ids]) => ({ title, cmd: { do: 'select', ids } }));
  select.push('-', { title: 'Select All', cmd: { do: 'select', ids: selectAll(boxes, root.id, isPage(root)) } });
  const levels = one && t && !box.panel ? branchItems(root, t, focused) : [];
  const selectItem: MenuEntry = { title: 'Select', icon: 'mouse-pointer-2', sub: select };
  // Branch only when it holds more than Select (a leaf Node or a note box has no levels: Select sits on the menu itself).
  const branch = [...(!isRoot && !box.panel && t && hasChildren(t) ? [keyed(foldItem(t), '/')] : []), ...levels];
  const selectOrBranch: MenuEntry = branch.length ? { title: 'Branch', icon: 'list-tree', sub: [...branch, '-', selectItem] } : selectItem;
  // Turn into: another form of this note, board or Node. Reference material is no task, so it is no board either; a board
  // that is open can always be closed. A Note Box becomes one board too (Kanban 6b): its text read as a tree.
  const into: MenuEntry[] = [];
  if (one && box.noteLines && canTurnIntoBoard(root, box.id)) {
    into.push({ title: 'Turn into Kanban', icon: 'kanban', cmd: { do: 'toggle-kanban', id: box.id } });
  } else if (one && !box.noteLines && (box.panel || canBeBoard(root, findTopic(root, box.id)))) {
    into.push({ title: box.panel ? 'Turn into Mind Map' : 'Turn into Kanban', icon: box.panel ? 'network' : 'kanban',
      cmd: { do: 'toggle-kanban', id: box.id } });
  }
  // A board that came from a note can read the note's text by line (Kanban 6c): the headings stay lanes, every other line a card.
  if (one && box.panel && box.floating && canSplitBoard(root, box.id)) {
    into.push({ title: 'Split by line', icon: 'split', checked: displayOf(t!).split, cmd: { do: 'split-lines', id: box.id, on: !displayOf(t!).split } });
  }
  into.push(...noteConversions(root, box.id));
  const ref = isRoot ? null : referenceItem(root, selectedIds);
  // The rest, under More: rare, or done by key.
  const rest: MenuEntry[] = [...noteTakeOut(root, box.id)];
  // Who links here (only when somebody does): the same list as the count on the box.
  if (linked && one) rest.push(linked);
  // A Node that stands for another Forma file (map-levels.md, LV2), or stops doing so.
  if (one && t && !box.panel && !box.noteLines) {
    if (doorOf(t)) rest.push(BRING_BACK(box.id), FIND_FILE(box.id), { title: 'Remove door', icon: 'x', cmd: { do: 'door', act: 'remove', id: box.id } });
    else {
      if (canMoveOut(root, box.id)) rest.push(MOVE_OUT(box.id));
      if (canBeDoor(root, box.id)) rest.push({ title: 'Make it a door to a file…', icon: 'arrow-down-right', cmd: { do: 'door', act: 'make', id: box.id } });
    }
  }
  return joined(
    first,
    // Links. A right-click on a line of a note box adds a link to that line (the plain Copy link is to the whole box).
    [one && takesLink(root, t, box) && ADD_LINK, COPY_LINK, one && lineLink],
    // Move it, copy it elsewhere, or give it another form.
    [COPY_OUTLINE, !isRoot && MOVE_TO, into.length > 0 && { title: 'Turn into', icon: 'refresh-cw', sub: into }],
    [...pins, ref],
    [selectOrBranch, { title: 'More', icon: 'more-horizontal', sub: joined(add, clip, [st, pr, tags], rest) }],
  );
}

/** The [groups] as one list, a separator between those that have something; what is not there (false, null) is left out. */
function joined(...groups: (MenuEntry | false | null)[][]): MenuEntry[] {
  const m: MenuEntry[] = [];
  for (const g of groups) {
    const items = g.filter((x): x is MenuEntry => !!x);
    if (items.length) m.push(...(m.length ? ['-' as const] : []), ...items);
  }
  return m;
}

/** [e] with the key that does the same shown at the right of its row (a submenu has none). */
function keyed(e: MenuEntry, hint: string): MenuEntry {
  return e !== '-' && 'cmd' in e ? { ...e, hint } : e;
}

/**
 * Right-click on a card of a board inside the map: the shared items that act on the selection alone, in the same order as
 * the Node menu (what has a key is under More). [edit]: false on a phone's list, which has no card editor and keeps its
 * own flat list.
 */
export function cardMenu(root: RawTopic, selectedIds: string[], sprints: Sprint[] | null = null, edit = true, linked: MenuEntry | null = null): MenuEntry[] {
  const one = selectedIds.length === 1;
  // A picture card has no text to edit: it opens full screen, and is not moved to a branch (F3b).
  const picture = one && childPicture(findTopic(root, selectedIds[0])) !== null;
  const link = one ? COPY_LINK : null;
  const linkedHere = one ? linked : null;
  const move = picture ? null : MOVE_TO;
  const st = statusMenu(root, selectedIds);
  const pr = priorityMenu(root, selectedIds);
  const tags = tagsItem(root, selectedIds);
  const ref = referenceItem(root, selectedIds);
  const lane = laneItem(root, selectedIds);
  const pins = sprintItems(root, selectedIds, sprints);
  // A phone's list has no hover: its card shows the note on the note page (NP3).
  if (!edit) return joined(one ? showNote(root, findTopic(root, selectedIds[0])) : [], [CUT, COPY, link, DUPLICATE, move], [DELETE], [st, pr, ref, lane, tags], pins, [linkedHere]);
  const keys: MenuEntry[] = one && !picture ? [{ title: 'Edit', icon: 'pencil', cmd: { do: 'edit' } }, { title: 'Add subtask', icon: 'corner-down-right', cmd: { do: 'add-child' } }] : [];
  return joined(
    picture ? [{ title: 'Open', icon: 'maximize-2', cmd: { do: 'edit' } }] : [],
    [link, linkedHere, move],
    [...pins, ref, lane],
    [{ title: 'More', icon: 'more-horizontal', sub: joined(keys, [CUT, COPY, DUPLICATE, DELETE], [st, pr, tags]) }],
  );
}

/**
 * Desktop right-click on empty space: paste there. On the master map ([boxes]): New Sprint here… (while fewer than two
 * Sprints are open), and Show Sprint ▸ with the Sprints that have no box, to put one there.
 */
/** [turn]: the space can be turned into a page (a mind map), or back into a mind map (a page made from one): src/centre.ts. */
export function blankMenu(boxes: { canNew: boolean; without: Sprint[] } | null = null, page = false, turn: 'page' | 'map' | null = null): MenuEntry[] {
  const here: MenuEntry[] = [];
  if (boxes?.canNew) here.push({ title: 'New Sprint here…', icon: 'pin', cmd: { do: 'sprint-new', pin: false, here: true } });
  if (boxes && boxes.without.length > 0) {
    here.push({ title: 'Show Sprint', icon: 'pin', sub: boxes.without.map((s): MenuEntry => ({ title: s.ended ? `${s.name} (ended)` : s.name, cmd: { do: 'sprint-show', id: s.id, here: true } })) });
  }
  return [
    ...(here.length ? [...here, '-' as const] : []),
    { title: 'Paste', icon: 'clipboard-paste', cmd: { do: 'paste' } },
    { title: 'Paste as separate notes', icon: 'clipboard-list', cmd: { do: 'paste-separate' } },
    '-',
    // A page has no centre: the same move goes to its title at the top left (docs/design/page-space.md).
    page ? { title: 'Back to top', icon: 'arrow-up-to-line', cmd: { do: 'recentre' } } : { title: 'Recentre', icon: 'locate-fixed', cmd: { do: 'recentre' } },
    ...(turn === 'page' ? [{ title: TURN_INTO_PAGE_LABEL, icon: 'file-text', cmd: { do: 'turn', to: 'page' } } as MenuEntry]
      : turn === 'map' ? [{ title: TURN_BACK_LABEL, icon: 'network', cmd: { do: 'turn', to: 'map' } } as MenuEntry] : []),
  ];
}

/**
 * The phone's ⋮ menu for the active topic [t]. [box]: where it is drawn. A phone draws a board as a list (Kanban on a phone), so
 * a note box offers Turn into Kanban, and a board Turn into Mind Map (the same commands as on a desktop).
 */
export function moreMenu(root: RawTopic, t: RawTopic, multiMode: boolean, box?: Box, linked: MenuEntry | null = null, picture: MenuEntry | null = null, focused: string | null = null): MenuEntry[] {
  if (t.id === root.id && isPage(root)) return pageTitleMenu();
  const m: MenuEntry[] = [...showNote(root, t)];
  const door = doorOf(t) !== null;
  // A door (map-levels.md, LV2): what it is for comes first.
  if (door) m.unshift({ title: 'Open its file', icon: 'arrow-down-right', cmd: { do: 'door', act: 'open', id: t.id } });
  if (picture) m.push(picture);
  if (t.id !== root.id) m.push(DUPLICATE, ...(hasFileKey(t) ? [] : [MOVE_TO]));
  const st = statusMenu(root, [t.id]);
  if (st) m.push(st);
  const pr = priorityMenu(root, [t.id]);
  if (pr) m.push(pr);
  const ref = t.id === root.id ? null : referenceItem(root, [t.id]);
  if (ref) m.push(ref);
  const tags = tagsItem(root, [t.id]);
  if (tags) m.push(tags);
  if (hasChildren(t) && !box?.panel) m.push(foldItem(t));
  if (!multiMode && !box?.panel) m.push(...branchItems(root, t, focused));
  m.push({ title: multiMode ? 'Done selecting' : 'Multi-select', icon: multiMode ? 'check' : 'list-checks', cmd: { do: 'multi-select' } });
  if (box?.noteLines && canTurnIntoBoard(root, t.id)) m.push({ title: 'Turn into Kanban', icon: 'kanban', cmd: { do: 'toggle-kanban', id: t.id } });
  else if (box?.panel && !box.noteLines) m.push({ title: 'Turn into Mind Map', icon: 'network', cmd: { do: 'toggle-kanban', id: t.id } });
  m.push(...noteItems(root, t.id, !multiMode && takesLink(root, t, box)));
  if (goesInNote(t, detachedOf(root).includes(t))) m.push({ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id: t.id } });
  // Xmind offers "reset width" only when the topic has one.
  if (t.customWidth !== undefined) m.push({ title: 'Reset width', icon: 'move-horizontal', cmd: { do: 'reset-width' } });
  if (linked) m.push(linked);
  if (!multiMode && !box?.panel && !box?.noteLines) {
    if (door) m.push(BRING_BACK(t.id), FIND_FILE(t.id), { title: 'Remove door', icon: 'x', cmd: { do: 'door', act: 'remove', id: t.id } });
    else {
      if (canMoveOut(root, t.id)) m.push(MOVE_OUT(t.id));
      if (canBeDoor(root, t.id)) m.push({ title: 'Make it a door to a file…', icon: 'arrow-down-right', cmd: { do: 'door', act: 'make', id: t.id } });
    }
  }
  return m;
}
