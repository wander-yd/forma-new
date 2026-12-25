// The task fields a topic can carry for the Kanban board (docs: "Forma Kanban board design"), without any
// view: a topic's status (Backlog, WIP, Done), its rank among the other cards, the date it was finished, the
// roll-up of a parent's status from its children, and the badge the map shows. Plain data on a RawTopic, kept in
// one field, formaTask, in content.json next to formaNote and formaSrc. forma.json stays at version 1: the field
// is only ever added, and a Forma that does not know it keeps it when it saves (xmind.ts keeps unknown fields).

import { RawTopic, TopicIndex, attached, detachedOf, summariesOf } from '../xmind';
import { isViewBox } from '../viewbox';
import { hasFileKey } from '../filekey';
import { doorOf } from '../doorkey';

/** The topic field that holds a topic's task data. */
export const TASK_KEY = 'formaTask';

export type Status = 'backlog' | 'wip' | 'done';
export const STATUSES: readonly Status[] = ['backlog', 'wip', 'done'];
export const STATUS_TITLES: Record<Status, string> = { backlog: 'Backlog', wip: 'WIP', done: 'Done' };

/** What formaTask holds. Every field is optional: a topic never touched has none, and counts as Backlog. */
export interface TaskInfo {
  /** Missing means Backlog. */
  status?: Status;
  /** "reference": the Node is reference material, not a task (its whole branch too). Missing means a task. */
  kind?: 'reference';
  /** A Node with child tasks: the status set by hand. Missing means Auto (see rolledStatus). */
  manual?: Status;
  /** Order among the cards of a column (see rankBetween). A card never moved has none and keeps its map order. */
  rank?: string;
  /** The day it entered Done, as YYYY-MM-DD. Present only while the status is done. */
  done?: string;
  /** Hide from board. */
  hidden?: boolean;
  /** Under an open board with lanes: true shows the Node as a lane, false as a card. Missing means by rule. */
  lane?: boolean;
  /** The id of the Sprint this Node is pinned to (src/sprint/model.ts). A card is in one Sprint. */
  sprint?: string;
  /** How many times it was carried to the next Sprint (set when a Sprint ends; not used before S3). */
  carried?: number;
  /** Not used any more (it was reserved for an ISO week before Sprints existed). An old value is kept, never read. */
  week?: string;
  [k: string]: unknown;
}

const isStatus = (s: unknown): s is Status => s === 'backlog' || s === 'wip' || s === 'done';

/** A topic's task fields; {} for none, and for damaged data (a hand-edited file must never break the map). */
export function taskOf(t: RawTopic): TaskInfo {
  const v = t[TASK_KEY];
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as TaskInfo) : {};
}

/** A topic's own status: Backlog when it has none (or one this build does not know). */
export function statusOf(t: RawTopic): Status {
  const s = taskOf(t).status;
  return isStatus(s) ? s : 'backlog';
}

/**
 * A leaf is a card on the board: a topic with no child tasks. Reference children do not count (Kanban PR 4),
 * so a Node whose only children are reference material keeps its own status. A parent's status rolls up.
 */
export function isLeafTask(t: RawTopic): boolean {
  return attached(t).every(c => !isTaskChild(c));
}

/**
 * Does child [c] count as a task of its parent? Not reference material, and not a Node marked formaFile (a picture or
 * file, which is no task anywhere, see filekey.ts). F3b: a picture hung on a card is a picture card on the board, but it
 * changes neither the card's status nor its Progress.
 */
export function isTaskChild(c: RawTopic): boolean {
  return !isReference(c) && !hasFileKey(c);
}

/** A Node marked as reference material. It is not a card, it is not counted, and neither is anything under it. */
export function isReference(t: RawTopic): boolean {
  return taskOf(t).kind === 'reference';
}

/** The status set by hand on a Node with child tasks, or null for Auto. */
export function manualOf(t: RawTopic): Status | null {
  const m = taskOf(t).manual;
  return isStatus(m) ? m : null;
}

/** The display choice for a Node under an open board: true a lane, false a card, null by rule. */
export function laneFlagOf(t: RawTopic): boolean | null {
  const v = taskOf(t).lane;
  return typeof v === 'boolean' ? v : null;
}

/** By rule a Node with child tasks is a lane and a Node without is a card. Lanes All: every Node is a lane. */
export const laneByRule = (t: RawTopic, all = false): boolean => all || !isLeafTask(t);

/** Does the board (lanes on) draw [t] as a lane? The Node's own choice beats the rule. */
export function isLane(t: RawTopic, all = false): boolean {
  return laneFlagOf(t) ?? laneByRule(t, all);
}

/** Shows [t] as a lane or as a card. The field is written only when the choice differs from the rule. */
export function setLane(t: RawTopic, lane: boolean, all = false): boolean {
  const next = lane === laneByRule(t, all) ? null : lane;
  if (laneFlagOf(t) === next) return false;
  const info: TaskInfo = { ...taskOf(t) };
  if (next === null) delete info.lane;
  else info.lane = next;
  writeTask(t, info);
  return true;
}

/** Writes a task-field object back to the topic, or removes the field when nothing is left in it. */
function writeTask(t: RawTopic, info: TaskInfo): void {
  if (Object.keys(info).length === 0) delete t[TASK_KEY];
  else t[TASK_KEY] = info;
}

/**
 * Marks a Node as reference material, or makes it a task again. Its status and rank are kept either way. Reference
 * is no task, so it takes the Node's Sprint pin off, and making it a task again does not bring the pin back.
 */
export function setReference(t: RawTopic, on: boolean): boolean {
  if (isReference(t) === on) return false;
  const info: TaskInfo = { ...taskOf(t) };
  if (on) { info.kind = 'reference'; delete info.sprint; }
  else delete info.kind;
  writeTask(t, info);
  return true;
}

/** Sets the status by hand on a Node with child tasks; null is Back to Auto. Returns whether anything changed. */
export function setManual(t: RawTopic, status: Status | null): boolean {
  if (manualOf(t) === status) return false;
  const info: TaskInfo = { ...taskOf(t) };
  if (status === null) delete info.manual;
  else info.manual = status;
  writeTask(t, info);
  return true;
}

/**
 * The status a topic shows. A leaf: its own status. A parent: its manual status when it has one, otherwise
 * Auto, which reads the status each direct child task shows (a child parent shows its own; a Reference child is
 * left out). All Done means Done. Any WIP, or some Done and some not yet, means WIP. Nothing started, or no
 * tasks at all, means Backlog. A parent's own status field is ignored.
 */
export function rolledStatus(t: RawTopic, hung?: HungOf): Status {
  if (hung ? kidsOf(t, hung).every((c) => !isTaskChild(c)) : isLeafTask(t)) return statusOf(t);
  return manualOf(t) ?? autoStatus(t, hung);
}

/**
 * What a door hangs under it from its file (LV4e part 2): its file's first level, read in place (nothing copied), for
 * the roll-ups of the map's status marks (src/doorjoin.ts statusesThrough). Undefined: nothing (no door, or not joined).
 */
export type HungOf = (t: RawTopic) => readonly RawTopic[] | undefined;

function kidsOf(t: RawTopic, hung?: HungOf): readonly RawTopic[] {
  const h = hung?.(t);
  return h ? [...attached(t), ...h] : attached(t);
}

/** What a Node with child tasks shows when no status is set by hand: all children Done is Done (see rolledStatus). */
export function autoStatus(t: RawTopic, hung?: HungOf): Status {
  return autoOf(kidsOf(t, hung).filter(isTaskChild).map((c) => rolledStatus(c, hung)));
}

/** What the statuses [of] the child tasks make of the Node above them (see rolledStatus). */
export function autoOf(of: readonly Status[]): Status {
  if (of.length > 0 && of.every((s) => s === 'done')) return 'done';
  return of.some((s) => s !== 'backlog') ? 'wip' : 'backlog';
}

/**
 * Progress of a Node with child tasks: how many of its direct child tasks show Done, out of all of them
 * (Reference left out, hidden ones kept). Null for a task with no children, or when there are no tasks.
 */
export function progressOf(t: RawTopic): { done: number; total: number } | null {
  if (isLeafTask(t)) return null;
  let done = 0, total = 0;
  for (const c of attached(t)) {
    if (!isTaskChild(c)) continue;
    total++;
    if (rolledStatus(c) === 'done') done++;
  }
  return total > 0 ? { done, total } : null;
}

/** Sets a status from the map or a board: a task takes it; a Node with child tasks gets it as its manual status. */
export function setTaskStatus(t: RawTopic, status: Status, day: string): boolean {
  // A door that is a leaf here keeps it by hand too, so it wins over its file's tasks (LV4e part 2).
  if (isLeafDoor(t)) return setDoorStatus(t, status === 'backlog' ? null : status, day);
  return isLeafTask(t) ? setStatus(t, status, day) : setManual(t, status);
}

/**
 * [setTaskStatus] for the status menu on the map: a Node with child tasks that is asked for what its children already
 * show stays Auto (or goes back to it) instead of getting a status by hand, so it keeps following them. Only for Done:
 * Done on a branch and everything under it at once does not freeze the parents. Backlog or WIP chosen on purpose stays.
 */
export function setStatusFollowingTasks(t: RawTopic, status: Status, day: string): boolean {
  if (isLeafDoor(t)) return setDoorStatus(t, status === 'backlog' ? null : status, day);
  if (isLeafTask(t)) return setStatus(t, status, day);
  return setManual(t, status === 'done' && autoStatus(t) === 'done' ? null : status);
}

/**
 * Is the Node [id] under reference material (a Reference Node above it), or part of a summary (its Node, or one under it:
 * xmind.ts inSummary)? Such a Node is no task: it has no status and no Progress.
 */
export function underReference(root: RawTopic, id: string, index?: TopicIndex): boolean {
  if (index) {
    // Up from the Node: is any Node above it Reference material, or is it a summary's?
    for (let at = index.parents.get(id); at; at = index.parents.get(at.parent.id)) if (at.list === 'summary' || isReference(at.parent)) return true;
    return false;
  }
  const walk = (t: RawTopic, under: boolean): boolean | null => {
    if (t.id === id) return under;
    const u = under || isReference(t);
    for (const c of [...attached(t), ...detachedOf(t)]) {
      const r = walk(c, u);
      if (r !== null) return r;
    }
    for (const c of summariesOf(t)) {
      const r = walk(c, true);
      if (r !== null) return r;
    }
    return null;
  };
  return walk(root, false) === true;
}

/** Can [t] be turned into an in-place board? Not reference material, not anything under it, not part of a summary, not a Sprint box: those are no tasks. */
export function canBeBoard(root: RawTopic, t: RawTopic | null): t is RawTopic {
  return !!t && !isReference(t) && !isViewBox(t) && !hasFileKey(t) && !underReference(root, t.id);
}

/** The badge the map draws on a topic: null for Backlog, so a map nobody tagged looks exactly as before. */
export function badgeOf(t: RawTopic): Exclude<Status, 'backlog'> | null {
  const s = rolledStatus(t);
  return s === 'backlog' ? null : s;
}

/** What the map draws on a topic: a status, or 'ref' for a Reference Node. */
export type Badge = Exclude<Status, 'backlog'> | 'ref';

/**
 * The badge of every topic under [root] that has one (floating branches too), in one walk: what a redraw uses.
 * A Reference Node gets 'ref'; under it only another Reference Node does (it was marked on purpose). The central topic has none: it is the whole
 * board, and a badge there would only say "something is going on".
 */
export function badgeMap(root: RawTopic, hung?: HungOf): Map<string, Badge> {
  const out = new Map<string, Badge>();
  const walk = (t: RawTopic, underRef: boolean): void => {
    const ref = underRef || isReference(t);
    if (t !== root) {
      // A Node marked Reference on purpose keeps its mark even under another Reference Node; nothing else has a badge there.
      if (isReference(t)) out.set(t.id, 'ref');
      else if (!underRef) {
        const s = rolledStatus(t, hung);
        if (s !== 'backlog') out.set(t.id, s);
      }
    }
    for (const c of attached(t)) walk(c, ref);
    for (const f of detachedOf(t)) walk(f, ref);
  };
  walk(root, false);
  return out;
}

/** Today, the day a task that is Done now was done. */
export { dayOf as today } from '../core/days';

/**
 * Sets a topic's own status. Done records the day it was entered (kept if already Done); leaving Done clears
 * it. Backlog removes the status, and the whole field when nothing else is in it, so an untouched topic leaves
 * no trace. Other fields (rank, and what a newer Forma adds) stay. Returns whether anything changed.
 */
export function setStatus(t: RawTopic, status: Status, day: string): boolean {
  if (statusOf(t) === status) return false;
  const info: TaskInfo = { ...taskOf(t) };
  if (status === 'backlog') delete info.status;
  else info.status = status;
  if (status === 'done') info.done = day;
  else delete info.done;
  if (Object.keys(info).length === 0) delete t[TASK_KEY];
  else t[TASK_KEY] = info;
  return true;
}

/**
 * After an edit: a Node that had child tasks in [before] and has none in [after] (they were deleted, moved away or
 * marked Reference) takes the status it showed as its own, so its card stays in its column and an old status of its
 * own cannot show again. Done takes the latest day one of those tasks was finished, or [day]. Its manual status
 * goes: it means something only with child tasks. A Node that gets its first child task drops a manual status left
 * on it too, so one from long ago never comes back. Every other Node, and a Node made by this edit, is left exactly
 * as it is. So is what takes no status: the central topic, Reference material and what is under it, and a note box
 * ([isNote], asked by id in [after]).
 */
export function settleTasks(before: RawTopic, after: RawTopic, day: string, isNote: (id: string) => boolean = () => false): void {
  const was = new Map<string, RawTopic>();
  const index = (t: RawTopic): void => {
    was.set(t.id, t);
    for (const c of [...attached(t), ...detachedOf(t)]) index(c);
  };
  index(before);
  const walk = (t: RawTopic, reference: boolean): void => {
    const ref = reference || isReference(t);
    const old = was.get(t.id);
    if (old && t !== after && !ref) settle(old, t);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c, ref);
  };
  const settle = (old: RawTopic, t: RawTopic): void => {
    const hadTasks = !isLeafTask(old), hasTasks = !isLeafTask(t);
    if (hadTasks === hasTasks || isNote(t.id)) return;
    if (hadTasks) {
      const shown = rolledStatus(old);
      setStatus(t, shown, day);
      if (shown === 'done') {
        const days = attached(old).filter((c) => isTaskChild(c) && rolledStatus(c) === 'done')
          .map((c) => taskOf(c).done).filter((d): d is string => typeof d === 'string').sort();
        t[TASK_KEY] = { ...taskOf(t), done: days.pop() ?? day };
      }
    }
    setManual(t, null);
  };
  walk(after, false);
}

// ------------------------------------------------------------------ rank

// A rank is a short text that sorts, by plain string comparison, between its neighbours: moving a card
// writes one new rank and no other card changes. Digits are in character-code order (0-9, A-Z, a-z), and a
// rank never ends in the lowest digit, so there is always room before it.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** A rank strictly between [a] and [b] (a < b); null for the start or the end of the column. */
export function rankBetween(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) throw new Error(`rankBetween: ${a} does not sort below ${b}`);
  return between(a ?? '', b);
}

function between(a: string, b: string | null): string {
  if (b !== null) {
    // Same leading digits: keep them and work on what follows (a's missing digits count as the lowest).
    let n = 0;
    while ((a[n] ?? '0') === b[n]) n++;
    if (n > 0) return b.slice(0, n) + between(a.slice(n), b.slice(n));
  }
  const da = a === '' ? 0 : DIGITS.indexOf(a[0]);
  const db = b === null ? DIGITS.length : DIGITS.indexOf(b[0]);
  if (db - da > 1) return DIGITS[Math.round((da + db) / 2)];
  // Neighbouring digits: b's first digit alone sorts between them when b goes on after it; else go deeper after a's.
  if (b !== null && b.length > 1) return b[0];
  return DIGITS[da] + between(a.slice(1), null);
}

/**
 * A door that is a leaf in this file (LV4e part 2): once its file's tasks hang under it (src/joined.ts) its status comes
 * from them, so a status given to it by hand is kept as its status by hand (`manual`) as well as its own status.
 */
export function isLeafDoor(t: RawTopic): boolean {
  return doorOf(t) !== null && isLeafTask(t);
}

/** Gives leaf door [t] [status] by hand (null: none, it follows its file's tasks; its own status is then Backlog). */
export function setDoorStatus(t: RawTopic, status: Status | null, day: string): boolean {
  const hand = setManual(t, status);
  return setStatus(t, status ?? 'backlog', day) || hand;
}

/** Gives [status] to a door, or a Node with one among its tasks, whose tasks make [auto] with the files behind doors: by hand only when it differs. */
export function setStatusOver(t: RawTopic, status: Status, auto: Status, day: string): boolean {
  const hand = status === auto ? null : status;
  return isLeafDoor(t) ? setDoorStatus(t, hand, day) : setManual(t, hand);
}
