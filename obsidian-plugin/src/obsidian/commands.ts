// Registers Forma's command list (src/commands.ts) with Obsidian. Obsidian's `addCommand` is handed in, so this file has
// no run time import of Obsidian and can be tested with a stand-in.

import type { FormaCommand } from '../commands';

/** The part of Obsidian's Command that Forma fills in. */
export interface ObsidianCommand {
  id: string;
  name: string;
  hotkeys?: FormaCommand['hotkeys'];
  callback?: () => void;
  checkCallback?: (checking: boolean) => boolean | void;
}

/** A command that always applies gets a `callback`; one that sometimes does a `checkCallback`, as Obsidian asks. */
export function registerCommands(add: (c: ObsidianCommand) => unknown, list: FormaCommand[]): void {
  for (const c of list) {
    const { available, run } = c;
    const base = { id: c.id, name: c.name, ...(c.hotkeys ? { hotkeys: c.hotkeys } : {}) };
    add(available
      ? { ...base, checkCallback: (checking: boolean) => { if (!available()) return false; if (!checking) run(); return true; } }
      : { ...base, callback: run });
  }
}
