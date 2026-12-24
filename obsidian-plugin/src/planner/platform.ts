// What the Daywheel screen (app.ts) needs from the app it runs in: Obsidian today (src/obsidian/daywheel.ts),
// a standalone app later. Nothing here may come from Obsidian.

import type { IconFn } from '../core/platform';
import type { SharedDays } from './shareddays';

export type { IconFn };

export interface DaywheelPlatform {
  /** The app's one shared copy of the days (their files too): every Daywheel that is open gets the same one. */
  days: SharedDays;
  /** A short message on screen ("Copied", "could not save"); `ms` = how long it stays. */
  notice(message: string, ms?: number): void;
  icon: IconFn;
  /** A phone or tablet: the soft keyboard is watched (keyboard.ts). */
  isMobile: boolean;
  /** The Daywheel is the screen in front, so Ctrl+Z / Ctrl+Y are for it. */
  isActive(): boolean;
  /** Calls `f` each time the Daywheel comes back on screen (a day file may have synced in). Returns a stop function. */
  onShow(f: () => void): () => void;
}
