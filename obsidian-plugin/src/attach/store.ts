// Saving an attachment into the vault and the line that points at it. The files live in the vault's attachment
// folder (Obsidian's "Default location for new attachments"), never inside the .forma: a save of the map must
// not rewrite a video. Platform-neutral: the host (src/vault/attachhost.ts, from the platform) chooses paths and finds files.

import { baseName } from './embed';
import { Embed, writeEmbedLine } from '../note/syntax/embed';

/** Above this many bytes Forma asks before copying a file into the vault (decided 2026-12-11). */
export const ASK_ABOVE = 50 * 1024 * 1024;

export const needsConfirm = (bytes: number): boolean => bytes > ASK_ABOVE;

/** "900 B", "1.5 KB", "350 MB", "1.2 GB". */
export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let n = Math.max(0, bytes), u = 0;
  while (n >= 1024 && u < units.length - 1) { n /= 1024; u++; }
  // Round first, then look again: 1023.97 KB shows as 1 MB, not "1024 KB".
  if (u === 0) return `${Math.round(n)} B`;
  let text = n.toFixed(1);
  if (Number(text) >= 1024 && u < units.length - 1) { text = (n / 1024).toFixed(1); u++; }
  return `${text.replace(/\.0$/, '')} ${units[u]}`;
}

export interface AttachHost {
  /** A free path for a new attachment called [name], next to the map or in the attachment folder; makes its folder. */
  available(name: string, sourcePath: string): Promise<string>;
  /** The path of the file that the link [target] means from [sourcePath], or null. */
  find(target: string, sourcePath: string): string | null;
}

export interface AttachDeps {
  host: AttachHost;
  files: { writeBytes(path: string, data: Uint8Array): Promise<void> };
}

export interface Saved {
  path: string;
  /** The line to put in the note. */
  line: string;
  embed: Embed;
}

/** Characters that cannot be in an attachment name or would break its link. */
const BAD_NAME = /[\\/:*?"<>|#^[\]]/g;

const MAX_NAME = 200;

/** [name] made safe: no characters that break a path or a link, no leading or trailing dots and spaces, not empty, not huge. */
export function cleanName(name: string): string {
  let s = name.replace(BAD_NAME, '-').replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
  if (s === '') s = 'attachment';
  if (s.length > MAX_NAME) {
    const dot = s.lastIndexOf('.');
    const ext = dot > 0 && s.length - dot <= 10 ? s.slice(dot) : '';
    s = s.slice(0, MAX_NAME - ext.length) + ext;
  }
  return s;
}

// Saves run one at a time: two files dropped together must not be given the same "free" path.
let queue: Promise<unknown> = Promise.resolve();

/** Writes [bytes] to a free path and returns where, and the embed line. A failed write throws and leaves no line. */
export function saveAttachment(deps: AttachDeps, name: string, bytes: Uint8Array, sourcePath: string): Promise<Saved> {
  const run = queue.then(async () => {
    const path = await deps.host.available(cleanName(name), sourcePath);
    await deps.files.writeBytes(path, bytes);
    // Obsidian finds a file by its name; when the vault has another file of that name, the path is what is unique.
    const base = baseName(path);
    const found = deps.host.find(base, sourcePath);
    const embed: Embed = { target: found !== null && found !== path ? path : base };
    return { path, line: writeEmbedLine(embed), embed };
  });
  queue = run.catch(() => undefined);
  return run;
}
