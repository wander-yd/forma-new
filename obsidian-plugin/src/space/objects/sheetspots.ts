// The sheets of the Excel and CSV files shown on the space (docs/design/tables-and-excel.md §4, step E2): a file is read
// once (sheet/open.ts) and again when it changes; each frame draws the top left of one sheet, with the sheets' names under
// it when there are more than one. Nothing here writes a file. The free files (files.ts) keep one of these.

import type { Size } from '../../attach/imagesize';
import { MORE_SHEETS, type SheetView, sheetDom } from './sheetdom';
import { sheetBox } from '../../attach/sheetgrid';
import { fileOfTarget } from '../../attach/pdfline';
import { startSheet } from '../../attach/sheetline';
import type { MenuItem, MenuPoint } from '../../core/platform';
import { type SheetFile, type SheetTable, SheetError, openSheetFile } from '../../sheet/open';
import { sheetTooBig, sheetTroubleText } from '../../sheet/model';

export interface SheetSurface {
  /** Where sheets are not shown (a shared link) every such file is a card. */
  readonly supported: boolean;
  phone(): boolean;
  /** The vault file [target] means, null when there is none. [stamp] changes when the file does. */
  file(target: string): { path: string; stamp: string; bytes: number } | null;
  read(path: string): Promise<Uint8Array>;
  /** Which sheet this device left each file at (attach/sheetmemory.ts). */
  readonly memory: { get(map: string, id: string): string | null; set(map: string, id: string, name: string): void };
  /** The path of the space shown. */
  mapPath(): string;
  /** Draws the map again in a moment (a file was read, or another sheet is shown). */
  redraw(): void;
  menu(items: MenuItem[], at: MenuPoint): void;
  /** The time now (ms), for trying a failed read again. */
  now?(): number;
}

/** A file as it was read at [stamp]; [why]: the sentence that says why it cannot be shown. */
interface Read {
  stamp: string;
  done: Promise<void>;
  file: SheetFile | null;
  why: string | null;
  tables: Map<number, SheetTable | string>;
  /** What was shown before the file changed: it stays while the new one is read. */
  before: Read | null;
  /** The bytes could not be had: when it may be tried again (a sync tool may have held the file), else never. */
  again: number;
}

const UNREAD = 'This file could not be read.';
/** A failed read is tried again this long after it (ms). */
const RETRY = 60_000;

const whyOf = (e: unknown): string => (e instanceof SheetError ? e.message : sheetTroubleText('damaged'));

export class SheetSpots {
  private readonly files = new Map<string, Read>();
  /** The link of each frame drawn, by its Node's id. */
  private readonly targets = new Map<string, string>();
  /** The files Show sheet is waiting for: no line shows them yet. */
  private readonly asked = new Set<string>();

  constructor(private readonly s: SheetSurface) {}

  get supported(): boolean { return this.s.supported; }

  private now(): number { return this.s.now ? this.s.now() : Date.now(); }

  /** Is [read] still what there is of the file that is now [stamp]? */
  private fresh(read: Read, stamp: string): boolean { return read.stamp === stamp && this.now() < read.again; }

  /** The read of the file [target] means, as it is now: started when there is none; null when the vault has no such file. */
  private fileOf(target: string): Read | null {
    const at = this.s.file(fileOfTarget(target));
    if (!at) return null;
    const had = this.files.get(at.path);
    if (had && this.fresh(had, at.stamp)) return had;
    const read: Read = { stamp: at.stamp, done: Promise.resolve(), file: null, why: null, tables: new Map(), before: had?.file ? had : (had?.before ?? null), again: Infinity };
    this.files.set(at.path, read);
    read.done = this.load(at, read);
    return read;
  }

  private async load(at: { path: string; bytes: number }, read: Read): Promise<void> {
    const phone = this.s.phone();
    try {
      if (sheetTooBig(at.bytes, phone)) throw new SheetError('toobig');
      let bytes: Uint8Array;
      try { bytes = await this.s.read(at.path); } catch {
        read.why = UNREAD;
        read.again = this.now() + RETRY;
        return;
      }
      read.file = openSheetFile(bytes, at.path, phone);
    } catch (e) {
      read.why = whyOf(e);
    } finally {
      read.before = null;
      if (this.files.get(at.path) === read) this.s.redraw();
    }
  }

  /** Why the file [target] means cannot be shown (it is then drawn as a card that says so), or null. */
  trouble(target: string): string | null {
    const at = this.s.file(fileOfTarget(target));
    const read = at && this.files.get(at.path);
    return read && this.fresh(read, at.stamp) ? read.why : null;
  }

  private table(read: Read, i: number): SheetTable | string {
    let table = read.tables.get(i);
    if (table === undefined) {
      try { table = read.file!.read(i); } catch (e) { table = whyOf(e); }
      read.tables.set(i, table);
    }
    return table;
  }

  /** The sheet Node [id] (its link [target]) shows: the one left on this device, else the link's, else the file's own. */
  private current(id: string, target: string, file: SheetFile): number {
    for (const name of [this.s.memory.get(this.s.mapPath(), id), startSheet(target)]) {
      const i = name === null ? -1 : file.names.indexOf(name);
      if (i >= 0) return i;
    }
    return file.active;
  }

  private view(id: string, target: string, name: string): SheetView {
    const read = this.fileOf(target);
    const shown = read?.file ? read : read?.before;
    if (!shown?.file) return { words: name };
    const at = this.current(id, target, shown.file), table = this.table(shown, at);
    return { names: shown.file.names, at, table: typeof table === 'string' ? null : table, words: typeof table === 'string' ? table : name };
  }

  /** The frame of Node [id], [size] big; [fit] draws it again for another size (a resize drag). */
  draw(doc: Document, id: string, target: string, name: string, size: Size): { face: SVGForeignObjectElement; fit(size: Size): void } {
    this.targets.set(id, target);
    return sheetDom(doc, id, this.view(id, target, name), size, this.s.phone());
  }

  /** The action of a tap at [on]: a sheet's name, or the button that lists them all. Null for anything else. */
  tapAt(on: EventTarget | null): (() => void) | null {
    const tab = on instanceof Element ? on.closest<HTMLElement>('[data-sheet-tab]') : null;
    const id = tab?.closest<HTMLElement>('[data-sheet-id]')?.dataset.sheetId;
    if (!tab || id === undefined) return null;
    return () => {
      const which = tab.dataset.sheetTab!;
      const target = this.targets.get(id), file = target === undefined ? null : this.fileOf(target)?.file;
      if (target === undefined || !file) return;
      if (which !== MORE_SHEETS) { this.show(id, file.names[Number(which)]); return; }
      const r = tab.getBoundingClientRect(), at = this.current(id, target, file);
      this.s.menu(file.names.map((n, i) => ({ title: n, checked: i === at, onClick: () => this.show(id, n) })), { x: r.left, y: r.bottom });
    };
  }

  /** Shows the sheet [name] in Node [id]'s frame; not a change to the file. */
  private show(id: string, name: string): void {
    this.s.memory.set(this.s.mapPath(), id, name);
    this.s.redraw();
  }

  /** The frame that suits the sheet Node [id] shows, null while its file is not read. */
  boxFor(id: string, target: string): Size | null {
    const read = this.fileOf(target);
    if (!read?.file) return null;
    const table = this.table(read, this.current(id, target, read.file));
    return typeof table === 'string' ? null : sheetBox(table, read.file.names, this.s.phone());
  }

  /**
   * For Show sheet: reads the file before anything is written, and says the frame its sheet takes or why it cannot be
   * shown. Null when the screen went meanwhile.
   */
  async shape(id: string, target: string): Promise<{ size: Size } | { why: string } | null> {
    const at = this.s.file(fileOfTarget(target));
    if (!at) return { why: UNREAD };
    // (Asked for by hand: a file that could not be read before is tried again.)
    if (this.files.get(at.path)?.why) this.files.delete(at.path);
    const read = this.fileOf(target)!;
    this.asked.add(at.path);
    await read.done;
    this.asked.delete(at.path);
    if (this.files.get(at.path) !== read) return null;
    if (!read.file) return { why: read.why ?? UNREAD };
    const table = this.table(read, this.current(id, target, read.file));
    return typeof table === 'string' ? { why: table } : { size: sheetBox(table, read.file.names, this.s.phone()) };
  }

  /** Only the files of [targets] are still shown: what was read of the others is let go. */
  keep(targets: readonly string[]): void {
    const paths = new Set(targets.map((t) => this.s.file(fileOfTarget(t))?.path));
    for (const path of [...this.files.keys()]) if (!paths.has(path) && !this.asked.has(path)) this.files.delete(path);
  }

  /** Another file, or the screen goes. */
  reset(): void {
    this.files.clear();
    this.targets.clear();
  }
}
