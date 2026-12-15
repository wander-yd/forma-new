// Small shared helpers that used to be written out in several files.

/** A random id of [length] lowercase letters and digits (Xmind writes 26, Sprints use 16). */
export function randomId(length: number): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < length; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

/** A deep copy of plain JSON data. */
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
