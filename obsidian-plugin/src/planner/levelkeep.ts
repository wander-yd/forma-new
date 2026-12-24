// The level each Daywheel box was left on, kept on this device (never in the file: turning a page is no change of it,
// and two devices may look at different ones). The period is not kept: a box opens on the one that holds today. Only
// calculates: the caller has the store.

import { LEVELS, type Level } from '../when';

/** So many boxes are remembered, the ones used last. */
const MOST = 30;

const read = (text: string | null): [string, Level][] => {
  let v: unknown;
  try { v = JSON.parse(text ?? ''); } catch { return []; }
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is [string, Level] => Array.isArray(x) && typeof x[0] === 'string' && LEVELS.includes(x[1] as Level));
};

/** The level box [id] was left on, from the kept [text]; a new box shows [first] (the day, unless said). */
export const levelFor = (text: string | null, id: string, first: Level = 'day'): Level => read(text).find(([box]) => box === id)?.[1] ?? first;

/** [text] with box [id] on [level]. */
export const withLevel = (text: string | null, id: string, level: Level): string =>
  JSON.stringify([[id, level], ...read(text).filter(([box]) => box !== id)].slice(0, MOST));
