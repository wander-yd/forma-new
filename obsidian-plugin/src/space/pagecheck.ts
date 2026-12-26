// The draw check (I1, docs/design/incremental-redraw.md section 8), for tests only: how the page differs from what a full
// draw would make. space/render.ts runs it after a draw and after a fill-in of a moved view when a test asks; an element is
// compared by space/drawcheck.ts.

import { FOLD_DISTANCE } from '../fold';
import { REFILL_MARGIN, drawRange, plan, without, type CullRect } from './cull';
import { canon, firstDifference } from './drawcheck';
import type { TreeFrame } from '../treeframes';
import { type FrameLook, drawFrame } from './framedraw';
import { ConnectorLayer, type LaidConnector } from './connectorlayer';
import { type ConnectorLook, drawConnector } from './connectordraw';
import type { Kept } from './render';
import type { RenderSurface } from './rendersurface';
import type { BoxDrawing } from './drawbox';
import { type KeptElements, fade } from './keptelements';
import type { MapLayout } from './maplayout';

/** What the drawing has on the page now, and how it would draw it again. */
export interface DrawnPage {
  s: Pick<RenderSurface, 'focused' | 'held' | 'host' | 'measuring' | 'objects' | 'page' | 'viewSize' | 'viewport' | 'world'>;
  k: Kept;
  map: MapLayout;
  nodes: BoxDrawing;
  keep: KeptElements;
  /** Is this an element the last draw or fill-in made? */
  ours(c: Element): boolean;
  framesFor(range: CullRect | null): TreeFrame[];
  connectorsFor(range: CullRect | null): LaidConnector[];
  frameLook(f: TreeFrame): FrameLook;
  connectorLook(l: LaidConnector): ConnectorLook;
}

/**
 * How the page differs from what a full draw would make at this view (I1): the elements in the order a full draw puts
 * them (lines first, then groups, both in the order of the boxes), every box and line the plan wants there (after a
 * draw: nothing more either; after a fill-in more may stay, until a screen away), and each line and plain Node looking
 * as one built fresh from the last layout looks. What a space object, a note or a formatted title draws inside its group is its own
 * (with its own cache and tests): only its place is checked. Nothing is checked inside while a finger or button is down
 * (a drag changes elements as it goes). Empty: the page is what a full draw makes.
 */
export function checkPage(p: DrawnPage, when: 'draw' | 'refill'): string[] {
  const { s, k, map } = p;
  const out: string[] = [];
  const index = new Map(map.boxes.map((b, i) => [b.id, i]));
  const ours = Array.from(s.world().children).filter((c) => p.ours(c));
  const sorted = (m: Map<string, Element>): Element[] => [...m.keys()].filter((id) => index.has(id)).sort((a, b) => index.get(a)! - index.get(b)!).map((id) => m.get(id)!);
  const framed = map.frames.frames.filter((f) => k.frames.has(f.key)), joined = map.connectors.laid.filter((l) => k.connectors.has(l.connector.key));
  const want = [...framed.map((f): Element => k.frames.get(f.key)!), ...sorted(k.lines), ...joined.map((l): Element => k.connectors.get(l.connector.key)!), ...sorted(k.groups)];
  const name = (e: Element): string => { const d = (e as SVGElement).dataset; return `${e.tagName.toLowerCase?.() ?? e.tagName} ${d?.id ?? d?.frame ?? d?.connector}`; };
  if (ours.length !== want.length || ours.some((e, i) => e !== want[i])) {
    out.push(`${when}: the page holds [${ours.map(name).join(', ')}], a full draw puts [${want.map(name).join(', ')}]`);
  }
  for (const id of [...k.groups.keys(), ...k.lines.keys()]) if (!index.has(id)) out.push(`${when}: ${id} is on the page but not in the layout`);
  // After a fill-in, what meets the screen and a quarter screen around it is on the page (cull.ts needsRefill): more may be.
  const size = s.viewSize();
  const near = size ? drawRange(s.viewport.visible(size), REFILL_MARGIN) : null;
  const focused = s.focused();
  const always = focused ? new Set([...k.always, focused]) : k.always;
  const planned = without(plan(map.boxes, when === 'draw' ? k.range : near, always, FOLD_DISTANCE), k.canvas);
  const missing = [...planned.boxes.filter((id) => !k.groups.has(id)).map((id) => `box ${id}`), ...planned.lines.filter((id) => !k.lines.has(id)).map((id) => `line ${id}`)];
  const frames = new Set(p.framesFor(when === 'draw' ? k.range : near).map((f) => f.key));
  for (const key of frames) if (!k.frames.has(key)) missing.push(`boundary ${key}`);
  const connectors = new Set(p.connectorsFor(when === 'draw' ? k.range : near).map((l) => l.connector.key));
  for (const key of connectors) if (!k.connectors.has(key)) missing.push(`connector ${key}`);
  if (missing.length) out.push(`${when}: a full draw would also draw ${missing.join(', ')}`);
  if (when === 'draw') {
    const boxes = new Set(planned.boxes), lines = new Set(planned.lines);
    const extra = [...[...k.groups.keys()].filter((id) => !boxes.has(id)).map((id) => `box ${id}`), ...[...k.lines.keys()].filter((id) => !lines.has(id)).map((id) => `line ${id}`), ...[...k.frames.keys()].filter((key) => !frames.has(key)).map((key) => `boundary ${key}`), ...[...k.connectors.keys()].filter((key) => !connectors.has(key)).map((key) => `connector ${key}`)];
    if (extra.length) out.push(`${when}: a full draw would not draw ${extra.join(', ')}`);
  }
  if (s.held()) return out;
  const byId = k.ctx.byId;
  // What a draw kept was drawn from what it would be drawn from now (I2): a space object is checked by this alone.
  if (when === 'draw') for (const [id, el] of k.groups) {
    const b = byId.get(id), was = p.keep.keyOf(el);
    if (b && was !== undefined && was !== p.nodes.keyOf(b, k.ctx, k.faded.has(id))) out.push(`${when}: ${id} is kept, but what it was drawn from is no longer what it would be drawn from`);
    // A board's or Sprint box's frame holds its body: an empty frame in a kept group lost it to a group that never reached
    // the page. (A note's own frame, class fn-fo, is filled only once it comes near the screen.)
    if (b && was !== undefined && (b.panel || s.objects.draws(b))) {
      const frames = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'foreignobject');
      if (frames.some((c) => !(c.getAttribute('class') ?? '').split(' ').includes('fn-fo') && c.children.length === 0 && !c.textContent)) out.push(`${when}: ${id} is kept, but its frame is empty`);
    }
  }
  for (const f of framed) {
    const a = canon(k.frames.get(f.key)!), fresh = canon(drawFrame(s.page, p.frameLook(f)));
    if (a !== fresh) out.push(`${when}: boundary ${f.key} differs from a fresh one: ${firstDifference(a, fresh)}`);
  }
  if (when === 'draw') {
    // The lines keep their way while nothing near them changes: the same as working them all out.
    const fresh = new ConnectorLayer(s.measuring.boundaryName), ways = (l: ConnectorLayer): string => JSON.stringify(l.laid.map((x) => [x.connector.key, x.way, x.wide]), (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e3 + 1e-4) / 1e3 + 0 : v));
    map.layConnectors(s.host.doc!.sheets[0].rootTopic, byId, fresh);
    if (ways(fresh) !== ways(map.connectors)) out.push(`${when}: connectors differ from ones worked out anew: ${firstDifference(ways(map.connectors), ways(fresh))}`);
  }
  for (const l of joined) {
    const a = canon(k.connectors.get(l.connector.key)!), fresh = canon(drawConnector(s.page, p.connectorLook(l)));
    if (a !== fresh) out.push(`${when}: connector ${l.connector.key} differs from a fresh one: ${firstDifference(a, fresh)}`);
  }
  for (const [id, el] of k.lines) {
    const b = byId.get(id), up = b?.parentId ? byId.get(b.parentId) : undefined;
    if (!b || !up) continue;
    const fresh = p.keep.freshLine(b, up, k.ctx.colourOf(b));
    if (k.faded.has(id)) fade(fresh, id);
    const a = canon(el), f = canon(fresh);
    if (a !== f) out.push(`${when}: the line to ${id} differs from a fresh one: ${firstDifference(a, f)}`);
  }
  for (const [id, el] of k.groups) {
    const b = byId.get(id);
    if (!b || b.panel || b.tableTitle || b.rich || s.objects.draws(b)) continue;
    const fresh = p.nodes.box(b, k.ctx);
    if (k.faded.has(id)) fade(fresh, id);
    const a = canon(el), f = canon(fresh);
    if (a !== f) out.push(`${when}: Node ${id} differs from a fresh one: ${firstDifference(a, f)}`);
  }
  return out;
}
