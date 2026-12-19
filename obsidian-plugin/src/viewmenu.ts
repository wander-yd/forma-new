// Menu items and rendering shared by presentation modes. Pass ViewHost.send to drawMenu.
import type { Menu } from 'obsidian';
import { RawTopic, TopicIndex, MANY_IDS, findTopic, indexTopics } from './xmind';
import { isNoteAt, noteActions } from './note';
import { canTakeOut } from './attach/intonote';
import { STATUSES, STATUS_TITLES, canBeBoard, isLane, isLeafTask, isReference, manualOf, rolledStatus, underReference } from './board/model';
import { displayOf } from './board/display';
import { parentOf } from './edit';
import { PRIORITIES, priorityOf, setPriority, type Priority } from './board/priority';
import { addTag } from './tags';
import type { Command, MenuEntry } from './viewhost';
import type { MenuItem } from './core/platform';
import { isSprintBox } from './sprintboxkey';
import { hasFileKey } from './filekey';
import { isPage } from './page';
import { childPicture } from './attach/free';
import { linkable } from './note/lines';
import { noteText } from './note/model';
import { readMarkdown } from './note/markdown';

export const CUT: MenuEntry = { title: 'Cut', icon: 'scissors', cmd: { do: 'cut' } };
export const COPY: MenuEntry = { title: 'Copy', icon: 'copy', cmd: { do: 'copy' } };
export const DUPLICATE: MenuEntry = { title: 'Duplicate', icon: 'copy-plus', cmd: { do: 'duplicate' } };
export const DELETE: MenuEntry = { title: 'Delete', icon: 'trash-2', cmd: { do: 'delete' } };
/** Copy picture: the picture [target] (the file, as its embed line names it) alone on the clipboard, for a picture inside a Node or a note box. */
export const copyPictureItem = (target: string): MenuEntry => ({ title: 'Copy picture', icon: 'image', cmd: { do: 'copy-picture', target } });
export const COPY_LINK: MenuEntry = { title: 'Copy link', icon: 'link', cmd: { do: 'copy-link' } };
/** Opens the selected Node's title for typing with the link box (A3, design node-title-editing.md). */
export const ADD_LINK: MenuEntry = { title: 'Add link…', icon: 'link', cmd: { do: 'add-link' } };
/** Copy link to line, for block [index] of note [id]; null when the note has no such line or it cannot be linked (a blank line, a table). */
export function copyLineLinkItem(root: RawTopic, id: string, index: number): MenuEntry | null {
  const t = findTopic(root, id);
  if (!t || !isNoteAt(root, id)) return null;
  const b = readMarkdown(noteText(t)).blocks[index];
  return b && linkable(b) ? { title: 'Copy link to line', icon: 'link', cmd: { do: 'copy-line-link', id, index } } : null;
}

export const COPY_OUTLINE: MenuEntry = { title: 'Copy as outline', icon: 'list-ordered', cmd: { do: 'copy-outline' } };

/**
 * Can topic [t] take a status? Not the central topic, a note box, a Reference Node (it has none), or anything under
 * reference material. A topic with children takes a status by hand (its manual status); Auto sets it back.
 */
export function takesStatus(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return canMarkReference(root, t, index) && !isReference(t) && !underReference(root, t.id, index);
}

/**
 * Can topic [t] be marked as reference material, or turned back? Not the central topic, a note box or a Sprint box.
 * A Node under reference material can: its own mark is kept (and shown) when the Node above is marked later, and a
 * multi-select that mixes both must not lose the item. Only the status stays out of reach there (takesStatus).
 */
export function canMarkReference(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isSprintBox(t) && !hasFileKey(t);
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
  if (ts.some((t) => !isLeafTask(t))) {
    sub.push('-', { title: 'Auto', checked: ts.every((t) => isLeafTask(t) || manualOf(t) === null), cmd: { do: 'auto' } });
  }
  return { title: 'Status', icon: 'circle-dot', sub };
}

/** Reference: one tick item for the selected topics [ids]; ticked when all of them are reference material. */
export function referenceItem(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, canMarkReference);
  if (ts.length === 0) return null;
  const on = ts.every((t) => isReference(t));
  return { title: 'Reference', icon: 'bookmark', checked: on, cmd: { do: 'reference', on: !on } };
}

/** Can [t] show as a lane or a card? It sits directly under a board that has lanes on, and is no Reference. */
export function canSetLane(root: RawTopic, t: RawTopic | null): t is RawTopic {
  if (!t || isReference(t)) return false;
  const at = parentOf(root, t.id);
  if (at?.list !== 'attached') return false;
  const board = displayOf(at.parent);
  return board.open && board.grouping !== 'none' && !underReference(root, t.id) && canBeBoard(root, at.parent);
}

/** Does the board [t] sits under make every Node a lane (Lanes All)? */
export function laneRuleAll(root: RawTopic, t: RawTopic): boolean {
  const at = parentOf(root, t.id);
  return !!at && at.list === 'attached' && displayOf(at.parent).grouping === 'all';
}

/** Make lane / Show as card, for one Node directly under a board with lanes. Display only: the map is not touched. */
export function laneItem(root: RawTopic, ids: string[]): MenuEntry | null {
  if (ids.length !== 1) return null;
  const t = findTopic(root, ids[0]);
  if (!canSetLane(root, t)) return null;
  const lane = isLane(t, laneRuleAll(root, t));
  return { title: lane ? 'Show as card' : 'Make lane', icon: lane ? 'square' : 'rows-3', cmd: { do: 'lane', on: !lane } };
}

/**
 * [entries] with their Status ▸ made again from [shown], this file's joined read (a door's status comes from its file's
 * tasks there, LV4e part 2), for the Nodes [ids] it acts on: its ticks then agree with the marks on the map. Only read.
 */
export function statusAsShown(entries: MenuEntry[], shown: RawTopic, ids: string[]): MenuEntry[] {
  return entries.map((e) => (typeof e === 'object' && 'sub' in e && e.title === 'Status' && e.icon === 'circle-dot' ? statusMenu(shown, ids) ?? e : e));
}

/** Right-click on a lane title of a board: the lane Node's own status (with Auto), Reference mark and Show as card. */
export function laneMenu(root: RawTopic, ids: string[]): MenuEntry[] {
  return [statusMenu(root, ids), referenceItem(root, ids), laneItem(root, ids)].filter((x): x is MenuEntry => !!x);
}

/** Can topic [t] take a priority? Any but the central topic, a note box and a Sprint box. */
export function takesPriority(root: RawTopic, t: RawTopic | null, index?: TopicIndex): t is RawTopic {
  return !!t && t.id !== root.id && !isNoteAt(root, t.id, index) && !isSprintBox(t) && !hasFileKey(t);
}

/** A title that is a Markdown table (drawn as a table, not as words). */
const tableTitle = (t: RawTopic): boolean => {
  const title = t.title ?? '';
  return title.includes('\n') && title.includes('|') && title.includes('-') && readMarkdown(title).blocks.some((b) => b.type === 'table');
};

/**
 * Add link… for Node [t] (drawn as [box] when known): a Node or the central Node whose title is words. Not a note box (it
 * has Ctrl+K and 🔗 while typed in), a board that is open, a Sprint box, a picture Node, or a title that is a table.
 */
export function takesLink(root: RawTopic, t: RawTopic | null, box?: { panel?: boolean }): t is RawTopic {
  return !!t && !box?.panel && !isNoteAt(root, t.id) && !isSprintBox(t) && !hasFileKey(t) && !displayOf(t).open && childPicture(t) === null && !tableTitle(t);
}

/**
 * Can [t] take tags? Any Node, card or note box (the central Node too). Not a page's title (docs/design/page-space.md), a Sprint box, a free picture or file, or what has
 * no place to draw the chips: a board that is open, a picture Node and a Node whose title is a table. A tag a person
 * cannot see could not be found again to take away.
 */
export function takesTags(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return !!t && !(t.id === root.id && isPage(root)) && !isSprintBox(t) && !hasFileKey(t) && !displayOf(t).open && childPicture(t) === null && !tableTitle(t);
}

/** What was picked from "@waiting" and "!1" while text was typed (src/tokenpick.ts). */
export interface Picked { tags: string[]; priority: Priority | undefined }

/** Gives [t] the tags and the priority [picked] when it takes them (a note box takes no priority). The caller wraps it in one change. */
export function applyPicked(root: RawTopic, t: RawTopic, picked: Picked | undefined): void {
  if (!picked) return;
  if (takesTags(root, t)) for (const name of picked.tags) addTag(t, name);
  if (picked.priority !== undefined && takesPriority(root, t)) setPriority(t, picked.priority);
}

/** Tags… for the selected topics [ids] that can have tags (design 2026-12-15, tags T2): opens the tag box. */
export function tagsItem(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, takesTags);
  if (ts.length === 0) return null;
  return { title: 'Tags…', icon: 'tag', cmd: { do: 'tags' } };
}

/**
 * Priority ▸ 1, 2, 3, No priority for the selected topics [ids] that can have one (any but the central topic and note
 * boxes); null when none can. An item is ticked when every one of them has it.
 */
export function priorityMenu(root: RawTopic, ids: string[]): MenuEntry | null {
  const ts = takers(root, ids, takesPriority);
  if (ts.length === 0) return null;
  return {
    title: 'Priority', icon: 'flag',
    sub: [
      ...PRIORITIES.map((priority): MenuEntry => ({ title: `Priority ${priority}`, checked: ts.every((t) => priorityOf(t) === priority), cmd: { do: 'priority', priority } })),
      { title: 'No priority', checked: ts.every((t) => priorityOf(t) === 0), cmd: { do: 'priority', priority: 0 } },
    ],
  };
}

/** The smart paste actions for topic [id] (src/note/), then Copy as outline, [link]: Add link…, then Copy link: in both topic menus. */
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
