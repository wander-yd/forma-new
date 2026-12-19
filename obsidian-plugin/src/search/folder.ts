// The folder the search copies go in, and whether a path is in it. Only calculates; kept apart so the page list can leave the copies out without reading the copy code.

/** The folder the copies go in (all of them in one place, so one rule leaves them out of a search). */
export const COPY_FOLDER = 'Forma search copies';

/** Is [path] in the copy folder (or the folder itself)? */
export function inFolder(folder: string, path: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}
