// The master map (Settings, Quick capture) is known by its path, and by the id of its central Node beside it: when no
// file is at the path any more (another program moved it, perhaps while Obsidian was closed), the one map that has that id
// is it (docs/design/standalone-app.md §13). A path that has a file is always believed. No page, no Obsidian.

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

export class MasterMap {
  private looking: Promise<void> | null = null;

  constructor(private readonly host: MasterHost) {}

  /** Learns the id of the master map while its file is there, and finds the file by it when it is not. */
  check(): Promise<void> { return (this.looking ??= this.look().finally(() => { this.looking = null; })); }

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
