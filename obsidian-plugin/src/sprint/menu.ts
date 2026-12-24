// The Sprint entries of the right-click menus: Add to Sprint, Add to next Sprint, Remove from Sprint, and New Sprint…
// when there is none yet. Only on the master map (the first version of Sprints takes that one file).

import { RawTopic, findTopic } from '../xmind';
import type { MenuEntry } from '../viewhost';
import { priorityMenu, statusMenu, tagsItem, whenMenu } from '../viewmenu';
import { type Sprint, canPin, sprintOf } from './model';
import { boxInfo } from './box';
import { ADD_SUBTASK, DELETE } from '../menuitems';

/**
 * The entries for the selected Nodes [ids] of the tree under [root]. [open] are the Sprints open in this file, current
 * first (openSprints); null when this file is not the master map, and then there are no entries. Each entry says what it
 * does for this selection: Remove when every Node that can be pinned is in that Sprint already, else Add.
 */
export function sprintItems(root: RawTopic, ids: string[], open: Sprint[] | null): MenuEntry[] {
  if (!open) return [];
  const ts = ids.map((id) => findTopic(root, id)).filter((t): t is RawTopic => canPin(root, t));
  if (ts.length === 0) return [];
  if (open.length === 0) return [{ title: 'New Sprint…', icon: 'pin', cmd: { do: 'sprint-new', pin: true } }];
  return open.slice(0, 2).map((sprint, i): MenuEntry => {
    const all = ts.every((t) => sprintOf(t) === sprint.id);
    const where = i === 0 ? 'Sprint' : 'next Sprint';
    return all
      ? { title: `Remove from ${where}`, icon: 'pin-off', cmd: { do: 'sprint-pin', sprint: null } }
      : { title: `Add to ${where}`, icon: 'pin', cmd: { do: 'sprint-pin', sprint: sprint.id } };
  });
}

/**
 * Right-click on a card of a Sprint box, for the selected cards [ids] (they are all in the Sprint): Status and Priority
 * as on a board, Show as lane / Show as card ([lane]: SL1), Add subtask for one ([add]: it can have one), Remove from Sprint, and Open in map for one card. On a
 * subtask ([subtask]: [ids] is that one subtask) there is no Remove from Sprint: its card holds it, not a pin.
 */
export function sprintCardMenu(root: RawTopic, ids: string[], opts: { add?: boolean; subtask?: boolean; lane?: { box: string; ids: string[]; on: boolean } } = {}): MenuEntry[] {
  const m: MenuEntry[] = [];
  const st = statusMenu(root, ids);
  if (st) m.push(st);
  const pr = priorityMenu(root, ids);
  if (pr) m.push(pr);
  const when = whenMenu(root, ids);
  if (when) m.push(when);
  const tags = tagsItem(root, ids);
  if (tags) m.push(tags);
  if (opts.add && ids.length === 1) m.push(ADD_SUBTASK);
  // Show as lane / Show as card: only how the box draws these cards (SL1); the map and the boards stay as they are.
  if (opts.lane) m.push({ title: opts.lane.on ? 'Show as lane' : 'Show as card', icon: opts.lane.on ? 'rows' : 'square', cmd: { do: 'sprint-lane', ...opts.lane } });
  if (!opts.subtask) m.push({ title: 'Remove from Sprint', icon: 'pin-off', cmd: { do: 'sprint-pin', sprint: null } });
  if (ids.length === 1) m.push({ title: 'Open in map', icon: 'map', cmd: { do: 'board-open', id: ids[0] } });
  return m;
}

/**
 * Right-click on a Sprint box (not on a card): End Sprint… for the Sprint that runs ([open] are the open Sprints,
 * current first), and Delete, which takes the box away and leaves the Sprint and its pins. A box is no Node of the
 * map: no Cut, Copy, Paste, status or the like.
 */
export function sprintBoxMenu(box: RawTopic, open: Sprint[] | null): MenuEntry[] {
  const info = boxInfo(box);
  const m: MenuEntry[] = [];
  if (info && open?.[0]?.id === info.sprint) m.push({ title: 'End Sprint…', icon: 'flag', cmd: { do: 'sprint-end', id: info.sprint } }, '-');
  m.push(DELETE);
  return m;
}

/**
 * Right-click on a card of the time levels (a Daywheel box), for the selected cards [ids]: Status, Priority, When, Tags,
 * Add to Sprint or Remove from Sprint as on the map ([open]: the open Sprints), and Open in map for one card.
 */
export function timeCardMenu(root: RawTopic, ids: string[], open: Sprint[] | null): MenuEntry[] {
  const m = sprintCardMenu(root, ids, { subtask: true });
  m.splice(ids.length === 1 ? m.length - 1 : m.length, 0, ...sprintItems(root, ids, open));
  return m;
}
