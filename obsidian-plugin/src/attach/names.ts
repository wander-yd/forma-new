// File names for attachments: the one a pasted picture gets, and a free one when a name is taken.

const two = (n: number): string => String(n).padStart(2, '0');

/** "Pasted image 20261211173507.png": what Obsidian calls a pasted picture (local time). */
export function pastedName(at: Date, ext: string): string {
  const stamp = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `Pasted image ${stamp}.${ext.replace(/^\./, '').toLowerCase()}`;
}

/**
 * The name for a file that came in a paste. A screenshot has none of its own (Chromium calls it image.png): it is named
 * as Obsidian names one. A file copied in a file manager keeps its name.
 */
export function pasteName(file: { name: string; type: string }, at: Date, extOfMime: (mime: string) => string): string {
  const generic = file.name === '' || (file.type.startsWith('image/') && /^image\.\w+$/.test(file.name));
  return generic ? pastedName(at, extOfMime(file.type)) : file.name;
}

/** [name], or "name 1.ext", "name 2.ext", ... the first one [taken] says is free. */
export function uniqueName(name: string, taken: (name: string) => boolean): string {
  if (!taken(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; ; i++) {
    const next = `${stem} ${i}${ext}`;
    if (!taken(next)) return next;
  }
}
