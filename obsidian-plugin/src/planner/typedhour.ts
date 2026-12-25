// The hour typed in quick capture ("下午 3 点", "3pm") goes into that hour of that day's Daywheel (docs/design/
// todoist-style.md section 3, TD2), as a task dragged into an hour does (hourput.ts): the hour gets the Node's name and
// where it is; the Node has the day already. An hour that has words is not written over: the notice says so and offers
// Put here. The notice's Undo takes the Node and the hour back together, or neither when one was changed since.
// No Obsidian: the Node and the notice are the caller's.

import { addDays } from '../core/days';
import { oneDay, whenLabel } from '../when';
import { type Hour, hourAt, restoreHour, setTask } from './model';
import type { EditResult, SharedDays } from './shareddays';

/** The Node quick capture just made, or the one a title or card gave the time to (TD3). */
export interface TypedNode {
  /** The Forma file it lives in, and its id. */
  file: string;
  id: string;
  /** What the hour is given. */
  name: string;
  /** What it would be given now (Put here comes later); null: the Node is gone. */
  nameNow(): Promise<string | null>;
  /** What the notice starts with, before the day ("Added to Life › Health", "“Call Ann”"). */
  added: string;
  /** What the notice says when only the Node was taken back. */
  undone: string;
  /** Takes it (or its time) back; false (and nothing changes) when it was changed since. */
  undo(): Promise<boolean>;
  /** Goes to it. */
  open(): void;
}

/** The hour typed: [slot] of the day [day] (24 and up: that day's night, in the next day's file). [today]: to say the day. */
export interface TypedSlot { day: string; slot: number; today: string }

export interface HourSaid {
  text: string;
  buttons: { label: 'Put here' | 'Undo' | 'Open'; run(): void }[];
  /** How long it stays; 0: until it is pressed. */
  ms: number;
}

/** The slot of a day that starts at [start] (6 with ☀ / ☾) that hour [hour] of the clock stands in. */
export const slotOf = (hour: number, start: number): number => (hour < start ? hour + 24 : hour);

const clockHour = (slot: number): string => `${String(slot % 24).padStart(2, '0')}:00`;
const saved = (r: EditResult): boolean => r.clashed.length + r.unreadable.length + r.failed.length === 0;

/** Puts [node] into the typed hour and says how that went. Never throws: the Node is saved already. */
export async function putTypedHour(days: SharedDays, node: TypedNode, at: TypedSlot, say: (said: HourSaid) => void): Promise<void> {
  const { day, slot } = at, hour = clockHour(slot);
  let name = node.name;
  const span = `${hour} – ${clockHour(slot + 1)}`;
  const added = `${node.added}, ${whenLabel(oneDay(day), at.today)}`;
  const tell = (text: string): void => say({ text, buttons: [], ms: 6000 });
  const open = { label: 'Open' as const, run: () => node.open() };

  /** The hour as it is now; null: its file cannot be read. */
  const read = async (): Promise<{ was: Hour | undefined } | null> => {
    await days.read(day);
    return days.corrupt(slot < 24 ? day : addDays(day, 1)) ? null : { was: hourAt(days.joined(day), slot) };
  };

  /** Only the Node goes: nothing was put into the hour. */
  const undoNode = async (): Promise<void> => { tell((await node.undo()) ? node.undone : 'The map changed since: nothing undone'); };
  const onlyNode = { label: 'Undo' as const, run: () => void undoNode() };

  const failed = (why: string, retry: boolean): void => say({
    text: `${added}. ${hour} is not in the Daywheel: ${why}.`,
    buttons: [...(retry ? [{ label: 'Put here' as const, run: () => void again() }] : []), onlyNode, open],
    ms: 0,
  });

  /** Both go back, or neither: [was] is what the hour said before. */
  const undoBoth = async (was: Hour | undefined): Promise<void> => {
    try {
      const now = await read();
      const h = now?.was;
      if (!h || h.node?.id !== node.id || h.label !== name.trim() || h.done) return tell(`${hour} in the Daywheel changed since: nothing undone`);
      if (!(await node.undo())) return tell('The map changed since: nothing undone');
      const r = await days.edit(day, restoreHour(days.joined(day), slot, was));
      tell(saved(r) ? node.undone : `${node.undone}, but ${hour} could not be cleared in the Daywheel`);
    } catch {
      tell('Nothing undone: the day could not be read');
    }
  };

  const put = async (): Promise<void> => {
    try {
      const now = await read();
      if (!now) return failed('the day file cannot be read', false);
      const { was } = now;
      const r = await days.edit(day, setTask(days.joined(day), slot, { file: node.file, id: node.id }, name));
      if (!saved(r)) {
        // The Daywheels still hold the hour that was not written: the file is read again, so no later edit writes it.
        await days.read(day);
        return failed('the day could not be saved', true);
      }
      say({
        text: `${added}, ${span}${was?.label ? ` (was “${was.label}”)` : ''}`,
        buttons: [{ label: 'Undo', run: () => void undoBoth(was) }, open],
        ms: was?.label ? 15000 : 8000,
      });
    } catch {
      failed('the day could not be saved', true);
    }
  };

  /** Put here, some time later: the Node may have been renamed or taken out since. */
  async function again(): Promise<void> {
    const now = await node.nameNow().catch(() => null);
    if (now === null) return tell(`The Node is not there any more: ${hour} is left as it is`);
    name = now;
    await put();
  }

  try {
    const now = await read();
    const was = now?.was;
    if (was && (was.label || was.done) && was.node?.id !== node.id) {
      return say({
        text: `${added}. ${hour} ${was.label ? `has “${was.label}”` : 'is ticked'}.`,
        buttons: [{ label: 'Put here', run: () => void again() }, onlyNode, open],
        ms: 20000,
      });
    }
  } catch {
    return failed('the day could not be read', true);
  }
  await put();
}
