// A task in an hour of the Daywheel (docs/design/planner-levels.md §4, step B5), for the box in a Forma space and for the
// tab alike: putting it there, and what the Daywheel asks about it afterwards (tick it Done too, go to it). The hour holds
// the task's name and where it is (model.ts HourLink); the task gets the day, as when it is let go on the day. Nothing
// else of it changes by itself. No Obsidian: the map is the caller's (TaskSource).

import { type RawTopic, findTopic } from '../xmind';
import { type Status, rolledStatus } from '../board/model';
import { type When, sameWhen, whenOf } from '../when';
import { takesStatus } from '../viewmenu';
import { plainTitle } from '../note/words';
import { hourPut } from './moves';
import type { DaywheelScreen, HourTasks } from './platform';
import type { Also } from './history';

/** The map the tasks are on, as the caller reads and writes it. */
export interface TaskSource {
  /** The tree with the tasks as it is now; null: none. */
  root(): RawTopic | null;
  /** The Forma file Node [id] lives in. */
  fileOf(id: string): string;
  setTimes(times: ReadonlyMap<string, When | null>): void;
  setStatus(ids: string[], status: Status): void;
  /** Goes to Node [id], which was in [file] when it was put into its hour. */
  go(id: string, file: string): void;
  /** Is it still on screen (an undo of a day may come after it was closed)? */
  alive(): boolean;
}

/** The name an hour gets: the first line of the Node's title, as plain words. */
export const hourName = (t: RawTopic): string => plainTitle(t.title ?? '').split('\n')[0].trim() || 'Untitled';

export function hourTasks(s: TaskSource, timed: HourTasks['timed']): HourTasks {
  const todo = (id: string): string | null => {
    const root = s.root(), t = root && findTopic(root, id);
    return root && t && takesStatus(root, t) && rolledStatus(t) !== 'done' ? hourName(t) : null;
  };
  return {
    todo: (node) => todo(node.id),
    done: (nodes) => {
      const ids = nodes.map((n) => n.id).filter((id) => todo(id) !== null);
      if (ids.length) s.setStatus(ids, 'done');
    },
    go: (node) => s.go(node.id, node.file),
    timed,
  };
}

/**
 * Puts Node [id] into [hour] of [day], shown by [app]: the hour gets its name, and the Node gets the day when its own time
 * does not cover it. One ↶ of the day takes both back. False: it is no task (it takes no time) or it is not there.
 */
export function putInHour(app: DaywheelScreen, s: TaskSource, id: string, hour: number, day: string): boolean {
  const root = s.root(), t = root && findTopic(root, id);
  const put = root && t ? hourPut(root, id, day) : null;
  if (!t || !put) return false;
  let also: Also | undefined;
  if (put.time) {
    const { time, was } = put;
    /** [to] for the Node, unless its time was changed elsewhere since. */
    const give = (from: When | null, to: When | null) => (): void => {
      const now = s.alive() ? s.root() : null, node = now && findTopic(now, id);
      if (node && sameWhen(whenOf(node), from)) s.setTimes(new Map([[id, to]]));
    };
    also = { undo: give(time, was), redo: give(was, time) };
  }
  const saved = app.putTask(hour, { file: s.fileOf(id), id }, hourName(t), also);
  // The time only once the hour is saved: a day that could not be written takes nothing.
  void saved.then((ok) => { if (ok) also?.redo(); });
  return true;
}

/**
 * On a phone nothing is carried: the hours are chosen in the sheet a task's card opens, over its time. Draws them in
 * [el]: each with what it says now, the ones of this task marked. [pick]: one was tapped.
 */
export function drawHourChoices(el: HTMLElement, hours: readonly { hour: number; label: string; task?: string }[], id: string, pick: (hour: number) => void): void {
  const doc = el.ownerDocument;
  const make = <K extends keyof HTMLElementTagNameMap>(into: HTMLElement, tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
    const e = into.appendChild(doc.createElement(tag));
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const box = make(el, 'div', 'fn-hours');
  make(box, 'div', 'fn-hours-head', 'Put in an hour');
  const grid = make(box, 'div', 'fn-hours-grid');
  for (const h of hours) {
    const b = make(grid, 'button', 'fn-hours-hour');
    b.type = 'button';
    b.dataset.hour = String(h.hour);
    b.setAttribute('aria-pressed', String(h.task === id));
    make(b, 'span', '', String(h.hour % 24).padStart(2, '0'));
    make(b, 'small', '', h.label);
    b.addEventListener('click', (e) => { e.stopPropagation(); pick(h.hour); });
  }
}
