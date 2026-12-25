// Menu items and rendering shared by presentation modes. Pass ViewHost.send to drawMenu.
import type { Menu } from 'obsidian';
import { RawTopic, TopicIndex, MANY_IDS, findTopic, inSummary, indexTopics } from './xmind';
import { canShowNumbers, isNoteAt, noteActions, showsNumbers } from './note';
import { canTakeOut } from './attach/intonote';
import { STATUSES, STATUS_TITLES, canBeBoard, isLane, isLeafDoor, isLeafTask, isReference, manualOf, rolledStatus, underReference } from './board/model';
import { displayOf, isInPlaceView } from './board/display';
import type { Grouping } from './board/projection';
import { viewDisplay, viewLook, viewSource } from './board/branchview';
import { parentOf } from './edit';
import { PRIORITIES, priorityOf, setPriority, type Priority } from './board/priority';
import { addTag } from './tags';
import type { Command, MenuEntry } from './viewhost';
import type { MenuItem } from './core/platform';
import { isViewBox } from './viewbox';
import { hasFileKey } from './filekey';
import { isPage } from './page';
import { childPicture } from './attach/free';
import { linkable } from './note/lines';
import { noteText } from './note/model';
import { readMarkdown } from './note/markdown';
import { ADD_LINK, COPY_LINK, COPY_OUTLINE, PRIORITY_HEAD, STATUS_HEAD, TAGS, WHEN_HEAD, lineLinkItem, openInMapItem } from './menuitems';
import { type WhenChoice, sameWhen, whenChoices, whenOf } from './when';
import { takesWhen } from './whenmarks';
import { type TakenTime, type WrittenTime, writeTime } from './whentake';
import { dayOf } from './core/days';

/** Copy link to line, for block [index] of note [id]; null when the note has no such line or it cannot be linked (a blank line, a table). */
export function copyLineLinkItem(root: RawTopic, id: string, index: number): MenuEntry | null {
  const t = findTopic(root, id);
  if (!t || !isNoteAt(root, id)) return null;
  const b = readMarkdown(noteText(t)).blocks[index];
  return b && linkable(b) ? lineLinkItem(id, index) : null;
}

/**
 * Can topic [t] take a status? Not the central topic, a note box, a Reference Node (it has none), or anything under
 * reference material or part of a summary. A topic with children takes a status by hand (its manual status); Auto sets it back.
 */
export function takesStatus(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return canMarkReference(root, t, index) && !isReference(t) && !underReference(root, t.id, index);
}

/**
 * Can topic [t] be marked as reference material, or turned back? Not the central topic, a note box, a Sprint box or part of a summary (never a task).
 * A Node under reference material can: its own mark is kept (and shown) when the Node above is marked later, and a
 * multi-select that mixes both must not lose the item. Only the status stays out of reach there (takesStatus).
 */
export function canMarkReference(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isViewBox(t) && !hasFileKey(t) && !inSummary(root, t.id, index);
}

/** The Nodes of [ids] that [can] accept; with many ids the map is walked once, not once per id. */
function takers(root: RawTopic, ids: readonly string[], can: (root: RawTopic, t: RawTopic | null, index?: TopicIndex) => boolean): RawTopic[] {
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  const out: RawTopic[] = [];
  for (const id of ids) {
    const t = index ? index.topics.get(id) ?? null : findTopic(root, id);
    if (t && can(root, t, index)) out.push(t);
  }
  return out;
}

/**
 * Status ▸ Backlog, WIP, Done for the selected topics [ids] that can have one (see takesStatus), and Auto for
 * those with child tasks; null when none can. A status is ticked when every one of them shows it.
 */
export function statusMenu(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, takesStatus);
  if (ts.length === 0) return null;
  const sub: MenuEntry[] = STATUSES.map((status) => ({ title: STATUS_TITLES[status], checked: ts.every((t) => rolledStatus(t) === status), cmd: { do: 'status', status } }));
  // (A door that is a leaf here follows its file's tasks with Auto, LV4e part 2.)
  if (ts.some((t) => !isLeafTask(t) || isLeafDoor(t))) {
    sub.push('-', { title: 'Auto', checked: ts.every((t) => (isLeafTask(t) && !isLeafDoor(t)) || manualOf(t) === null), cmd: { do: 'auto' } });
  }
  return { ...STATUS_HEAD, sub };
}

/**
 * When ▸ Today … This quarter, Pick…, No time, for the selected topics [ids] that take a time (whenmarks.ts takesWhen);
 * null when none does. A choice is ticked when every one of them has that time; [today] is shown beside it.
 */
export function whenMenu(root: RawTopic, ids: string[], today: string = dayOf()): MenuEntry | null {
  const ts = takers(root, ids, takesWhen);
  if (ts.length === 0) return null;
  const item = (c: WhenChoice): MenuEntry => ({ title: c.title, checked: ts.every((t) => sameWhen(whenOf(t), c.when)), hint: c.hint, cmd: { do: 'when', when: c.when } });
  return {
    ...WHEN_HEAD,
    sub: [
      // (The year is a choice of the phone's sheet and of Pick….)
      ...whenChoices(today).filter((c) => c.key !== 'year').map(item),
      '-',
      { title: 'Pick…', cmd: { do: 'when-pick' } },
      { title: 'No time', checked: ts.every((t) => whenOf(t) === null), cmd: { do: 'when', when: null } },
    ],
  };
}

/** "Show numbers" on the parent of a numbered list (note/numbers.ts): for one Node at a time. */
export function numbersItem(root: RawTopic, ids: string[]): MenuEntry | null {
  const t = ids.length === 1 ? findTopic(root, ids[0]) : null;
  if (!canShowNumbers(t)) return null;
  return { title: 'Show numbers', icon: 'list-ordered', checked: showsNumbers(t), cmd: { do: 'numbers', on: !showsNumbers(t) } };
}

/** Reference: one tick item for the selected topics [ids]; ticked when all of them are reference material. */
export function referenceItem(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, canMarkReference);
  if (ts.length === 0) return null;
  const on = ts.every((t) => isReference(t));
  return { title: 'Reference', icon: 'bookmark', checked: on, cmd: { do: 'reference', on: !on } };
}

/**
 * How the board directly above [t] groups its rows, or null when there is none. [view]: the box beside the map that [t]
 * was picked in (board/branchview.ts): its board shows the branch and has lanes of its own choice.
 */
function groupingOver(root: RawTopic, t: RawTopic, view?: string): Grouping | null {
  const at = parentOf(root, t.id);
  if (at?.list !== 'attached' || !canBeBoard(root, at.parent)) return null;
  const box = view === undefined ? null : findTopic(root, view);
  // (A Gantt beside its branch has no lanes: its rows offer none.)
  if (box && viewSource(box) !== null) return viewSource(box) === at.parent.id && viewLook(box) !== 'gantt' ? viewDisplay(box).grouping : null;
  const board = displayOf(at.parent);
  return board.open ? board.grouping : null;
}

/** Can [t] show as a lane or a card? It sits directly under a board ([view]: the one of that box) that has lanes on, and is no Reference. */
export function canSetLane(root: RawTopic, t: RawTopic | null, view?: string): t is RawTopic {
  if (!t || isReference(t) || underReference(root, t.id)) return false;
  return (groupingOver(root, t, view) ?? 'none') !== 'none';
}

/** Does the board [t] sits under make every Node a lane (Lanes All)? */
export function laneRuleAll(root: RawTopic, t: RawTopic, view?: string): boolean {
  return groupingOver(root, t, view) === 'all';
}

/** Make lane / Show as card, for one Node directly under a board with lanes. Display only: the map is not touched. */
export function laneItem(root: RawTopic, ids: string[], view?: string): MenuEntry | null {
  if (ids.length !== 1) return null;
  const t = findTopic(root, ids[0]);
  if (!canSetLane(root, t, view)) return null;
  const lane = isLane(t, laneRuleAll(root, t, view));
  return { title: lane ? 'Show as card' : 'Make lane', icon: lane ? 'square' : 'rows-3', cmd: { do: 'lane', on: !lane, ...(view === undefined ? {} : { view }) } };
}

/** Right-click on a lane title of a board: the lane Node's own status (with Auto), Reference mark and Show as card. In a box beside the map ([view]) also Open in map. */
export function laneMenu(root: RawTopic, ids: string[], view?: string): MenuEntry[] {
  return [statusMenu(root, ids), referenceItem(root, ids), laneItem(root, ids, view), view !== undefined && ids.length === 1 && openInMapItem(ids[0])].filter((x): x is MenuEntry => !!x);
}

/** Can topic [t] take a priority? Any but the central topic, a note box, a Sprint box and part of a summary. */
export function takesPriority(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isViewBox(t) && !hasFileKey(t) && !inSummary(root, t.id, index);
}

/** A title that is a Markdown table (drawn as a table, not as words). */
const tableTitle = (t: RawTopic): boolean => {
  const title = t.title ?? '';
  return title.includes('\n') && title.includes('|') && title.includes('-') && readMarkdown(title).blocks.some((b) => b.type === 'table');
};

/**
 * Add link… for Node [t] (drawn as [box] when known): a Node or the central Node whose title is words. Not a note box (it
 * has Ctrl+K and 🔗 while typed in), a board or a Gantt that is open, a Sprint box, a picture Node, or a title that is a table.
 */
export function takesLink(root: RawTopic, t: RawTopic | null, box?: { panel?: boolean }): t is RawTopic {
  return !!t && !box?.panel && !isNoteAt(root, t.id) && !isViewBox(t) && !hasFileKey(t) && !isInPlaceView(root, t) && childPicture(t) === null && !tableTitle(t);
}

/**
 * Can [t] take tags? Any Node, card or note box (the central Node too). Not a page's title (docs/design/page-space.md), a Sprint box, a free picture or file, or what has
 * no place to draw the chips: a board or a Gantt that is open, a picture Node and a Node whose title is a table. A tag a person
 * cannot see could not be found again to take away.
 */
export function takesTags(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return !!t && !(t.id === root.id && isPage(root)) && !isViewBox(t) && !hasFileKey(t) && !(isInPlaceView(root, t) && (displayOf(t).open || !coveredByView(root, t))) && childPicture(t) === null && !tableTitle(t);
}

/** Is [t] a card or a row of a board or a Gantt above it? What it was turned into itself is then not drawn. */
function coveredByView(root: RawTopic, t: RawTopic): boolean {
  for (let at = parentOf(root, t.id); at && at.list !== 'detached'; at = parentOf(root, at.parent.id)) if (isInPlaceView(root, at.parent)) return true;
  return false;
}

/** What was picked from "#waiting", "!1" and a time's words while text was typed (src/tokenpick.ts). */
export interface Picked { tags: string[]; priority: Priority | undefined; time?: TakenTime }

/**
 * Gives [t] the tags, the priority and the time [picked] when it takes them (a note box takes no priority and no time).
 * The caller wraps it in one change. Returns the time as written, for the caller to tell the host (its hour goes into the
 * Daywheel).
 */
export function applyPicked(root: RawTopic, t: RawTopic, picked: Picked | undefined): WrittenTime | null {
  if (!picked) return null;
  if (takesTags(root, t)) for (const name of picked.tags) addTag(t, name);
  if (picked.priority !== undefined && takesPriority(root, t)) setPriority(t, picked.priority);
  return picked.time ? writeTime(t, picked.time, takesWhen(root, t as RawTopic | null)) : null; // (cast: the guard would narrow [t])
}

/** Tags… for the selected topics [ids] that can have tags (design 2026-12-15, tags T2): opens the tag box. */
export function tagsItem(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, takesTags);
  if (ts.length === 0) return null;
  return TAGS;
}

/**
 * Priority ▸ 1, 2, 3, No priority for the selected topics [ids] that can have one (any but the central topic and note
 * boxes); null when none can. An item is ticked when every one of them has it.
 */
export function priorityMenu(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, takesPriority);
  if (ts.length === 0) return null;
  return {
    ...PRIORITY_HEAD,
    sub: [
      ...PRIORITIES.map((priority): MenuEntry => ({ title: `Priority ${priority}`, checked: ts.every((t) => priorityOf(t) === priority), cmd: { do: 'priority', priority } })),
      { title: 'No priority', checked: ts.every((t) => priorityOf(t) === 0), cmd: { do: 'priority', priority: 0 } },
    ],
  };
}

/** The smart paste actions for topic [id] (src/note/), then Copy as outline, [link]: Add link…, then Copy link: in the phone's ⋮ menu. */
export function noteItems(root: RawTopic, id: string, link = false): MenuEntry[] {
  return [...noteTakeOut(root, id), ...noteConversions(root, id), ...noteExtras(link)];
}

/** A note box that is only one picture can give the picture back as a free picture (F2). */
export function noteTakeOut(root: RawTopic, id: string): MenuEntry[] {
  const t = findTopic(root, id);
  return t && isNoteAt(root, id) && canTakeOut(t)
    ? [{ title: 'Take out of note box', icon: 'image', cmd: { do: 'file', key: 'take-out', id } }] : [];
}

/** What turns a note, a map or a Node into another form (note/actions.ts), for the Turn into list of the desktop menu. */
export function noteConversions(root: RawTopic, id: string): MenuEntry[] {
  return noteActions(root, id).map((a): MenuEntry => ({ title: a.title, icon: a.icon, cmd: { do: 'note', key: a.key, id } }));
}

/** Copy as outline, Add link…, Copy link: what the note menu offers besides turning it into another form. */
export function noteExtras(link = false): MenuEntry[] {
  return [COPY_OUTLINE, ...(link ? [ADD_LINK] : []), COPY_LINK];
}

/** [entries] as the app's menu items (core/platform.ts): a picked item runs [run] with its command. */
export function menuItems(entries: MenuEntry[], run: (c: Command) => void): MenuItem[] {
  return entries.map((e): MenuItem => {
    if (e === '-') return { separator: true };
    if ('sub' in e) return { title: e.title, icon: e.icon, items: menuItems(e.sub, run) };
    return { title: e.title, icon: e.icon, checked: e.checked, hint: e.hint, onClick: () => run(e.cmd) };
  });
}

/** An Obsidian without submenus: the items of a submenu follow its greyed title, indented, a submenu inside one under its own greyed title. */
function drawIndented(m: Menu, entries: MenuEntry[], indent: string, run: (c: Command) => void): void {
  for (const s of entries) {
    if (s === '-') continue;
    if ('sub' in s) {
      m.addItem((x) => x.setTitle(`${indent}${s.title}`).setDisabled(true));
      drawIndented(m, s.sub, `${indent}  `, run);
    } else m.addItem((x) => x.setTitle(`${indent}${s.title}`).onClick(() => run(s.cmd)));
  }
}

/** Fills Obsidian menu [m] with [entries]; a picked item runs [run] with its command. */
export function drawMenu(m: Menu, entries: MenuEntry[], run: (c: Command) => void): void {
  for (const e of entries) {
    if (e === '-') { m.addSeparator(); continue; }
    if ('sub' in e) {
      m.addItem((i) => {
        i.setTitle(e.title);
        if (e.icon) i.setIcon(e.icon);
        // setSubmenu is in current Obsidian but not in these type definitions.
        const withSub = i as unknown as { setSubmenu?: () => Menu };
        if (withSub.setSubmenu) drawMenu(withSub.setSubmenu(), e.sub, run);
        else {
          // Older Obsidian: the submenu's items follow, indented, under a greyed title.
          i.setDisabled(true);
          drawIndented(m, e.sub, '  ', run);
        }
      });
      continue;
    }
    m.addItem((i) => {
      i.setTitle(e.title);
      if (e.icon) i.setIcon(e.icon);
      if (e.checked !== undefined) i.setChecked(e.checked);
      i.onClick(() => run(e.cmd));
    });
  }
}
