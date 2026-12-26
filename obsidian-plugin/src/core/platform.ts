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
  /** The key that does the same, at the right of the row ('Mod' is Ctrl, or Cmd on a Mac). */
  hint?: string;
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
  /** Open the file (and the place in it: the id of a note or Node) a link names. `newTab` keeps the current screen. */
  open(target: LinkTarget, newTab?: boolean): void;
  /** Open what link text like "Plan", "folder/Plan.pdf" or "Plan#Heading" names, as seen from `from` (the app's own rule). */
  follow(link: string, from: string, newTab?: boolean): void;
  /** The file a link text like "Plan" or "folder/Plan" names, as seen from `from`; null when none. */
  resolve(text: string, from: string): string | null;
  /** The shortest link text for `path`, as seen from `from`. */
  textFor(path: string, from: string): string;
  /** The links of the notes that name a place in a file ("Trip.forma#^id", with their own path): from the app's own link index. */
  placeLinks(): { path: string; link: string }[];
  /** The notes that link to the file `path`, from the app's own link index; absent where the app has none. */
  linksTo?(path: string): string[];
  /** The tags used in the vault's notes, as the app lists them ("#idea"); empty when the app has none. */
  tags(): string[];
}

/** A file of the vault (the folder of notes and pictures Forma works in). */
export interface VaultFile {
  path: string;
  /** With the extension ("Plan.forma"). */
  name: string;
  /** Without it ("Plan"). */
  basename: string;
  /** Without the dot, as the app writes it ("forma"). */
  extension: string;
  /** Last change (ms since 1970) and size in bytes: together they say whether a file changed. */
  mtime: number;
  size: number;
}

/** What changed in the vault: a file came, went, was renamed or was saved, or the app's index of links caught up. */
export type VaultEvent = 'create' | 'delete' | 'rename' | 'modify' | 'index';

/** The set of files a map lives among, as links, pictures and attachments see it (file contents: `FormaPlatform.files`). */
export interface Vault {
  /** Every file, or only those with one of `extensions` (lower case, without the dot): a big vault is not copied whole. */
  list(extensions?: string[]): VaultFile[];
  /** The file at `path`, null when there is none. */
  get(path: string): VaultFile | null;
  /** An address a page can load the file from (an image or video tag), null when it has none. */
  url(path: string): string | null;
  /** A free path for a new attachment called `name` made from the file `from`: where the app keeps new attachments. */
  attachmentPath(name: string, from: string): Promise<string>;
  /** Tells `on` when the vault changes (`file` as it was named then, for create, delete and rename). Returns the way to stop. */
  watch(on: (event: VaultEvent, file?: { name: string; path?: string }) => void): () => void;
}

/** Saved settings (one JSON object, small). */
export interface Settings {
  load(): Promise<Record<string, unknown>>;
  save(data: Record<string, unknown>): Promise<void>;
}

/** A web page as it was answered: [type] is its Content-Type, [length] the size the server says (0: it does not say). */
export interface WebPage { status: number; type: string; length: number; bytes: Uint8Array }
/** Asks the web for [url] (HEAD: its headers only, [bytes] empty). Throws when it cannot (no network, blocked). */
export type PageFetch = (url: string, method: 'HEAD' | 'GET') => Promise<WebPage>;

/** What a device can do with a file outside Forma (a file card's menu: Copy file, Show in folder, Open in default app, Share). */
export interface FileOutCaps { copy: boolean; reveal: boolean; open: boolean; share: boolean }

/** Files out to other apps (attach/fileout.ts says what runs where; src/obsidian/fileout.ts does it). `path` is a vault path. */
export interface FileOut {
  caps: FileOutCaps;
  /** Puts the real file on the system clipboard, so that it pastes into another app as a file. Whether it worked. */
  copyFile(path: string): Promise<boolean>;
  /** Shows the file in the system's file manager. */
  reveal(path: string): Promise<boolean>;
  /** Opens the file in the app the system has for it. */
  openDefault(path: string): Promise<boolean>;
  /** Hands the file to the phone's share sheet. */
  share(path: string): Promise<'shared' | 'cancelled' | 'unsupported' | 'failed' | 'toobig'>;
}

/**
 * What Forma uses of PDF.js: only what every version since 3 has, because Obsidian does not say which one it brings
 * (docs/design/read-pdf.md §4). Only attach/pdfpages.ts calls it.
 */
export interface PdfJs {
  /** Opens the PDF in `data`. The bytes are gone for the caller afterwards (they move to PDF.js's own thread). */
  getDocument(from: { data: Uint8Array } & Record<string, unknown>): PdfTask;
}
export interface PdfTask { promise: Promise<PdfDocument>; destroy(): Promise<void> }
export interface PdfDocument { numPages: number; getPage(n: number): Promise<PdfPage> }
export interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: Record<string, unknown>): { promise: Promise<unknown>; cancel(): void };
  cleanup(): unknown;
}
/**
 * PDF.js, and `data`: the address of the folder with the tables it asks for only when a PDF needs them (cmaps/: Chinese
 * and Japanese text without its own font, standard_fonts/, wasm/: some scans). Absent: such text and scans stay empty.
 */
export interface PdfKit { lib: PdfJs; data?: string }
/** Loads PDF.js, the first time a page of a PDF is to be shown. */
export type PdfSource = () => Promise<PdfKit>;

/** The part of FormaPlatform that links, pictures and attachments use: the files' contents, the set of files, links. */
export type VaultPlatform = Pick<FormaPlatform, 'files' | 'vault' | 'links'>;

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
  vault: Vault;
  settings: Settings;
  /** For the titles of pasted links; absent: addresses stay as they are. */
  fetchPage?: PageFetch;
  /** Reads the pages of a PDF; absent: every PDF is a card. */
  pdf?: PdfSource;
}
