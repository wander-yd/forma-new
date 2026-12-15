// Getting a file out of Forma to other apps (docs/design/free-attachments.md, owner's ask 2026-12-15): a free video, audio,
// PDF or other file card copies as a reference inside Forma (Ctrl+C keeps that, so no second file is made). Its menu has
// three more things for the outside: Copy file (a real file on the system clipboard, Windows desktop), Show in folder and
// Open in default app (desktop), and Share (phone). Plain functions: what runs them is src/obsidian/fileout.ts.

import type { FileOutCaps } from '../core/platform';
import { isCard } from './card';

export type { FileOutCaps };

/** Which of the file items a menu shows (a picture shows none: it copies as a picture already). */
export type FileOutItems = FileOutCaps;

/**
 * What a device can do with a file: [phone] = a phone or tablet, [os] = Node's `process.platform` where the app has Node
 * (desktop), else null. Copy file is Windows only for now (Mac and Linux later); a phone can only Share.
 */
export function fileOutCaps(env: { phone: boolean; os: string | null }): FileOutCaps {
  const desktop = !env.phone && env.os !== null;
  return { copy: desktop && env.os === 'win32', reveal: desktop, open: desktop, share: env.phone };
}

/** The items a menu for the file card [target] shows: the capabilities, and none for what is not a card. */
export function fileOutMenu(caps: FileOutCaps, target: string): FileOutItems {
  return isCard(target) ? caps : { copy: false, reveal: false, open: false, share: false };
}

/** What to run to put a real file on the Windows clipboard. */
export interface CopyCommand { file: string; args: string[]; env: Record<string, string> }

// The clipboard belongs to a thread in a single-threaded apartment (-STA). It may be busy for a moment (another app
// reading it), so it tries a few times. The file name never goes into the text: it comes in the environment. Exit codes:
// 2 the file is not there, 1 the clipboard stayed busy.
const COPY_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms',
  "if (-not (Test-Path -LiteralPath $env:FORMA_COPY_FILE)) { exit 2 }",
  '$list = New-Object System.Collections.Specialized.StringCollection',
  '[void]$list.Add($env:FORMA_COPY_FILE)',
  "for ($i = 0; $i -lt 5; $i++) { try { [System.Windows.Forms.Clipboard]::SetFileDropList($list); exit 0 } catch { Start-Sleep -Milliseconds 120 } }",
  'exit 1',
].join('; ');

/** The PowerShell call that copies the file at absolute [path] (what Explorer's Copy does), or null when [os] is not Windows. */
export function copyFileCommand(path: string, os: string): CopyCommand | null {
  if (os !== 'win32') return null;
  // (a path with both kinds of slash is what the app can hand over: the clipboard keeps it as written, so Windows' own kind goes in)
  return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-STA', '-Command', COPY_SCRIPT], env: { FORMA_COPY_FILE: path.replace(/\//g, '\\') } };
}

const TYPES: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', aac: 'audio/aac',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json', zip: 'application/zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

/** The type of file [name] by its extension (any case), for a share; a plain stream when it is not known. */
export function mimeOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return (dot < 0 ? undefined : TYPES[name.slice(dot + 1).toLowerCase()]) ?? 'application/octet-stream';
}

/** The biggest file a phone shares from memory (the whole file is read to hand it to the share sheet). */
export const MAX_SHARE_BYTES = 100 * 1024 * 1024;

/** The part of a page's navigator that shares. */
export interface ShareApi {
  share?(data: { files: File[]; title?: string }): Promise<void>;
  canShare?(data: { files: File[] }): boolean;
}

export type ShareResult = 'shared' | 'cancelled' | 'unsupported' | 'failed';

/** Hands [file] to the page's share sheet: whether it was shared, the person closed the sheet, the page cannot, or it failed. */
export async function shareFile(api: ShareApi, file: File): Promise<ShareResult> {
  if (!api.share) return 'unsupported';
  if (api.canShare && !api.canShare({ files: [file] })) return 'unsupported';
  try {
    await api.share({ files: [file], title: file.name });
    return 'shared';
  } catch (e) {
    const name = (e as { name?: string } | null)?.name;
    if (name === 'AbortError') return 'cancelled';
    return e instanceof TypeError || name === 'TypeError' ? 'unsupported' : 'failed';
  }
}
