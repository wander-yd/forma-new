// What a file name says about the file of an attachment. The line that holds it in a note (![[file|300x200]]) is
// read and written by note/syntax/embed.ts; the file itself lives in the vault (store.ts). Plain functions, no Obsidian.

export type FileKind = 'image' | 'video' | 'audio' | 'pdf' | 'note' | 'file';

// Obsidian's accepted formats (obsidian.md/help/file-formats). .webm is both; as an embed it is a video.
const KINDS: Record<string, FileKind> = {};
for (const e of ['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']) KINDS[e] = 'image';
for (const e of ['mkv', 'mov', 'mp4', 'ogv', 'webm']) KINDS[e] = 'video';
for (const e of ['flac', 'm4a', 'mp3', 'ogg', 'wav', '3gp']) KINDS[e] = 'audio';
KINDS.pdf = 'pdf';
KINDS.md = 'note';

/** The file's own name: the folders and a #part dropped. */
export function baseName(target: string): string {
  const path = target.split('#')[0];
  return path.slice(path.lastIndexOf('/') + 1);
}

/** What kind of file [target] is, by its extension (any case). Everything else is "file". */
export function fileKind(target: string): FileKind {
  const name = baseName(target);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return 'file';
  return KINDS[name.slice(dot + 1).toLowerCase()] ?? 'file';
}
