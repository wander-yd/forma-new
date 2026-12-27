// The master map (Settings, Quick capture) is known by its path, and by the id of its central Node beside it: when no
// file is at the path any more (another program moved it, perhaps while Obsidian was closed), the one map that has that id
// is it (docs/design/standalone-app.md §13). A path that has a file is always believed. No page, no Obsidian.

import { isConflictCopy, syncOriginal } from './store/saves';

export interface MasterHost {
  /** The path kept ('' : none picked) and the id kept with it ('' : not known yet). */
  now(): { path: string; id: string };
  keep(path: string, id: string): Promise<void>;
  exists(path: string): boolean;
  /** The id of the central Node of the map at [path]; null: it cannot be read. */
  idOf(path: string): Promise<string | null>;
  /** The one map whose central Node is [id]; null: none, or more than one. */
  find(id: string): Promise<string | null>;
  tell(message: string): void;
}

/** Which of the maps [paths], all with the master map's central Node, is it: no conflict copy, and a .forma before the .xmind it was made from. */
export function pickMaster(paths: readonly string[]): string | null {
  const real = paths.filter((p) => !isConflictCopy(p) && syncOriginal(p) === null), forma = real.filter((p) => /\.forma$/i.test(p));
  const of = forma.length > 0 ? forma : real;
  return of.length === 1 ? of[0] : null;
}

export class MasterMap {
  private looking: Promise<void> | null = null;
  /** Asked again while it looked: the path may be another by now. */
  private again = false;

  constructor(private readonly host: MasterHost) {}

  /** Learns the id of the master map while its file is there, and finds the file by it when it is not. */
  check(): Promise<void> {
    if (this.looking) { this.again = true; return this.looking; }
    return (this.looking = this.lookAll().finally(() => { this.looking = null; }));
  }

  private async lookAll(): Promise<void> {
    do { this.again = false; await this.look(); } while (this.again);
  }

  private async look(): Promise<void> {
    const { path, id } = this.host.now();
    if (path === '') return;
    if (this.host.exists(path)) {
      const own = await this.host.idOf(path);
      if (own !== null && own !== id && this.host.now().path === path) await this.host.keep(path, own);
      return;
    }
    if (id === '') return;
    const to = await this.host.find(id);
    // (Another one was picked, or it came back, meanwhile.)
    if (to === null || this.host.now().path !== path || this.host.exists(path)) return;
    await this.host.keep(to, id);
    this.host.tell(`the master map was moved: it is ${to} now`);
  }
}
