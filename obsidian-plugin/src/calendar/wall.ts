// Wall times as numbers (docs/design/google-calendar.md, C3): milliseconds as Date has them, but counted as if the wall were in
// UTC. So a day more is DAY more, whatever the clocks of a place do; which moment it is, zones.ts says.
import { addDays, daysBetween } from '../core/days';

export const DAY = 86_400_000;
const EPOCH = '1970-01-01';
/** The wall time at the start of a day. */
export const wallOf = (day: string): number => daysBetween(EPOCH, day) * DAY;
/** The start of the day a wall time is in. */
export const startOfDay = (wall: number): number => Math.floor(wall / DAY) * DAY;
export const dayOfWall = (wall: number): string => addDays(EPOCH, Math.floor(wall / DAY));
