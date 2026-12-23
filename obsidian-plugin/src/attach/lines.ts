// Saving the files that came in (dropped, pasted, or chosen with the phone's pickers) and the lines that point at
// them. Platform-neutral: the map's attach tool and the quick capture panel give it their own vault side.

import { attachLine } from './line';
import { extensionOfMime } from './imagesize';
import { pasteName } from './names';
import { needsConfirm } from './store';
import type { Saved } from './store';

/** A file to add: its name, its size, and its bytes when they are needed. */
export interface Incoming { name: string; size: number; bytes(): Promise<Uint8Array> }

/** What the caller provides: the vault side of saving. */
export interface AttachServices {
  /** Can files be added here? An .xmind map has to become a .forma first. */
  state(): 'ok' | 'xmind' | 'none';
  /** [from]: the path of the file the text is in (where a new attachment goes, and how its link is written, depends on it). */
  save(name: string, bytes: Uint8Array, from: string): Promise<Saved>;
  /** Asks about files over the size limit; true = copy them. */
  askLarge(files: { name: string; size: number }[]): Promise<boolean>;
}

/**
 * Saves [files] (asking first about big ones) for a text in the file at [from] (null: not saved yet) and gives their lines;
 * empty when nothing could be added. [say] tells the person why.
 */
export async function linesFor(svc: AttachServices, files: Incoming[], from: string | null, say: (message: string) => void): Promise<string[]> {
  const state = svc.state();
  if (state !== 'ok' || from === null) {
    say(state === 'xmind' ? 'Attachments need a .forma map: use "Convert to .forma" first.' : 'Save the map first.');
    return [];
  }
  let todo = files;
  const big = files.filter((f) => needsConfirm(f.size));
  if (big.length > 0 && !(await svc.askLarge(big))) todo = files.filter((f) => !big.includes(f));
  const lines: string[] = [];
  for (const f of todo) {
    try {
      const bytes = await f.bytes();
      lines.push(attachLine(await svc.save(f.name, bytes, from), bytes));
    } catch (e) {
      say(`Could not add ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return lines;
}

/** [files] from a paste or a picker as files to add: a screenshot or camera photo has no name of its own, so it is named like Obsidian names one. */
export function incomingFiles(files: File[], now: Date): Incoming[] {
  return files.map((f) => ({ name: pasteName(f, now, extensionOfMime), size: f.size, bytes: async () => new Uint8Array(await f.arrayBuffer()) }));
}

/**
 * The files of a paste event that the map adds. A folder copied in a file manager is an empty file: none. A picture
 * with words beside it is the picture that Word or a web page carries of what it copied: the words win. Any other
 * file (a screen recording copied in Snipping Tool, a PDF from Explorer or Finder, which also puts the name there
 * as text) is added whatever else is on the clipboard.
 */
export function pastedFiles<T extends { type: string; size: number }>(files: T[], text: string): T[] {
  const real = files.filter((f) => f.size > 0);
  if (real.some((f) => !f.type.startsWith('image/'))) return real;
  return text.trim() === '' ? real : [];
}
