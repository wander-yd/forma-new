// Where a pop-up goes: a menu, a list at the caret, a small bar, a panel. Every one asks here, for the two things they
// all need: which side of what it points at it takes, and how it stays inside its area. Only calculates; each pop-up
// keeps its own gaps and margins and writes its own styles.

/**
 * A coordinate along one axis, kept so that [size] stays inside [0, room]: at least [start] from the near end and [end]
 * from the far one. When it does not fit at all the near end wins, so the pop-up's beginning is what is seen.
 */
export function keepIn(at: number, size: number, room: number, start: number, end = start): number {
  return Math.max(start, Math.min(at, room - size - end));
}

export type Side = 'above' | 'below';

/**
 * Above or below? [room]: the space there is on each side of what the pop-up points at; [need]: the pop-up with its gap
 * and margin. The [prefer]red side is taken while it has room. Without, [turn] says when the other side is taken:
 * - 'always': whether it has room or not.
 * - 'fits': only when it has room.
 * - 'roomier': only when it has more room than the preferred one.
 */
export function sideFor(prefer: Side, need: number, room: Record<Side, number>, turn: 'always' | 'fits' | 'roomier'): Side {
  if (room[prefer] >= need) return prefer;
  const other: Side = prefer === 'above' ? 'below' : 'above';
  if (turn === 'fits') return room[other] >= need ? other : prefer;
  if (turn === 'roomier') return room[other] > room[prefer] ? other : prefer;
  return other;
}
