// Map-specific menu lists. Shared items and rendering live in viewmenu.ts.
import { RawTopic, detachedOf, findTopic } from '../xmind';
import { isFreeFrame } from '../framekey';
import { isViewFrame } from '../viewkey';
import { canBeBoard } from '../board/model';
import { canAddView } from '../board/branchview';
import { canSplitBoard, canTurnIntoBoard, isNoteAt, takesNodeNote } from '../note';
import { displayOf } from '../board/display';
import { ganttOf } from '../ganttkey';
import { canTurnIntoGantt } from '../gantt/open';
import { type Box, fileGone, hasNote } from '../layout';
import { selectAll, selectFloating, selectSameLevel, selectSiblings, selectSubtopics } from '../selection';
import type { MenuEntry, MenuItem } from '../viewhost';
import type { ContextItem } from './host';
import { type Sprint } from '../sprint/model';
import { sprintBoxMenu, sprintItems } from '../sprint/menu';
import { isSprintBox } from '../sprintboxkey';
import { hasFileKey } from '../filekey';
import { docOf, openOf, wordsHere } from '../dockey';
import { propsOf } from '../note/props';
import { canMakeDoc, hasNodes } from '../store/makedoc';
import { isPage } from '../page';
import { childPicture } from '../attach/free';
import { goesInNote } from '../attach/intonote';
import type { Arrows } from '../connectors';
import { canFocusHere } from '../space/focus';
import { laneItem, noteConversions, noteExtras, noteTakeOut, numbersItem, priorityMenu, referenceItem, statusMenu, tagsItem, whenMenu } from '../viewmenu';
import { takesLink } from '../takes';
import { canBeDoor, doorOf } from '../door';
import { canMoveOut } from '../doormove';
import { canBound } from '../spans';
import { takesWhen } from '../whenmarks';
import { isBalanced } from '../sides';
import { TURN_BACK_LABEL, TURN_INTO_PAGE_LABEL } from '../labels';
import {
  ARROW_HEAD, CONNECTOR_TEXT, OTHER_END, REMOVE_CONNECTOR, RESET_SHAPE, arrowItems, connectItem,
  ADD_CHILD, ADD_LINK, ADD_NOTE, ADD_SIBLING, ADD_SUBTASK, ADD_VIEW_HEAD, BACK_TO_TOP, BOUNDARY, BRANCH_HEAD, COPY, COPY_LINK, COPY_OUTLINE, CUT, DELETE, DUPLICATE, EDIT, MORE_HEAD, MOVE_TO,
  FIT, PASTE, PRIORITY_HEAD, RECENTRE, REMOVE_BOUNDARY, REMOVE_VIEW, RENAME, RENAME_BOUNDARY, STATUS_HEAD, SUMMARY, TAGS, WHEN_PICK, addViewItem, bringBackItem, findFileItem, intoNoteItem, kanbanItem, keyed, makeDoorItem,
  chooseNoteItem, fileBackItem, ganttItem, ganttToMapItem, makeFileItem, mindMapItem, moveOutItem, multiSelectItem, openDoorItem, openInMapItem, openNoteItem, propertiesItem, removeDoorItem, BOUNDARY_HERE, COLOUR_HEAD, FIT_ALL, FIT_BOUNDARY, NEW_FLOWCHART, NEW_NOTE, NEW_NODE, SEARCH, colourItems, foldBoundaryItem, SHARE, pitchItem,
  nodeNoteItem,
} from '../menuitems';

/**
 * A page's title (docs/design/page-space.md) is no Node: it is renamed and linked to, nothing else (no Cut, no branches,
 * no marks).
 */
const pageTitleMenu = (): MenuEntry[] => [RENAME, COPY_LINK];
const onPageTitle = (root: RawTopic, ids: readonly string[]): boolean => ids.length === 1 && ids[0] === root.id && isPage(root);

/**
 * The other forms Node [t] can take in place, drawn as [box]: a board, a Gantt, or its branches again. (A file may leave it
 * both: it is then drawn as a board.)
 */
function inPlaceForms(root: RawTopic, t: RawTopic | null, box: Box | undefined): MenuEntry[] {
  if (!t) return [];
  const gantt = !!box?.panel && ganttOf(t).open && !displayOf(t).open;
  if (box?.panel) return gantt ? [ganttToMapItem(t.id), kanbanItem(t.id)] : [mindMapItem(t.id), ...(canTurnIntoGantt(root, t) ? [ganttItem(t.id)] : [])];
  return [...(canBeBoard(root, t) ? [kanbanItem(t.id)] : []), ...(canTurnIntoGantt(root, t) ? [ganttItem(t.id)] : [])];
}

/** Add view ▸: the looks Node [id] can have beside it. */
const viewItems = (root: RawTopic, id: string, daywheel: boolean): MenuEntry[] =>
  (['kanban', 'gantt', ...(daywheel ? ['daywheel' as const] : [])] as const).filter((as) => canAddView(root, id, as)).map((as) => addViewItem(id, as));

/** A Node or card that holds a note shows it on the phone's note page; a note box already has its text in view (NP3). */
function showNote(root: RawTopic, t: RawTopic | null): MenuEntry[] {
  return t && hasNote(t) && !isNoteAt(root, t.id) ? [{ title: 'Show note', icon: 'file-text', cmd: { do: 'show-note', id: t.id } }] : [];
}

/** Add note, or Edit note: type in the note of this Node where it is (design note-preview.md, "Add note"). */
function writeNote(root: RawTopic, t: RawTopic | null): MenuEntry | null {
  return t && takesNodeNote(root, t.id) ? keyed(nodeNoteItem(t.id, hasNote(t))) : null;
}

/** A phone's Add note: only where there is none yet (a note that is there is read with Show note, and typed in by tapping its page). */
const addNote = (root: RawTopic, t: RawTopic | null): MenuEntry | null => (t && !hasNote(t) ? writeNote(root, t) : null);

/** What a note box, Node or board that shows an .md is for: opening the file, or choosing another for one that is not there. */
const fileFirst = (t: RawTopic, box: Box | undefined): MenuEntry[] => (fileGone(box) ? [chooseNoteItem(t.id)] : [openNoteItem(t.id), ...propsOfFile(t)]);

/** The properties of the file, once its words are here. */
const propsOfFile = (t: RawTopic): MenuEntry[] => (openOf(t) ? [propertiesItem(t.id, propsOf(openOf(t)!.head).length > 0)] : []);

/** A right-click on a boundary's name or edge. */
export const boundaryMenu = (): MenuEntry[] => [RENAME_BOUNDARY, REMOVE_BOUNDARY];

/** A right-click on a connector with the look [look]; null: it stands for more than one, which are changed once they are apart. */
export const connectorMenu = (look: { arrows: Arrows | undefined; colour: number | null | undefined; bent: boolean } | null): MenuEntry[] => (look
  ? [CONNECTOR_TEXT, { ...ARROW_HEAD, sub: arrowItems(look.arrows) }, { ...COLOUR_HEAD, sub: colourItems(look.colour, 'connector-colour') }, ...(look.bent ? [RESET_SHAPE] : []), OTHER_END, '-', REMOVE_CONNECTOR]
  : [OTHER_END]);

/** [entries] with Connect to… for the one thing [ids], or Connect for the two: after the links (the phone's menu has them under More), else before Boundary, else at the end. */
export function withConnect(entries: MenuEntry[], ids: readonly string[]): MenuEntry[] {
  const does = (e: MenuEntry): string => (e !== '-' && 'cmd' in e && e.cmd ? e.cmd.do : ''), all = entries.map(does), item = connectItem(ids);
  const link = Math.max(...['add-link', 'copy-link', 'copy-line-link'].map((x) => all.lastIndexOf(x))), bound = all.indexOf('boundary');
  if (link >= 0) return [...entries.slice(0, link + 1), item, ...entries.slice(link + 1)];
  const holds = (e: MenuEntry): boolean => e !== '-' && 'sub' in e && e.title === MORE_HEAD.title && e.sub.some((x) => does(x) === 'copy-link');
  if (entries.some(holds)) return entries.map((e) => (holds(e) ? { ...(e as Extract<MenuEntry, { sub: MenuEntry[] }>), sub: withConnect((e as { sub: MenuEntry[] }).sub, ids) } : e));
  return bound >= 0 && entries[bound] !== RENAME_BOUNDARY ? [...entries.slice(0, bound), item, ...entries.slice(bound)] : [...entries, ...(entries.length > 0 ? ['-' as const] : []), item];
}

/** [entries] with Pitch from the thing [id]: with what looks at one branch, before what is for the selection; on a boundary after its name. */
export function withPitch(entries: MenuEntry[], id: string): MenuEntry[] {
  let at = entries.findIndex((e) => e === REMOVE_BOUNDARY || (e !== '-' && 'sub' in e && (e.title === BRANCH_HEAD.title || e.title === 'Select')));
  // (A phone's ⋮ has neither: there it comes before Multi-select.)
  if (at < 0) at = entries.findIndex((e) => e !== '-' && !('sub' in e) && e.cmd.do === 'multi-select');
  return at < 0 ? entries : [...entries.slice(0, at), pitchItem(id), ...entries.slice(at)];
}

/** The own menu of box [id] ([entries]) with Pitch from it, first. */
export const withBoxPitch = (entries: MenuEntry[], id: string): MenuEntry[] => [pitchItem(id), '-', ...entries];

/** What a menu shows of one free frame. */
export interface FrameState { id: string; folded: boolean; colour: number | null; canFit: boolean }

/** The same on a free frame ([one]: it alone is selected): it can be copied with what is in it. With others: what the selection takes. */
export const frameMenu = (one: FrameState | null): MenuEntry[] => (one
  ? [RENAME_BOUNDARY, foldBoundaryItem(one.id, one.folded), { ...COLOUR_HEAD, sub: colourItems(one.colour) }, ...(one.canFit ? [FIT_BOUNDARY] : []), '-', keyed(CUT), keyed(COPY), keyed(DUPLICATE), '-', REMOVE_BOUNDARY]
  : [BOUNDARY, { ...COLOUR_HEAD, sub: colourItems(undefined) }, '-', keyed(CUT), keyed(COPY), keyed(DUPLICATE), keyed(DELETE)]);

/** Boundary for the selection [ids]: Nodes under another Node, or things that stand on the space by themselves. */
const boundaryItems = (root: RawTopic, ids: string[]): MenuEntry[] => {
  const bound = canBound(root, ids), tops = new Set(detachedOf(root).map((t) => t.id));
  return [...(bound || ids.some((id) => tops.has(id)) ? [BOUNDARY] : []), ...(bound ? [SUMMARY] : [])];
};

/** The same for a card or a row, which may show one too (EM4), with the way back. */
const fileOfCard = (t: RawTopic | null): MenuEntry[] => (!t || !docOf(t) ? [] : openOf(t) ? [openNoteItem(t.id), ...propsOfFile(t), fileBackItem(t.id)] : [chooseNoteItem(t.id)]);

/**
 * What else [t], whose .md has its words, can be shown as: a note box as a board or as Nodes (when the text has something to
 * make Nodes of), a floating Node or board as a note box. (A Node as a board or a Gantt: inPlaceForms, as for any.)
 */
function fileForms(root: RawTopic, t: RawTopic): MenuEntry[] {
  if (!openOf(t)) return [];
  const note = docOf(t)!.view === 'note';
  if (note ? !hasNodes(t) : !detachedOf(root).includes(t)) return [];
  const other = noteConversions(root, t.id).filter((e) => e !== '-' && 'cmd' in e && e.cmd.do === 'note' && e.cmd.key === (note ? 'map' : 'note'));
  return note ? [kanbanItem(t.id), ...other] : other;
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

/** The menu item [e] as a button of the top bar; [label]: other words than the menu's. */
function button(id: ContextItem['id'], group: ContextItem['group'], e: MenuItem, label = e.title): ContextItem {
  return { id, group, label, icon: e.icon!, cmd: e.cmd };
}

/** A free frame's own switches on the top bar: Rename, Fold, Colour ▸ (Fit to contents and the clipboard are under More). */
export function frameSwitches(f: FrameState): ContextItem[] {
  const fold = foldBoundaryItem(f.id, f.folded);
  return [button('sw-rename', 'box', RENAME_BOUNDARY), button('sw-fold', 'box', fold), { id: 'sw-colour', group: 'box', label: COLOUR_HEAD.title, icon: COLOUR_HEAD.icon, entries: colourItems(f.colour) }];
}

/**
 * The top bar's buttons when only boxes are selected (a view beside a branch, a Sprint or Daywheel box, a free boundary):
 * the box's own switches ([switches], for one box), Fit, taking them away (the box only: the Nodes it shows stay), and More
 * (docs/design/ui-ux-review-2.md, items 1 and 2).
 */
function boxButtons(root: RawTopic, ids: string[], switches: (id: string) => ContextItem[]): ContextItem[] {
  const t = ids.length === 1 ? findTopic(root, ids[0]) : null;
  const away = isViewFrame(t) ? REMOVE_VIEW : isFreeFrame(t) ? REMOVE_BOUNDARY : DELETE;
  return [...(ids.length === 1 ? switches(ids[0]) : []), button('fit', 'box', FIT), button('remove', 'box', away), moreButton()];
}

const moreButton = (): ContextItem => ({ id: 'more', group: 'more', label: MORE_HEAD.title, icon: MORE_HEAD.icon });

/**
 * What the top bar's More lists: the menu [entries] without what the bar [shown] has a button for, one level (More and
 * Branch are opened up, so More never holds another More).
 */
export function barMore(entries: MenuEntry[], shown: readonly ContextItem[]): MenuEntry[] {
  const cmds = new Set<string>(), heads = new Set<string>();
  const take = (es: readonly MenuEntry[]): void => {
    for (const e of es) {
      if (e === '-') continue;
      if ('sub' in e) { heads.add(e.title); take(e.sub); } else cmds.add(JSON.stringify(e.cmd));
    }
  };
  for (const i of shown) {
    if (i.cmd) cmds.add(JSON.stringify(i.cmd));
    if (i.entries) { heads.add(i.label); take(i.entries); }
  }
  const open = (es: readonly MenuEntry[]): MenuEntry[] =>
    es.flatMap((e) => (e !== '-' && 'sub' in e && (e.title === MORE_HEAD.title || e.title === BRANCH_HEAD.title) ? ['-' as const, ...open(e.sub), '-' as const] : [e]));
  const groups: MenuEntry[][] = [[]];
  for (const e of open(entries)) {
    if (e === '-') groups.push([]);
    else if ('sub' in e ? !heads.has(e.title) : !cmds.has(JSON.stringify(e.cmd))) groups[groups.length - 1].push(e);
  }
  return joined(...groups);
}

/**
 * The top bar's buttons while no text is typed (owner choice 5, 2026-12-16): nothing selected, New note, New Node and Paste; else what
 * the selection can do, from the same lists as the right-click menu. [focused]: the Node whose branch alone is shown;
 * [isBox]: is that id drawn as a box, such as a Sprint box (no Node: only the box's own buttons, [boxButtons]); [freeFile]:
 * is it a free picture or file (it takes no sibling and no child, as Enter and Tab do not); [noText]: is it a row of a
 * Gantt, which is not typed in (no Edit either); [switches]: the switches of the box drawn for [id].
 */
export function contextItems(root: RawTopic, boxes: Box[], selectedIds: string[], focused: string | null, isBox: (id: string) => boolean, freeFile: (id: string) => boolean = () => false, noText: (id: string) => boolean = () => false, switches: (id: string) => ContextItem[] = () => []): ContextItem[] {
  // A free frame is a box too; selected with others, the bar is for the others.
  const picked = selectedIds;
  if (selectedIds.length > 0) {
    const frames = new Set(detachedOf(root).filter(isFreeFrame).map((t) => t.id)), rest = selectedIds.filter((id) => !frames.has(id));
    if (rest.length === 0) return boxButtons(root, selectedIds, switches);
    selectedIds = rest;
  }
  if (selectedIds.length === 0) {
    return [
      { id: 'new-note', group: 'new', label: NEW_NOTE.title, icon: NEW_NOTE.icon! },
      { id: 'new-node', group: 'new', label: NEW_NODE.title, icon: NEW_NODE.icon! },
      button('paste', 'new', PASTE),
    ];
  }
  const boxed = selectedIds.filter(isBox).length;
  // Boxes with Nodes: no button takes them away, it would take the Nodes too. (More is the Nodes' menu: a card the map does
  // not draw has none.) Frames picked with boxes go with them: Delete takes everything picked.
  if (boxed && boxed === selectedIds.length) return boxButtons(root, picked, switches);
  if (boxed) return [button('fit', 'box', FIT), ...(selectedIds.some((id) => !isBox(id) && boxes.some((b) => b.id === id)) ? [moreButton()] : [])];
  if (onPageTitle(root, selectedIds)) return [button('edit', 'add', RENAME)];
  const one = selectedIds.length === 1 ? selectedIds[0] : null;
  const t = one ? findTopic(root, one) : null;
  const box = one ? boxes.find((b) => b.id === one) : undefined;
  const isRoot = selectedIds.includes(root.id);
  const out: ContextItem[] = [];
  if (one && !noText(one)) {
    if (!freeFile(one) && docOf(t)?.view !== 'note') {
      // Shorter words than the menu's: the bar has little room.
      out.push(...(wordsHere(t) || !box?.floating ? [button('sibling', 'add', ADD_SIBLING, 'Sibling')] : []), ...(wordsHere(t) ? [button('child', 'add', ADD_CHILD, 'Child')] : []));
    }
    if (!box?.doc || box.doc.state === 'open') out.push(button('edit', 'add', EDIT));
  }
  const st = statusMenu(root, selectedIds);
  if (st && st !== '-' && 'sub' in st) out.push({ id: 'status', group: 'mark', label: st.title, icon: STATUS_HEAD.icon, entries: st.sub });
  const pr = isRoot ? null : priorityMenu(root, selectedIds);
  if (pr && pr !== '-' && 'sub' in pr) out.push({ id: 'priority', group: 'mark', label: pr.title, icon: PRIORITY_HEAD.icon, entries: pr.sub });
  if (tagsItem(root, selectedIds)) out.push(button('tags', 'mark', TAGS, 'Tags'));
  // Fold, one branch alone, fold to a level: for one Node at a time (a board is drawn as a whole, it has no levels).
  if (one && t && !box?.panel) {
    const entries = [...(!isRoot && hasChildren(t) ? [foldItem(t)] : []), ...branchItems(root, t, focused)];
    if (entries.length) out.push({ id: 'branch', group: 'branch', label: BRANCH_HEAD.title, icon: BRANCH_HEAD.icon, entries });
  }
  // A board or a Gantt in place is a box too.
  if (one && box?.panel) out.push(...switches(one), button('fit', 'box', FIT));
  // The rest of the right-click menu, for what is drawn on the map (a card of a board is not: its own menu opens on the card).
  if (selectedIds.some((id) => boxes.some((b) => b.id === id))) out.push(moreButton());
  return out;
}

/**
 * The right-click menu on topic [box]: the items of Desktop Xmind's menu (the XMind research notes (not published),
 * "Desktop Xmind") that this plugin supports, and its own, in the owner's order. [selectedIds] already holds the
 * right-clicked topic.
 */
export function topicMenu(root: RawTopic, boxes: Box[], selectedIds: string[], box: Box, sprints: Sprint[] | null = null, sprintBox = false, lineLink: MenuEntry | null = null, linked: MenuEntry | null = null, picture: MenuEntry | null = null, focused: string | null = null, daywheel = false): MenuEntry[] {
  // [sprintBox]: [box] is drawn as a Sprint box (on the master map); elsewhere its Node gets the usual menu.
  const own = findTopic(root, box.id);
  if (sprintBox && own && isSprintBox(own)) return sprintBoxMenu(own, sprints);
  if (box.page && onPageTitle(root, selectedIds)) return pageTitleMenu();
  const isRoot = selectedIds.includes(root.id);
  const one = selectedIds.length === 1;
  const t = findTopic(root, box.id);
  // The owner's order (2026-12-23): what is right-clicked for stays on the menu, in groups that are easy to keep in mind
  // (links; move or change form; marks, a time among them; the rest); what has a key (Edit, add, clipboard, status,
  // priority, tags) is under More. Empty groups leave no separator.
  // First, what is about the very thing under the pointer: a door's file, a picture inside a Node.
  const first: MenuEntry[] = [];
  if (one && !box.panel && doorOf(t)) first.push(openDoorItem(box.id));
  // (A note box, Node or board that shows an .md: the file, and the way back.)
  const file = one && !!t && docOf(t) !== null;
  if (file) first.push(...fileFirst(t, box));
  if (picture && one) first.push(picture);
  // Edit, Add child, Add sibling: for one Node. A board takes none of them (its keys are swallowed); a note box only Edit
  // (Tab and Enter on it still make a Node of it, but the menu does not advertise that).
  const add: MenuEntry[] = [];
  if (one && !box.panel) {
    if (!box.doc || box.doc.state === 'open') add.push(keyed(EDIT));
    // (Under a Node whose .md is not here nothing can be put: it would not be in the file. A floating Node's sibling goes under it.)
    if (!box.noteLines) add.push(...(wordsHere(t) ? [keyed(ADD_CHILD)] : []), ...(wordsHere(t) || !box.floating ? [keyed(ADD_SIBLING)] : []));
  }
  const clip: MenuEntry[] = [];
  if (!isRoot) clip.push(keyed(CUT));
  clip.push(keyed(COPY), keyed(PASTE));
  if (!isRoot) clip.push(keyed(DUPLICATE), keyed(DELETE));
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
  // (All the boxes, and the free frames when the whole map is looked at.)
  const frames = focused === null ? detachedOf(root).filter(isFreeFrame).map((f) => f.id) : [];
  select.push('-', { title: 'Select All', cmd: { do: 'select', ids: [...frames, ...selectAll(boxes, root.id, isPage(root))] } });
  const levels = one && t && !box.panel ? branchItems(root, t, focused) : [];
  const selectItem: MenuEntry = { title: 'Select', icon: 'mouse-pointer-2', sub: select };
  // Branch only when it holds more than Select (a leaf Node or a note box has no levels: Select sits on the menu itself).
  const branch = [...(!isRoot && !box.panel && t && hasChildren(t) ? [keyed(foldItem(t))] : []), ...levels];
  const selectOrBranch: MenuEntry = branch.length ? { ...BRANCH_HEAD, sub: [...branch, '-', selectItem] } : selectItem;
  // Turn into: another form of this note, board or Node. Reference material is no task, so it is no board either; a board
  // that is open can always be closed. A Note Box becomes one board too (Kanban 6b): its text read as a tree.
  const into: MenuEntry[] = [];
  if (file && docOf(t)!.view === 'note') into.push(...fileForms(root, t));
  else if (one && box.noteLines && canTurnIntoBoard(root, box.id)) {
    into.push(kanbanItem(box.id));
  } else if (one && !box.noteLines) into.push(...inPlaceForms(root, t, box));
  // A board that came from a note can read the note's text by line (Kanban 6c): the headings stay lanes, every other line a card.
  if (one && !file && box.panel && box.floating && displayOf(t!).open && canSplitBoard(root, box.id)) {
    into.push({ title: 'Split by line', icon: 'split', checked: displayOf(t!).split, cmd: { do: 'split-lines', id: box.id, on: !displayOf(t!).split } });
  }
  if (!t || docOf(t) === null) into.push(...noteConversions(root, box.id));
  else if (one && docOf(t)!.view !== 'note') into.push(...fileForms(root, t));
  if (one && canMakeDoc(root, box.id)) into.push(makeFileItem(box.id));
  // Add view: another look at this branch, beside it. A board in place has one too: the branch then shows twice.
  const views: MenuEntry[] = one ? viewItems(root, box.id, daywheel) : [];
  const ref = isRoot ? null : referenceItem(root, selectedIds);
  // The rest, under More: rare, or done by key.
  const rest: MenuEntry[] = [...noteTakeOut(root, box.id)];
  // Who links here (only when somebody does): the same list as the count on the box.
  if (linked && one) rest.push(linked);
  // A Node that stands for another Forma file (map-levels.md, LV2), or stops doing so.
  if (one && t && !box.panel && !box.noteLines) {
    if (doorOf(t)) rest.push(bringBackItem(box.id), findFileItem(box.id), removeDoorItem(box.id));
    else {
      if (canMoveOut(root, box.id)) rest.push(moveOutItem(box.id));
      if (canBeDoor(root, box.id)) rest.push(makeDoorItem(box.id));
    }
  }
  return joined(
    first,
    // Links. A right-click on a line of a note box adds a link to that line (the plain Copy link is to the whole box).
    [one && takesLink(root, t, box) && ADD_LINK, COPY_LINK, one && lineLink, one && !box.panel && !box.noteLines && writeNote(root, t)],
    // Move it, copy it elsewhere, or give it another form.
    [COPY_OUTLINE, !isRoot && docOf(t)?.view !== 'note' && MOVE_TO, file && openOf(t) && fileBackItem(box.id), into.length > 0 && { title: 'Turn into', icon: 'refresh-cw', sub: into }, views.length > 0 && { ...ADD_VIEW_HEAD, sub: views }, ...boundaryItems(root, selectedIds)],
    [!isRoot && whenMenu(root, selectedIds), ...pins, ref, !box.panel && numbersItem(root, selectedIds)],
    [selectOrBranch, { ...MORE_HEAD, sub: joined(add, clip, [st, pr, tags], rest) }],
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

/**
 * Right-click on a card of a board inside the map: the shared items that act on the selection alone, in the same order as
 * the Node menu (what has a key is under More). [edit]: false on a phone's list, which has no card editor and keeps its
 * own flat list. [view]: the box beside the map the card is in; the Node is on the map too, and Open in map goes there.
 */
export function cardMenu(root: RawTopic, selectedIds: string[], sprints: Sprint[] | null = null, edit = true, linked: MenuEntry | null = null, view?: string): MenuEntry[] {
  const one = selectedIds.length === 1;
  // A picture card has no text to edit: it opens full screen, and is not moved to a branch (F3b).
  const picture = one && childPicture(findTopic(root, selectedIds[0])) !== null;
  const link = one ? COPY_LINK : null;
  const linkedHere = one ? linked : null;
  // (The central Node is a row of a Gantt beside it, never a card: nothing cuts, moves or deletes it.)
  const isRoot = selectedIds.includes(root.id);
  const move = picture || isRoot ? null : MOVE_TO;
  const st = statusMenu(root, selectedIds);
  const pr = priorityMenu(root, selectedIds);
  const tags = tagsItem(root, selectedIds);
  const ref = referenceItem(root, selectedIds);
  const lane = laneItem(root, selectedIds, view);
  const inMap = one && view !== undefined ? openInMapItem(selectedIds[0]) : null;
  const pins = sprintItems(root, selectedIds, sprints);
  const timed = selectedIds.some((id) => takesWhen(root, findTopic(root, id)));
  const when = whenMenu(root, selectedIds);
  // A phone's list has no hover: its card shows the note on the note page (NP3).
  const file = one ? fileOfCard(findTopic(root, selectedIds[0])) : [];
  if (!edit) return joined(file, one ? showNote(root, findTopic(root, selectedIds[0])) : [], [one && !picture && addNote(root, findTopic(root, selectedIds[0]))], isRoot ? [COPY, link] : [CUT, COPY, link, DUPLICATE, move], [!isRoot && DELETE], [st, pr, timed && WHEN_PICK, ref, lane, tags], pins, [linkedHere, inMap]);
  const keys: MenuEntry[] = one && !picture ? [EDIT, ADD_SUBTASK] : [];
  return joined(
    picture ? [{ title: 'Open', icon: 'maximize-2', cmd: { do: 'edit' } }] : file,
    [link, one && !picture && writeNote(root, findTopic(root, selectedIds[0])), linkedHere, move, inMap],
    [when, ...pins, ref, lane],
    [{ ...MORE_HEAD, sub: joined(keys, [CUT, COPY, DUPLICATE, DELETE], [st, pr, tags]) }],
  );
}

/**
 * Right-click on a row of a Gantt: what can be done to its Node without typing (a row's words are typed on the map), its
 * time first; in the groups of the Node menu. [view]: the box beside the map the row is in; Open in map goes to the Node.
 */
export function ganttRowMenu(root: RawTopic, selectedIds: string[], sprints: Sprint[] | null = null, linked: MenuEntry | null = null, view = false): MenuEntry[] {
  const one = selectedIds.length === 1, t = one ? findTopic(root, selectedIds[0]) : null;
  // A box beside the central Node lists it as a row: it is not cut, moved or deleted from there either.
  const isRoot = selectedIds.includes(root.id);
  return joined(
    [doorOf(t) && openDoorItem(t!.id), ...fileOfCard(t)],
    [whenMenu(root, selectedIds), ...sprintItems(root, selectedIds, sprints), referenceItem(root, selectedIds)],
    [one && COPY_LINK, one && linked, !isRoot && childPicture(t) === null && MOVE_TO, one && view && openInMapItem(selectedIds[0])],
    [{ ...MORE_HEAD, sub: joined(isRoot ? [COPY] : [CUT, COPY, DUPLICATE, DELETE], [statusMenu(root, selectedIds), priorityMenu(root, selectedIds), tagsItem(root, selectedIds)]) }],
  );
}

/**
 * Desktop right-click on empty space: a new note, a new Node or a paste there; search and the whole map. On the master map ([boxes]): New Sprint here… (while fewer than two
 * Sprints are open), Show Sprint ▸ with the Sprints that have no box, to put one there, and Daywheel here.
 */
/** [turn]: the space can be turned into a page (a mind map), or back into a mind map (a page made from one): src/centre.ts. [share]: it can be shared by a link. [flowchart]: one can be made by clicking here. [pitch]: it can be shown full screen, part by part. */
export function blankMenu(boxes: { canNew: boolean; without: Sprint[]; daywheel?: boolean } | null = null, page = false, turn: 'page' | 'map' | null = null, boundary = false, share = false, flowchart = false, pitch = false): MenuEntry[] {
  const here: MenuEntry[] = [];
  if (boxes?.canNew) here.push({ title: 'New Sprint here…', icon: 'pin', cmd: { do: 'sprint-new', pin: false, here: true } });
  if (boxes && boxes.without.length > 0) {
    here.push({ title: 'Show Sprint', icon: 'pin', sub: boxes.without.map((s): MenuEntry => ({ title: s.ended ? `${s.name} (ended)` : s.name, cmd: { do: 'sprint-show', id: s.id, here: true } })) });
  }
  if (boxes?.daywheel) here.push({ title: 'Daywheel here', icon: 'clock', cmd: { do: 'daywheel-new' } });
  return [
    NEW_NOTE,
    NEW_NODE,
    ...(flowchart ? [NEW_FLOWCHART] : []),
    ...here,
    '-',
    PASTE,
    { title: 'Paste as separate notes', icon: 'clipboard-list', cmd: { do: 'paste-separate' } },
    ADD_NOTE,
    ...(boundary ? [BOUNDARY_HERE] : []),
    '-',
    keyed(SEARCH),
    keyed(FIT_ALL),
    page ? BACK_TO_TOP : RECENTRE,
    ...(turn === 'page' ? [{ title: TURN_INTO_PAGE_LABEL, icon: 'file-text', cmd: { do: 'turn', to: 'page' } } as MenuEntry]
      : turn === 'map' ? [{ title: TURN_BACK_LABEL, icon: 'network', cmd: { do: 'turn', to: 'map' } } as MenuEntry] : []),
    '-',
    ...(pitch ? [pitchItem()] : []),
    ...(share ? [SHARE] : []),
    { title: 'All keys', icon: 'keyboard', cmd: { do: 'keys' }, hint: '?' },
  ];
}

/**
 * The phone's ⋮ menu for the active topic [t], grouped as the desktop's is (UI review 2, M2): marks (no key sets them on a
 * phone, so they stay outside), folding, moving and other forms; the rest is under More. [box]: where it is drawn. A phone
 * draws a board as a list (Kanban on a phone), so a note box offers Turn into Kanban, and a board Turn into Mind Map (the
 * same commands as on a desktop).
 */
export function moreMenu(root: RawTopic, t: RawTopic, multiMode: boolean, box?: Box, linked: MenuEntry | null = null, picture: MenuEntry | null = null, focused: string | null = null, selectedIds: string[] = [t.id], daywheel = false): MenuEntry[] {
  if (t.id === root.id && isPage(root)) return pageTitleMenu();
  const isRoot = t.id === root.id;
  const one = !multiMode;
  const door = doorOf(t) !== null;
  const file = docOf(t) !== null;
  const note = docOf(t)?.view === 'note';
  // First, what is about this very thing: a door's file (map-levels.md, LV2), the .md it shows, its note, a picture in it.
  const first: (MenuEntry | false | null)[] = [
    ...(file && one ? fileFirst(t, box) : []),
    door && openDoorItem(t.id),
    ...showNote(root, t),
    one && !box?.panel && !box?.noteLines && addNote(root, t),
    picture,
  ];
  // A phone picks a time on a sheet (planner-levels.md §5).
  // (As on a desktop, the marks are for all that is selected, and the central Node takes no priority with them.)
  const withRoot = selectedIds.includes(root.id);
  const marks = [statusMenu(root, selectedIds), withRoot ? null : priorityMenu(root, selectedIds), takesWhen(root, t) && WHEN_PICK, tagsItem(root, selectedIds)];
  const folding = [hasChildren(t) && !box?.panel && foldItem(t), ...(one && !box?.panel ? branchItems(root, t, focused) : [])];
  const into: MenuEntry[] = [];
  if (note) { if (one) into.push(...fileForms(root, t)); }
  else if (box?.noteLines && canTurnIntoBoard(root, t.id)) into.push(kanbanItem(t.id));
  else if (box?.panel && !box.noteLines) into.push(...inPlaceForms(root, t, box));
  else if (one && canTurnIntoGantt(root, t)) into.push(ganttItem(t.id));
  if (!file) into.push(...noteConversions(root, t.id));
  else if (one && !note) into.push(...fileForms(root, t));
  if (one && canMakeDoc(root, t.id)) into.push(makeFileItem(t.id));
  const views = one && box ? viewItems(root, t.id, daywheel) : [];
  const change = [
    !isRoot && !hasFileKey(t) && !note && MOVE_TO,
    one && file && openOf(t) && fileBackItem(t.id),
    into.length > 0 && { title: 'Turn into', icon: 'refresh-cw', sub: into },
    views.length > 0 && { ...ADD_VIEW_HEAD, sub: views },
  ];
  const doors: MenuEntry[] = [];
  if (one && !box?.panel && !box?.noteLines) {
    if (door) doors.push(bringBackItem(t.id), findFileItem(t.id), removeDoorItem(t.id));
    else {
      if (canMoveOut(root, t.id)) doors.push(moveOutItem(t.id));
      if (canBeDoor(root, t.id)) doors.push(makeDoorItem(t.id));
    }
  }
  const rest = joined(
    [!withRoot && DUPLICATE],
    boundaryItems(root, selectedIds),
    [!isRoot && referenceItem(root, [t.id]), !box?.panel && numbersItem(root, [t.id])],
    [...noteExtras(one && takesLink(root, t, box)), linked],
    [
      ...(!file ? noteTakeOut(root, t.id) : []),
      goesInNote(t, detachedOf(root).includes(t)) && intoNoteItem(t.id),
      // Xmind offers "reset width" only when the topic has one.
      t.customWidth !== undefined && { title: 'Reset width', icon: 'move-horizontal', cmd: { do: 'reset-width' } },
    ],
    doors,
  );
  return joined(first, marks, folding, change, [multiSelectItem(multiMode), rest.length > 0 && { ...MORE_HEAD, sub: rest }]);
}
