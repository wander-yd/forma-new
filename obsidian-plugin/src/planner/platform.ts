// What the Daywheel screen (app.ts) needs from the app it runs in: Obsidian today (src/obsidian/daywheel.ts),
// a standalone app later. Nothing here may come from Obsidian.

import type { IconFn } from '../core/platform';
import type { SharedDays } from './shareddays';
import type { HourLink } from './model';
import type { Also } from './history';

export type { IconFn };

export interface DaywheelPlatform {
  /** The app's one shared copy of the days (their files too): every Daywheel that is open gets the same one. */
  days: SharedDays;
  /** A short message on screen ("Copied", "could not save"); `ms` = how long it stays. */
  notice(message: string, ms?: number): void;
  icon: IconFn;
  /** A phone or tablet: the soft keyboard is watched (keyboard.ts). */
  isMobile: boolean;
  /** The Daywheel is what is being used, so Ctrl+Z / Ctrl+Y are for it. */
  isActive(): boolean;
  /** Calls `f` each time the Daywheel comes back on screen (a day file may have synced in). Returns a stop function. */
  onShow(f: () => void): () => void;
  /**
   * It is a box in a Forma space: open for days, so showing today it goes on to the next day by itself; and the map keeps
   * the text being typed clear of a phone's keyboard, so its own list does not (keyboard.ts).
   */
  inMap?: boolean;
  /** It was closed. */
  closed?(): void;
  /** The time levels around it (levelscreen.ts), where it has them. */
  levels?: DaywheelLevels;
}

/** What the time levels put in a Daywheel: their path stands in its bar, instead of its own date and arrows. */
export interface DaywheelLevels {
  head: HTMLElement;
  /** The tasks of the day, over the list of its hours. */
  tasks: HTMLElement;
  /** What stands in the place of the Daywheel while no day is shown. */
  page: HTMLElement;
  /** It shows [date] now ([corrupt]: its file cannot be read). */
  shown(date: string, corrupt: boolean): void;
  /** The tasks of the map that hours were given (planner B5). */
  links?: HourTasks;
}

/** What a Daywheel asks about the tasks its hours were given. */
export interface HourTasks {
  /** The title of the task when it can still be marked Done; null: it is Done, or it is not there. */
  todo(node: HourLink): string | null;
  /** Marks them Done. */
  done(nodes: HourLink[]): void;
  /** Goes to it on the map. */
  go(node: HourLink): void;
  /** The hours of [date] each task has, by its id (its card says them). */
  timed(date: string, hours: ReadonlyMap<string, number[]>): void;
}

/** A Daywheel inside something else (a box in a Forma space, mapview/daywheelbox.ts), as that sees it. */
export interface DaywheelScreen {
  open(): Promise<void>;
  /** Stops it; what was typed is saved. */
  close(): void;
  /** Is the point of the page on the wheel (with the room around it)? */
  onWheel(x: number, y: number): boolean;
  /** A tap on the wheel there, with no tool: picks an hour or a Quarter for the list. */
  tap(x: number, y: number): void;
  /** Shows [date]. */
  go(date: string): Promise<void>;
  /** Today as the Daywheel counts it: with Sun/Night a day starts at 06:00. */
  today(): string;
  /** The hours of the list on the day shown, with what each says and the id of its task; none when it cannot be written. */
  listHours(): { hour: number; label: string; task?: string }[];
  /** The hour at a point of the page (a row of the list, a piece of the wheel); null: none. */
  hourUnder(x: number, y: number): number | null;
  /** Marks [hour] as where a carried task would land; null: no mark. */
  markHour(hour: number | null): void;
  /** [hour] is for task [node], named [title]: one step of the day's undo, and [also] goes back and forth with it. */
  putTask(hour: number, node: HourLink, title: string, also?: Also): Promise<boolean>;
}

/** What the app gives a map screen to make one: the days, icons and settings are the app's; when it is in use and in front, the caller's. */
export type DaywheelMaker = (root: HTMLElement, o: {
  /** The keys are for it (Ctrl+Z / Ctrl+Y). */
  active(): boolean;
  onShow(f: () => void): () => void;
  levels?: DaywheelLevels;
}) => DaywheelScreen;
