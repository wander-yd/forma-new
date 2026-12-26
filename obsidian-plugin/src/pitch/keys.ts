// The keys of a Pitch (docs/design/pitch-mode.md section 2). A remote control sends Page Up and Page Down, or the arrows.
// Everything else does nothing while it runs: no key reaches the map. Only calculates.

/** What a key does: a step on or back, to the level above, to the first step, end it. */
export type PitchMove = 'next' | 'back' | 'up' | 'first' | 'end';

const KEYS = new Map<string, PitchMove>(Object.entries({
  ArrowRight: 'next', PageDown: 'next', ' ': 'next',
  ArrowLeft: 'back', PageUp: 'back',
  ArrowUp: 'up', Home: 'first', Escape: 'end',
}));

export type Pressed = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>;

/** What pressing [e] does; null: nothing. */
export function pitchKey(e: Pressed): PitchMove | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  if (e.shiftKey) return e.key === ' ' ? 'back' : null;
  return KEYS.get(e.key) ?? null;
}
