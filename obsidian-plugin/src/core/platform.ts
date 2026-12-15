// What Forma needs from the app it runs in: Obsidian today (src/obsidian/platform.ts), a browser or desktop app later.
// Interfaces only, nothing here may come from Obsidian. The Daywheel's smaller DaywheelPlatform (planner/platform.ts)
// is made of the same pieces. Step S1 of the standalone plan (docs/progress.md): a shared shape so the other steps (notices and icons, dialogs, links,
// theme, the map shell) can move onto it one by one; nothing reads it yet except the Obsidian adapter and its test.

import type { Files } from './files';

/** Puts the icon `name` (Lucide names, as Obsidian uses) into `el`. */
export type IconFn = (el: HTMLElement, name: string) => void;

/** One line of a context menu. A line with `items` opens a sub menu; `separator` is a thin rule. */
export interface MenuItem {
  title?: string;
  icon?: string;
  checked?: boolean;
  disabled?: boolean;
  separator?: boolean;
  onClick?: () => void;
  items?: MenuItem[];
}

/** Where a menu opens, in screen pixels. */
export interface MenuPoint { x: number; y: number }

/** A small window the platform draws (title, close) around content Forma builds itself with plain DOM. */
export interface DialogContent {
  /** Fill `el`; call `close()` to dismiss. Return a cleanup that runs when the dialog is closed any way. */
  build(el: HTMLElement, close: () => void): void | (() => void);
  title?: string;
}

export interface Dialogs {
  /** Show a dialog. Resolves when it has closed. */
  open(content: DialogContent): Promise<void>;
  /** Pick one of `items` from a searchable list; null when dismissed. */
  pick<T>(items: T[], label: (item: T) => string, placeholder?: string): Promise<T | null>;
  /** Yes or no. */
  confirm(message: string, yes?: string, no?: string): Promise<boolean>;
}

/** A place a link can point at in another file (a note box or a Node). */
export interface LinkTarget { path: string; anchor?: string }

export interface Links {
  /** Open the file (and the place in it) a link names. `newTab` keeps the current screen. */
  open(target: LinkTarget, newTab?: boolean): void;
  /** The file a link text like "Plan" or "folder/Plan" names, as seen from `from`; null when none. */
  resolve(text: string, from: string): string | null;
  /** The shortest link text for `path`, as seen from `from`. */
  textFor(path: string, from: string): string;
}

/** Saved settings (one JSON object, small). */
export interface Settings {
  load(): Promise<Record<string, unknown>>;
  save(data: Record<string, unknown>): Promise<void>;
}

export interface FormaPlatform {
  files: Files;
  /** A short message on screen ("Copied"); `ms` = how long it stays. */
  notice(message: string, ms?: number): void;
  icon: IconFn;
  /** A phone or tablet (touch, soft keyboard). */
  isPhone: boolean;
  menu(items: MenuItem[], at: MenuPoint): void;
  dialogs: Dialogs;
  links: Links;
  settings: Settings;
}
