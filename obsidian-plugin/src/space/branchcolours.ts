// Which colour each Node of a map is drawn in: its branch's, counted among the branches beside it (core/colours.ts). Only
// calculates; space/render.ts asks for each draw.

import { branchColour, colourIndexes } from '../core/colours';
import type { Box } from '../layout';
import { isFreeFrame } from '../frame';
import { spansOf } from '../spans';
import { CHILD_LISTS, type RawTopic, attached, childrenIn, detachedOf, indexTopics } from '../xmind';
import type { RenderSurface } from './rendersurface';

/** The map as laid out for one draw. */
export interface ColouredMap extends Pick<RenderSurface, 'mainBranches' | 'floatingTops'> {
  root: RawTopic;
  /** The boxes drawn, and those with the ones out of sight in a folded free frame. */
  boxes: readonly Box[];
  laidOut: readonly Box[];
  byId: ReadonlyMap<string, Box>;
}

/** The colour of each box of [m]; what is worked out for one branch is kept for the others beside it. */
export function branchColours(m: ColouredMap): (b: Box) => string {
  const topics = new Map<string, RawTopic>();
  const collect = (t: RawTopic): void => { topics.set(t.id, t); for (const list of CHILD_LISTS) childrenIn(t, list).forEach(collect); };
  collect(m.root);
  const groups = new Map<string, { ids: string[]; colours: number[] }>();
  return (b: Box): string => {
    // The branch is found by walking up. Under the central Node it is a main branch; under a floating Node, one of that Node's
    // own branches (so a floating tree is not one colour, like the lanes of a board made from it).
    // A summary has the colour of the first Node it is about: the walk goes on from there.
    let p: Box = b;
    for (;;) {
      // A parent that is not in the layout (a damaged file) ends the walk: it takes the first branch colour.
      while (p.depth > 1 && p.parentId) {
        const up = m.byId.get(p.parentId);
        if (!up) break;
        if (up.floating) break;
        p = up;
      }
      const about = p.sum?.ids.map((id) => m.byId.get(id)).find((x) => x !== undefined);
      if (!about) break;
      p = about;
    }
    // A main branch counts among the central Node's branches, a floating Node among the floating ones, so adding one
    // kind never recolours the other; a branch of a floating Node counts among that Node's branches.
    const underFloating = !!p.parentId && !!m.byId.get(p.parentId)?.floating;
    const key = underFloating ? p.parentId! : p.floating ? '/floating' : '/main';
    let group = groups.get(key);
    if (!group) {
      // With one branch shown, the main branches (or the floating Nodes) are all of them (not just the one in sight), so each keeps its colour.
      const all = key === '/main' ? m.mainBranches?.(m.root) ?? null : key === '/floating' ? m.floatingTops?.(m.root) ?? null : null;
      const siblings = all ? all.map((x) => ({ id: x.id })) : underFloating ? m.boxes.filter((x) => x.parentId === p.parentId)
        : m.laidOut.filter((x) => x.depth === 1 && !x.sum && !!x.floating === !!p.floating); // (a folded frame recolours none)
      groups.set(key, group = { ids: siblings.map((x) => x.id), colours: colourIndexes(all ?? siblings.map((x) => topics.get(x.id) ?? {})) });
    }
    return branchColour(group.colours[group.ids.indexOf(p.id)]);
  };
}

/**
 * The same colours for a part of the map laid out by itself (a step of a Pitch), told by the tree [whole] it is a part of,
 * so that each branch keeps the colour it has among all of them. [all]: the tree the main branches and the floating Nodes
 * are counted in, when that is another (with one branch looked at alone the hidden ones count too).
 */
export function coloursAmong(whole: RawTopic, all = whole): (id: string) => string {
  const { topics, parents } = indexTopics(whole), groups = new Map<string, Map<string, number>>();
  const among = (key: string, siblings: () => RawTopic[], id: string): string => {
    let group = groups.get(key);
    if (!group) {
      const list = siblings(), colours = colourIndexes(list);
      groups.set(key, group = new Map(list.map((t, i) => [t.id, colours[i]])));
    }
    return branchColour(group.get(id) ?? 0);
  };
  return (id) => {
    for (let at = id; ;) {
      const up = parents.get(at);
      if (!up || up.parent === whole) {
        if (up?.list === 'detached') return among('/floating', () => detachedOf(all).filter((t) => !isFreeFrame(t)), at);
        if (up?.list !== 'summary') return among('/main', () => attached(all), at);
      } else if (up.list === 'attached' && parents.get(up.parent.id)?.list === 'detached') return among(up.parent.id, () => attached(up.parent), at);
      // (A summary has the colour of the first Node it is about.)
      const first = up!.list === 'summary' ? spansOf(up!.parent).find((s) => s.topic?.id === at)?.ids[0] : undefined;
      at = first !== undefined && topics.has(first) ? first : up!.parent.id;
    }
  };
}
