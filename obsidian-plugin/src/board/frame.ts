// Which boards a map shows, and the two things each one is made of (docs/design/add-view.md, V2): its source, the Node
// whose branch it lists, and its frame, the Node it is drawn for (its box on the map, its place, its size and its Display
// choices). A board in place (Turn into Kanban) is both in one Node; a view box beside a branch (Add view, V3) is a
// floating Node of its own that shows another one. The same Node can so be a card in several boards at once, and a Node
// of the map too. Only calculates.

import { type RawTopic, attached, detachedOf, findTopic } from '../xmind';
import { displayOf } from './display';
import { canBeBoard } from './model';

/** The boards that are open, by the id of their frame, each with the id of its source. */
export type Frames = ReadonlyMap<string, string>;

/**
 * The boards of the map under [root]. In place: each Node that the file shows as a board, except those in [hidden]
 * (navigation closed them for now) and what is, or sits under, Reference material. Beside a branch: each Node that
 * [viewOf] names a source for, while that source is there and can be a board.
 */
export function openFrames(root: RawTopic, hidden: ReadonlySet<string>, viewOf: (t: RawTopic) => string | null): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (t: RawTopic): void => {
    const source = viewOf(t);
    if (source !== null) {
      if (canBeBoard(root, findTopic(root, source))) out.set(t.id, source);
    } else if (displayOf(t).open && !hidden.has(t.id) && canBeBoard(root, t)) out.set(t.id, t.id);
    for (const c of [...attached(t), ...detachedOf(t)]) walk(c);
  };
  walk(root);
  return out;
}

/** Is the board of [frame] drawn in place of its source's branch (so what it shows is nowhere else on the map)? */
export function isInPlace(frames: Frames, frame: string): boolean {
  return frames.get(frame) === frame;
}

/** Every card, subtask and lane the boards draw now, with the frames that draw it. */
export class DrawnCards {
  private readonly frames = new Map<string, Set<string>>();

  add(card: string, frame: string): void {
    const at = this.frames.get(card);
    if (at) at.add(frame);
    else this.frames.set(card, new Set([frame]));
  }

  has(card: string): boolean { return this.frames.has(card); }

  /** Does the board of [frame] draw [card]? */
  inFrame(card: string, frame: string): boolean { return this.frames.get(card)?.has(frame) ?? false; }

  /** What the board of [frame] draws is not known any more. */
  forget(frame: string): void {
    for (const [card, at] of this.frames) if (at.delete(frame) && at.size === 0) this.frames.delete(card);
  }

  clear(): void { this.frames.clear(); }

  /**
   * The frame that [card] is dealt with in: the one it was [pressed] in while that one draws it, else a board in place,
   * else the first that draws it. Null: no board draws it.
   */
  pick(card: string, pressed: string | null, open: Frames): string | null {
    const at = this.frames.get(card);
    if (!at) return null;
    if (pressed !== null && at.has(pressed)) return pressed;
    return this.inPlace(card, open) ?? [...at][0];
  }

  /** The board in place that draws [card], or null: the map does not draw it then. */
  inPlace(card: string, open: Frames): string | null {
    for (const frame of this.frames.get(card) ?? []) if (isInPlace(open, frame)) return frame;
    return null;
  }
}
