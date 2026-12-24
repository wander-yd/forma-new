// The edits a card's menu, tick and drag make, as plain functions of the tree: the map's own view runs them on its file
// (viewhost.ts), and a Sprint box runs the very same ones on the joined read of the master map when a card lives in a
// file behind a door (docs/design/master-behind-doors.md §5, LV4c). Each says whether it changed anything. Only calculates.

import { type RawSheet, type RawTopic, MANY_IDS, attached, detachedOf, findTopic, indexTopics } from './xmind';
import { type Status, isLeafDoor, isLeafTask, setManual, setStatusFollowingTasks } from './board/model';
import { takesPriority, takesStatus, takesTags } from './viewmenu';
import { type Priority, setPriority } from './board/priority';
import { addTag, removeTag } from './tags';
import { type Sprint, canPin, openSprints, setSprint } from './sprint/model';
import { type When, setWhen } from './when';
import { takesWhen } from './whenmarks';

/**
 * Gives [status] to the Nodes [ids] that can take one (a leaf takes it as its own, a Node with child tasks by hand; not
 * the central Node, a note box or Reference). Deepest first: a parent compares with what its children show after they
 * took [status] (see setStatusFollowingTasks). [day] is YYYY-MM-DD.
 */
export function statusOn(root: RawTopic, ids: readonly string[], status: Status, day: string): boolean {
  const depth = new Map<string, number>();
  const walk = (t: RawTopic, d: number): void => {
    depth.set(t.id, d);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c, d + 1);
  };
  walk(root, 0);
  const order = [...ids].sort((x, y) => (depth.get(y) ?? 0) - (depth.get(x) ?? 0));
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  let any = false;
  for (const id of order) {
    const t = index ? index.topics.get(id) : findTopic(root, id);
    // (A door that is a leaf here keeps it as its status by hand too: setStatusFollowingTasks, LV4e part 2.)
    if (t && takesStatus(root, t, index) && setStatusFollowingTasks(t, status, day)) any = true;
  }
  return any;
}

/** Status ▸ Auto: the Nodes [ids] with child tasks follow them again (their status by hand goes). */
export function autoOn(root: RawTopic, ids: readonly string[]): boolean {
  let any = false;
  for (const id of ids) {
    const t = findTopic(root, id);
    if (!takesStatus(root, t ?? null)) continue;
    // A door that is a leaf here too: its status by hand goes, it follows its file's tasks; its own status stays (LV4e part 2).
    if ((!isLeafTask(t!) || isLeafDoor(t!)) && setManual(t!, null)) any = true;
  }
  return any;
}

/** Gives [priority] to the Nodes [ids] that can take one. */
export function priorityOn(root: RawTopic, ids: readonly string[], priority: Priority): boolean {
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  let any = false;
  for (const id of ids) {
    const t = (index ? index.topics.get(id) : findTopic(root, id)) ?? null;
    if (takesPriority(root, t, index) && setPriority(t, priority)) any = true;
  }
  return any;
}

/** Gives the time [when] to the Nodes [ids] that take one, or takes it away (null). */
export function whenOn(root: RawTopic, ids: readonly string[], when: When | null): boolean {
  return timesOn(root, new Map(ids.map((id) => [id, when])));
}

/** Gives each Node of [times] that takes a time its own (null: takes it away). */
export function timesOn(root: RawTopic, times: ReadonlyMap<string, When | null>): boolean {
  const index = times.size > MANY_IDS ? indexTopics(root) : undefined;
  let any = false;
  for (const [id, when] of times) {
    const t = (index ? index.topics.get(id) : findTopic(root, id)) ?? null;
    if (takesWhen(root, t, index) && setWhen(t, when)) any = true;
  }
  return any;
}

/** Gives the tag [name] to the Nodes [ids] that take tags, or takes it from them ([on] false). */
export function tagOn(root: RawTopic, ids: readonly string[], name: string, on: boolean): boolean {
  const index = ids.length > MANY_IDS ? indexTopics(root) : undefined;
  let any = false;
  for (const id of ids) {
    const t = index ? index.topics.get(id) : findTopic(root, id);
    if (takesTags(root, t ?? null) && (on ? addTag(t!, name) : removeTag(t!, name))) any = true;
  }
  return any;
}

/**
 * Pins the Nodes [ids] that can be pinned to Sprint [id], or takes their pin off (null). The Sprint must be open in
 * [sheet] (the master map, or its joined read, which has the master map's Sprints), or in [open]: a file behind a door
 * of the master map has none, and puts its Nodes in the master map's (sprint/outside.ts).
 */
export function pinOn(sheet: RawSheet, ids: readonly string[], id: string | null, open: readonly Sprint[] = openSprints(sheet)): boolean {
  if (id !== null && !open.some((s) => s.id === id)) return false;
  let any = false;
  for (const topicId of ids) {
    const t = findTopic(sheet.rootTopic, topicId);
    if (canPin(sheet.rootTopic, t ?? null) && setSprint(t!, id)) any = true;
  }
  return any;
}
