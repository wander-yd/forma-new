// What the Tasks tab knows of one Forma file (docs/design/todoist-style.md §4, TD4): its Nodes that have a time, are in a
// Sprint, or carry a priority, a tag or a status (the saved filters and No time list those, TD6), and its open Sprints.
// A plain Node is no task. Nothing here says "today": a file is read once per version (note/linkindex.ts keeps this
// small list, not the file), and the page of a day is made from the lists of all files (today.ts). A door is not followed:
// the file behind it is read as a file of its own, and what a Node with a door in it shows is worked out later (roll.ts).
// Only calculates.

import { type RawSheet, type RawTopic, attached, detachedOf, indexTopics } from '../xmind';
import { doorOf } from '../doorkey';
import { type Status, isLeafTask, isTaskChild, manualOf, rolledStatus, statusOf, taskOf } from '../board/model';
import { type Priority, priorityOf } from '../board/priority';
import { type SprintCard, cardsOf, pinnedCards } from '../sprint/cards';
import { openSprints, sprintOf, sprintsOf } from '../sprint/model';
import { isNoteBox } from '../note/model';
import { keptOf } from '../note/keep';
import { firstLevel } from '../joined';
import { tagsOf } from '../tags';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { takesPriority, takesStatus, takesTags } from '../takes';
import { type Span, type When, DATE_KEY, whenOf } from '../when';
import { takesWhen, timeMarks } from '../whenmarks';
import type { Roll, Top } from './roll';

/** What a task's menu may change. */
export interface Takes { status: boolean; when: boolean; priority: boolean; tags: boolean }

/** A Node with a time, a mark (priority, tag, status) or a card of a Sprint, as a list shows it. */
export interface Task {
  id: string;
  /** Set when it is folded into a note: that note's id. It can be looked at there; nothing of it is changed from a list. */
  note?: string;
  title: string;
  /** The title's line as written, when it is not [title]. */
  written?: string;
  /** The titles of the Nodes above it, joined with ›; '' at the top of the file. */
  path: string;
  /** Index of its main branch (the colour), or -1. */
  area: number;
  tags: string[];
  priority: Priority;
  /** As far as this file says ([roll]: the other files have a say). */
  status: Status;
  progress: { done: number; total: number } | null;
  /** Set when it is a door or has one among its tasks. */
  roll?: Roll;
  /** Its time; null with none (or for one that takes none, a note box). */
  when: When | null;
  /** Its days are not inside those of the Node above. */
  late: boolean;
  /** It has no tasks of its own: it takes a tick. (A door has those of its file.) */
  ticks: boolean;
  /** The Sprint it is pinned to. */
  pin: string | null;
  /** It is a card of that Sprint: no Node above it is pinned to it too. */
  card: boolean;
  takes: Takes;
}

export interface FileTasks {
  /** In map order; the cards of a Sprint that have no time and no mark after them. */
  tasks: Task[];
  /** The Sprints of this file that have not ended. */
  sprints: ({ id: string } & Span)[];
  /** What a door to this file hangs under it. */
  top: Top;
}

const NOTHING: Takes = { status: false, when: false, priority: false, tags: false };

/** The Sprints that Nodes (and cards folded into notes) of the tree are pinned to, but those that ended in this file: their pins are a record. */
function pinnedTo(sheet: RawSheet, topics: Iterable<RawTopic>): Set<string> {
  const out = new Set<string>();
  for (const t of topics) {
    const id = sprintOf(t);
    if (id) out.add(id);
    for (const line of keptOf(t)?.lines ?? []) if (typeof line.task?.sprint === 'string') out.add(line.task.sprint);
  }
  for (const s of sprintsOf(sheet)) if (s.ended) out.delete(s.id);
  return out;
}

/** Is [t] a door that is followed (joined.ts: none on a picture or a box)? */
const leads = (t: RawTopic): boolean => doorOf(t) !== null && !isViewBox(t) && !hasFileKey(t);

/** Tells what each Node with a door in it is made of; null for one without. */
function rolling(root: RawTopic): (t: RawTopic) => Roll | null {
  // Nearly every file has few doors: only what is above one is looked at again.
  const through = new Set<RawTopic>();
  const walk = (t: RawTopic): boolean => {
    let has = leads(t);
    for (const c of attached(t)) if (walk(c) && isTaskChild(c)) has = true;
    for (const f of detachedOf(t)) walk(f);
    if (has) through.add(t);
    return has;
  };
  walk(root);
  const roll = (t: RawTopic): Roll | null => (!through.has(t) ? null : {
    own: statusOf(t), hand: manualOf(t),
    kids: attached(t).filter(isTaskChild).map((c) => roll(c) ?? rolledStatus(c)),
    ...(leads(t) ? { door: doorOf(t)! } : {}),
  });
  return roll;
}

/** What a door to the file with central Node [root] hangs under it: its first level, without the note boxes. */
function topOf(root: RawTopic, roll: (t: RawTopic) => Roll | null): Top {
  const floating = new Set(detachedOf(root));
  return { id: root.id, kids: firstLevel(root).filter((k) => isTaskChild(k) && !(floating.has(k) && isNoteBox(k, true))).map((k) => roll(k) ?? rolledStatus(k)) };
}

export function tasksIn(sheet: RawSheet): FileTasks {
  const root = sheet.rootTopic, index = indexTopics(root);
  const marks = timeMarks(root, '1970-01-01'); // (the words are not used: they depend on the day)
  const found = new Map<string, Task>(), rollOf = rolling(root);
  const task = (c: SprintCard): Task => {
    const t = c.topic, roll = c.folded ? null : rollOf(t);
    return {
      id: t.id, title: c.title, path: c.path, area: c.area, tags: tagsOf(t), priority: c.priority, status: c.status, progress: c.progress,
      ...(c.host === undefined ? {} : { note: c.host }),
      ...(c.written === undefined ? {} : { written: c.written }),
      when: c.folded || marks.has(t.id) ? whenOf(t) : null,
      late: marks.get(t.id)?.late ?? false,
      ticks: !c.folded && !doorOf(t) && isLeafTask(t) && takesStatus(root, t, index),
      pin: sprintOf(t), card: false,
      ...(roll ? { roll } : {}),
      takes: c.folded ? NOTHING : { status: takesStatus(root, t, index), when: takesWhen(root, t, index), priority: takesPriority(root, t, index), tags: takesTags(root, t) },
    };
  };
  const marked = (t: RawTopic): boolean => (priorityOf(t) > 0 || tagsOf(t).length > 0 || taskOf(t).status !== undefined || manualOf(t) !== null) && takesStatus(root, t, index);
  for (const c of cardsOf(sheet, (t) => marks.has(t.id) || marked(t), (line) => whenOf({ id: line.id, [DATE_KEY]: line.more?.[DATE_KEY] }) !== null)) found.set(c.topic.id, task(c));
  for (const id of pinnedTo(sheet, index.topics.values())) {
    for (const c of pinnedCards(sheet, id)) {
      const t = found.get(c.topic.id) ?? task(c);
      t.card = true;
      found.set(t.id, t);
    }
  }
  return { tasks: [...found.values()], sprints: openSprints(sheet).map((s) => ({ id: s.id, start: s.start, end: s.end })), top: topOf(root, rollOf) };
}
