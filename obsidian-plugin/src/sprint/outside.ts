// The Sprints of the master map, for a file behind one of its doors (docs/design/master-behind-doors.md §4.6, LV4d): a file
// the master map reaches through doors counts as part of it (owner, 2026-12-18), so its Nodes can be put in a Sprint from
// its own tab. The Sprint list lives in the master map; the pin lives on the Node, in the file the Node is in. This reads
// the master map as saved, follows its doors with the same reads the Sprint box uses (doorsheets.ts) and says whether the
// file of this tab is one it reaches. No page, no Obsidian: the reads are given.

import type { RawSheet } from '../xmind';
import { joinDoors } from '../joined';
import type { DoorSheets } from '../doorsheets';
import { type Sprint, openSprints } from './model';

export interface OutsideDeps {
  /** The vault path of the master map ('' when none is picked). */
  master(): string;
  /** The vault path of the file this tab shows (null: none). */
  own(): string | null;
  /** The master map as saved: its first sheet; null when it cannot be read. */
  readMaster(path: string): Promise<RawSheet | null>;
  /** The reads of the files behind the doors (the same as the Sprint box's). */
  sheets: Pick<DoorSheets, 'read' | 'refresh'>;
  /** What [open] answers changed. */
  changed(): void;
}

export class OutsideSprints {
  private list: Sprint[] | null = null;
  private asked = 0;

  constructor(private readonly d: OutsideDeps) {}

  /** The Sprints open in the master map, current first, while this tab's file is behind a door of it; else null (no Sprint to put a Node in from here). */
  get open(): readonly Sprint[] | null { return this.list; }

  /** Another file is shown in the tab: what was known about the one before is not true of it. Nothing is redrawn (the load draws). */
  reset(): void { this.asked++; this.list = null; }

  /** Reads the master map again and works out whether this tab's file is behind one of its doors. The latest ask wins. Never throws. */
  async refresh(): Promise<void> {
    const ask = ++this.asked;
    const own0 = this.d.own();
    let next: Sprint[] | null = null;
    try {
      const master = this.d.master(), own = this.d.own();
      const stale = (): boolean => ask !== this.asked || this.d.own() !== own;
      if (master !== '' && own && own.toLowerCase() !== master.toLowerCase()) {
        const sheet = await this.d.readMaster(master);
        if (sheet && !stale()) {
          await this.d.sheets.refresh({ path: master, sheet });
          const j = joinDoors({ path: master, sheet }, this.d.sheets.read);
          const open = openSprints(sheet);
          if (j.files.some((f) => f.toLowerCase() === own.toLowerCase()) && open.length > 0) next = open;
        }
      }
    } catch { next = null; }
    if (ask !== this.asked || (own0 !== this.d.own())) return;
    const was = JSON.stringify(this.list), now = JSON.stringify(next);
    this.list = next;
    if (was !== now) this.d.changed();
  }
}
