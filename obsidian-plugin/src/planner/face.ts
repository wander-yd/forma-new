// A planner face: how the day's hours are laid out and tapped. The ring (circle.ts) is one; the square comes later.
// The view only talks to this interface, so faces can be swapped without touching the model, editors or gestures.

import { Day, Template } from './model';

/** What is under a point. An hour carries its ring (faces with one ring use 0). */
export type Hit = { kind: 'hour'; hour: number; ring: number } | { kind: 'quarter'; start: number } | { kind: 'centre' };

export interface FaceOptions {
  template: Template;
  now?: number; // hours (e.g. 13.5) for the hand; omit for other days
  sel?: [number, number] | null; // hour range being selected
  activities?: boolean; // activity text / dots on the slots (default shown)
  numbers?: boolean; // hour numbers in the slots (default shown); false = colours only
  quarters?: boolean; // Quarter view: one piece per Quarter instead of 12 hour slots
}

export interface Face {
  /** The SVG viewBox is 0..size on both axes. */
  readonly size: number;
  render(day: Day, o: FaceOptions): string;
  hitTest(x: number, y: number): Hit | null;
  /** Whether a drag may select hours `a`..`b` as one range (all of them shown together, in order). */
  connected(a: number, b: number): boolean;
}
