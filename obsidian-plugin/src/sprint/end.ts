// Ending a Sprint (S3, docs/design/sprint-view.md): nothing ends by itself, the person presses End Sprint and says for
// each card that is not done where it goes: the next Sprint (the default), back to Backlog, or stay in this Sprint as a
// record. Under them it lists the P2 Nodes, not ticked: a ticked one goes into the next Sprint and becomes P1 (PP3,
// docs/design/priority-as-time.md). Done cards stay pinned to the ended Sprint, and what it held is written into the Sprint itself when it ends (done, kept, moved), so the
// record does not change when a Node is edited or pinned again later. A Sprint that is over shows no pins and has no board; it is read back with [recordOf] and copied with [recordText]. No view in here.

import { type RawSheet, type RawTopic, attached } from '../xmind';
import { addDays, daysBetween } from '../core/days';
import { STATUS_TITLES, taskOf, TASK_KEY, type TaskInfo } from '../board/model';
import { type Sprint, addSprint, currentSprint, nextSprint, nextSprintName, setSprint, sprintOf, sprintsOf } from './model';
import { type SprintCard, p2For, pinnedCards, rangeText } from './cards';
import { setPriority } from '../board/priority';
import { boxInfo, boxOfSprint, placeNextBox, setBoxLaneCards } from './box';

/** Where a card that is not done goes when its Sprint ends. */
export type Destination = 'next' | 'backlog' | 'keep';

/** A card that left the Sprint when it ended, by the title it had then. */
export interface Moved { title: string; to: 'next' | 'backlog' }

/** What the End Sprint window needs to ask its question. */
export interface EndPlan {
  sprint: Sprint;
  done: SprintCard[];
  /** The cards to choose for: P1 first, then map order. */
  notDone: SprintCard[];
  /** The Sprint made ahead, which starts now; null when there is none. */
  next: Sprint | null;
  /** What "Start Sprint N" would make when there is no next Sprint. */
  following: { name: string; start: string; end: string };
  /** The P2 Nodes that could come into the next Sprint ([next], or the one [following] would make), in map order. */
  p2: SprintCard[];
}

/** What the window answers. [choices] is by Node id; a card with no entry goes to the next Sprint. */
export interface EndInput {
  choices: Record<string, Destination>;
  note?: string;
  /** Make the next Sprint now (when none is made ahead), the same length as this one. Without one, "next" means Backlog. */
  startNext: boolean;
  /** The ids ticked among [EndPlan.p2]: each goes into the next Sprint and becomes P1. Without one, nothing does. */
  bring?: string[];
}

export type EndResult = { ended: Sprint; next: Sprint | null } | { error: 'notcurrent' | 'next' };

// ------------------------------------------------------------------ days

/**
 * The days of the Sprint that follows [s]: the same length, from the day after its end. Ended long after its end ([today]
 * is later than that Sprint would be over), it starts today instead, so the new Sprint is not over before it begins.
 */
export function followingDates(s: Pick<Sprint, 'start' | 'end'>, today: string): { start: string; end: string } {
  const length = daysBetween(s.start, s.end);
  let start = addDays(s.end, 1);
  if (addDays(start, length) < today) start = today;
  return { start, end: addDays(start, length) };
}

/** The name of the Sprint that follows [s]: "Sprint 3" → "Sprint 4" (a name that ends in a number counts on, if that is free), else Sprint N. */
export function followingName(sheet: RawSheet, s: Pick<Sprint, 'name'>): string {
  const m = /^(.*?)(\d+)\s*$/.exec(s.name);
  if (m) {
    const name = `${m[1]}${+m[2] + 1}`;
    if (!sprintsOf(sheet).some((x) => x.name === name)) return name;
  }
  return nextSprintName(sheet);
}

// ------------------------------------------------------------------ ending

/** The Sprint that can be ended is the one that runs (the earliest open one): the one made ahead waits for its turn. */
export function endPlan(sheet: RawSheet, id: string, today: string): EndPlan | null {
  const sprint = currentSprint(sheet);
  if (!sprint || sprint.id !== id) return null;
  const cards = pinnedCards(sheet, id);
  const next = nextSprint(sheet);
  const following = { name: followingName(sheet, sprint), ...followingDates(sprint, today) };
  return {
    sprint,
    done: cards.filter((c) => c.status === 'done'),
    notDone: cards.filter((c) => c.status !== 'done'),
    next,
    following,
    p2: p2For(sheet, next ?? { id: '', ...following }),
  };
}

/** A card that stays in its Sprint, as the record says it: its title with its status, Progress and carried count. */
const keptText = (c: SprintCard): string => {
  const more = [STATUS_TITLES[c.status], c.progress ? `${c.progress.done}/${c.progress.total}` : '', c.carried ? `carried ${c.carried}×` : ''].filter(Boolean).join(' · ');
  return `${c.title} (${more})`;
};

/** Every Node under [t] (not [t] itself). */
function below(t: RawTopic, out: RawTopic[] = []): RawTopic[] {
  for (const c of attached(t)) { out.push(c); below(c, out); }
  return out;
}

/**
 * Ends Sprint [id] on [today] (YYYY-MM-DD): marks it ended with the note, and moves every card that is not done as
 * [input] says. 'next' pins it to the next Sprint (the one made ahead, or a new one when [input.startNext]) and counts it
 * as carried once more; with no next Sprint it goes back to Backlog instead and is not counted. 'backlog' takes the pin
 * off. Either way the pins of its subtasks go too, the card holds them. 'keep' and Done cards stay pinned to the ended
 * Sprint: that is its record. A P2 Node of the plan that is in [input.bring] is pinned to the next Sprint and marked P1;
 * it was never in the ended one, so its record and carried count say nothing of it. Refused, with nothing changed, for a Sprint that is not the one that runs.
 */
export function endSprint(sheet: RawSheet, id: string, input: EndInput, today: string, newId?: string): EndResult {
  const plan = endPlan(sheet, id, today);
  if (!plan) return { error: 'notcurrent' };
  const sprint = plan.sprint;
  // The Sprint to start is made first: if it cannot be made, nothing has changed yet.
  let next = plan.next;
  if (!next && input.startNext) {
    const r = addSprint(sheet, { name: followingName(sheet, sprint), ...followingDates(sprint, today) }, today, newId);
    if (!('sprint' in r)) return { error: 'next' };
    next = r.sprint;
  }
  const cards = plan.notDone;
  sprint.ended = today;
  const note = input.note?.trim();
  if (note) sprint.note = note;
  // What it held, as it is now: the record reads these, not the Nodes, which go on changing.
  sprint.done = plan.done.map((c) => c.title);
  const kept: string[] = [];
  const moved: Moved[] = [];
  const wentNext: string[] = [];
  for (const card of cards) {
    const wish = input.choices[card.topic.id] ?? 'next';
    if (wish === 'keep') { kept.push(keptText(card)); continue; }
    const to: 'next' | 'backlog' = wish === 'next' && next ? 'next' : 'backlog';
    for (const sub of below(card.topic)) if (sprintOf(sub) === id) setSprint(sub, null);
    if (to === 'next') {
      wentNext.push(card.topic.id);
      setSprint(card.topic, next!.id);
      const info: TaskInfo = { ...taskOf(card.topic) };
      info.carried = (typeof info.carried === 'number' ? info.carried : 0) + 1;
      card.topic[TASK_KEY] = info;
    } else {
      setSprint(card.topic, null);
    }
    // A card folded into a note is a stand-in: its record in the note takes what changed.
    if (card.folded) {
      const task = card.topic[TASK_KEY] as Record<string, unknown> | undefined;
      if (task && Object.keys(task).length) card.folded.task = JSON.parse(JSON.stringify(task));
      else delete card.folded.task;
    }
    moved.push({ title: card.title, to });
  }
  if (next) {
    for (const card of plan.p2) {
      if (!input.bring?.includes(card.topic.id)) continue;
      setSprint(card.topic, next.id);
      setPriority(card.topic, 1);
    }
  }
  if (kept.length) sprint.kept = kept;
  if (moved.length) sprint.moved = moved;
  if (next) {
    placeNextBox(sheet, id, next.id);
    carryLanes(sheet, id, next.id, wentNext);
  }
  return { ended: sprint, next };
}

/**
 * A lane that moved to the next Sprint is a lane in its box too (SL1): the ids go last in that box's list, written in the same
 * step. The ended Sprint's box keeps its list: it is what the box showed. No box on either side, nothing to carry.
 */
function carryLanes(sheet: RawSheet, from: string, to: string, went: string[]): void {
  const old = boxOfSprint(sheet, from), ahead = boxOfSprint(sheet, to);
  const lanes = old ? boxInfo(old)?.laneCards ?? [] : [];
  if (!ahead || lanes.length === 0) return;
  const lanesThatWent = went.filter((x) => lanes.includes(x));
  if (lanesThatWent.length) setBoxLaneCards(ahead, lanesThatWent, true);
}

// ------------------------------------------------------------------ the record

/** What an ended Sprint kept: a snapshot taken when it ended. */
export interface SprintRecord {
  sprint: Sprint;
  /** Titles of the cards that were done. */
  done: string[];
  /** Not done, and left pinned here on purpose: title with its status. */
  kept: string[];
  moved: Moved[];
  /** Every card it had: done, kept and moved. */
  total: number;
}

/** The record of an ended Sprint, or null for a Sprint that is open or unknown. */
export function recordOf(sheet: RawSheet, id: string): SprintRecord | null {
  const sprint = sprintsOf(sheet).find((s) => s.id === id);
  if (!sprint || !sprint.ended) return null;
  const done = sprint.done ?? [], kept = sprint.kept ?? [], moved = sprint.moved ?? [];
  return { sprint, done, kept, moved, total: done.length + kept.length + moved.length };
}

/** The record as plain text for Copy, or null when there is none. */
export function recordText(sheet: RawSheet, id: string): string | null {
  const r = recordOf(sheet, id);
  if (!r) return null;
  const lines = [`${r.sprint.name} · ${rangeText(r.sprint)}`];
  if (r.sprint.goal) lines.push(`Goal: ${r.sprint.goal}`);
  lines.push(`Done ${r.done.length} of ${r.total}`);
  for (const t of r.done) lines.push(`✓ ${t}`);
  if (r.kept.length) {
    lines.push('Not done, kept here');
    for (const t of r.kept) lines.push(`- ${t}`);
  }
  const next = r.moved.filter((m) => m.to === 'next'), back = r.moved.filter((m) => m.to === 'backlog');
  if (next.length) { lines.push('Moved to the next Sprint'); for (const m of next) lines.push(`- ${m.title}`); }
  if (back.length) { lines.push('Back to Backlog'); for (const m of back) lines.push(`- ${m.title}`); }
  if (r.sprint.note) lines.push(`Note: ${r.sprint.note}`);
  return lines.join('\n');
}
