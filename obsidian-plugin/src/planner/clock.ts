// Clock modes: which hours a 12-position clock face shows (position 0 at the top, clockwise).
// am 00–11 · pm 12–23 · sun 06–17 (6am at the bottom, up through noon, down to 6pm)
// night 18–05 (6pm at the bottom, through midnight, down to 6am): tonight, so 00–05 are the next day's,
// numbered 24–29 (see joinDays in model.ts).
// Two rings: 24h = outer pm, inner am · 24h-sun = outer night, inner sun.
// The view picks the mode from three choices: rings (12h / 24h), split (AM/PM or Sun/Night) and, on 12h, the half.
// Pure mapping, no drawing: faces (ring, square) ask it which hour sits at a position.

export const CLOCK_MODES = ['am', 'pm', 'sun', 'night', '24h', '24h-sun'] as const;
export type ClockMode = (typeof CLOCK_MODES)[number];

/** Hour at clock position `p` (0..11) on one 12-hour face. `base` 0 = am, 12 = pm. */
const plain = (base: 0 | 12) => (p: number) => p + base;
/** Sun: positions 6..11 are the morning (06–11), 0..5 the afternoon (12–17). Night is the same, shifted 12h. */
const sun = (p: number) => (p >= 6 ? p : p + 12);
const night = (p: number) => (p >= 6 ? p + 12 : p + 24);

/** The rings of a mode, outermost first; each maps position 0..11 → hour 0..23. */
export function faceRings(mode: ClockMode): ((p: number) => number)[] {
  switch (mode) {
    case 'am': return [plain(0)];
    case 'pm': return [plain(12)];
    case 'sun': return [sun];
    case 'night': return [night];
    case '24h': return [plain(12), plain(0)];
    case '24h-sun': return [night, sun];
  }
}

/** The 12 hours of each ring, indexed by position. */
export const ringHours = (mode: ClockMode): number[][] =>
  faceRings(mode).map((at) => Array.from({ length: 12 }, (_, p) => at(p)));

/** Start hour of face Quarter `q` (0..3 = positions 0–2, 3–5, 6–8, 9–11) on ring `ring`. Always a real 00/03/…/21 Quarter. */
export const faceQuarterStart = (mode: ClockMode, ring: number, q: number): number => faceRings(mode)[ring](q * 3);

/** Start hours of every Quarter on the face, in time order (Night: 18, 21, 24, 27; 24h: all eight). */
export const faceQuarterStarts = (mode: ClockMode): number[] =>
  faceRings(mode).flatMap((_, ring) => [0, 1, 2, 3].map((q) => faceQuarterStart(mode, ring, q))).sort((a, b) => a - b);

/** A Quarter's name by time of day: AM/PM Q1 = 00/12, Sun Q1 = 06, Night Q1 = 18 (the face's top is not always Q1). */
export function quarterName(mode: ClockMode, start: number): { half: string; q: number } {
  const sunny = mode === 'sun' || mode === 'night' || mode === '24h-sun';
  const h = start % 24;
  if (!sunny) return { half: h < 12 ? 'AM' : 'PM', q: (h % 12) / 3 + 1 };
  return { half: h >= 6 && h < 18 ? 'Sun' : 'Moon', q: (((h - 6 + 24) % 12) / 3) + 1 };
}

/** Clock position (0..11) of `hour` on `mode`, with its ring; null if the mode does not show it. */
export function positionOf(mode: ClockMode, hour: number): { ring: number; p: number } | null {
  const rs = ringHours(mode);
  for (let ring = 0; ring < rs.length; ring++) {
    const p = rs[ring].indexOf(hour);
    if (p >= 0) return { ring, p };
  }
  return null;
}

export type Split = 'ampm' | 'sunnight';

/** The face for a choice of rings, split and half (0 = first half: AM / Sun; 1 = second: PM / Night). */
export function clockMode(twoRings: boolean, split: Split, half: 0 | 1): ClockMode {
  if (twoRings) return split === 'ampm' ? '24h' : '24h-sun';
  return split === 'ampm' ? (half ? 'pm' : 'am') : half ? 'night' : 'sun';
}

/** The half that holds `hour` under `split`. */
export const halfAt = (split: Split, hour: number): 0 | 1 =>
  split === 'ampm' ? (hour < 12 ? 0 : 1) : hour >= 6 && hour < 18 ? 0 : 1;

/**
 * The planner day and hour for a moment. With the Sun/Night split the day starts at 06:00,
 * so before 6am it is still the previous day's night (hours 24–29). Returns local date parts.
 */
export function planNow(split: Split, d: Date): { day: Date; hour: number } {
  const hour = d.getHours() + d.getMinutes() / 60;
  if (split === 'sunnight' && hour < 6) {
    const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12);
    return { day: prev, hour: hour + 24 };
  }
  return { day: d, hour };
}
