// The connectors of the map as laid out (docs/design/connectors.md, C2): worked out once after each layout, asked by the
// drawing (space/render.ts) which are near the screen and how each looks, and by a drag of Nodes (space/nodedrag.ts) for
// the lines that follow the hand. Only calculates; the element is space/connectordraw.ts.

import { type Connector, type End, type InSight, connectorsIn, joined } from '../connectorends';
import { Field, type Way, areaOf, wayOf, wordsArea } from '../connectorpath';
import { type Box, hangsFrom } from '../layout';
import { type Area, FRAME, type Pt, fitted } from '../treeframes';
import type { RawSheet } from '../xmind';
import type { ConnectorLook } from './connectordraw';
import { type CullRect, meets } from './cull';

/** A connector where it is drawn. */
export interface LaidConnector { connector: Connector; way: Way; words: string; wide: number; area: Area }

/** [laid], what it was worked out from, and the part of the map that was looked at for it (null: none). */
interface Worked { laid: LaidConnector; seen: Area | null }

const meet = (p: Area, q: Area): boolean => p.x <= q.x + q.w && q.x <= p.x + p.w && p.y <= q.y + q.h && q.y <= p.y + p.h;
const SIDES = ['left', 'right', 'top', 'bottom'] as const;
/** Less than this is no difference (what adding up parts of a pixel leaves). */
const HAIR = 1e-8;
/** Is [p] rectangle [q] moved by [d]? */
const movedBy = (p: Area, q: Area, d: Pt): boolean => p.w === q.w && p.h === q.h && Math.abs(p.x - q.x - d.x) < HAIR && Math.abs(p.y - q.y - d.y) < HAIR;
/** Is [e] what [was] was, moved by [d], for the way of a line? */
const stays = (e: End, was: End, d: Pt): boolean => e.areas.length === was.areas.length && e.areas.every((a, i) => movedBy(a, was.areas[i], d))
  && SIDES.every((s) => e.sides?.[s]?.cost === was.sides?.[s]?.cost && e.sides?.[s]?.gap === was.sides?.[s]?.gap);

/** [w], moved by [d]. */
function shifted(w: Way, d: Pt): Way {
  const pt = (p: Pt): Pt => ({ x: p.x + d.x, y: p.y + d.y });
  return { a: pt(w.a), c1: pt(w.c1), c2: pt(w.c2), b: pt(w.b), words: pt(w.words) };
}

/** Things are kept by strips of the map this high, so that a line asks only the ones at its height. */
const STRIP = 256;

/** What is new since the last layout, asked by the lines that may keep their way: all of a line and round it, moved by the same. */
class News {
  /** Where each thing was and is; left out: it was not there, or is gone. */
  private readonly things: { was?: Area; now?: Area }[] = [];
  /** By how far a line moved: what did not move with it, where it was for the line; and how many of [things] were looked at. */
  private readonly others = new Map<string, { strips: Map<number, Area[]>; next: number }>();

  /** [was], [now]: the corner nothing goes past (a page), then and now. */
  constructor(private readonly was: Pt | null, private readonly now: Pt | null) {}

  add(was: Area | undefined, now: Area | undefined): void { this.things.push({ was, now }); }

  /** Is all in [seen] as it was, but moved by [d]? */
  none(seen: Area, d: Pt): boolean {
    const past = (e: Pt | null, by: Pt): boolean => !!e && (seen.x <= e.x - by.x || seen.y <= e.y - by.y);
    if (past(this.was, { x: 0, y: 0 }) || past(this.now, d)) return false;
    const key = `${Math.round(d.x * 1e4)} ${Math.round(d.y * 1e4)}`;
    let o = this.others.get(key);
    if (!o) this.others.set(key, o = { strips: new Map(), next: 0 });
    const { strips } = o, put = (a: Area): void => {
      for (let i = Math.floor(a.y / STRIP); i <= Math.floor((a.y + a.h) / STRIP); i++) { const at = strips.get(i); if (at) at.push(a); else strips.set(i, [a]); }
    };
    for (; o.next < this.things.length; o.next++) {
      const { was, now } = this.things[o.next];
      if (was && now && movedBy(now, was, d)) continue;
      if (was) put(was);
      if (now) put({ x: now.x - d.x, y: now.y - d.y, w: now.w, h: now.h });
    }
    for (let i = Math.floor(seen.y / STRIP); i <= Math.floor((seen.y + seen.h) / STRIP); i++) for (const a of strips.get(i) ?? []) if (meet(a, seen)) return false;
    return true;
  }
}

/** Nothing is drawn further left or up than this from the first thing of a page: the view stops near there. */
const PAGE_ROOM = 12;

/** Is end [e] among [moved] (Nodes, and the free frames by their ids)? A boundary is when all its Nodes in sight are. */
const goes = (e: End, moved: ReadonlySet<string>): boolean =>
  moved.has(e.box?.id ?? e.frame!.key) || (!!e.frame && !e.frame.free && e.frame.pieces.every((p) => p.ids.every((id) => moved.has(id))));

export class ConnectorLayer {
  /** Those in sight, in the order of the file: later ones on top. */
  laid: readonly LaidConnector[] = [];
  private boxes: ReadonlyMap<string, Box> = new Map();
  private edge: Pt | null = null;
  /** The last layout's lines by key, in their order, and where every box was then. */
  private worked = new Map<string, Worked>();
  private were = new Map<string, Area>();
  /** The things on the map without the ones being dragged, while they are. */
  private around: { moved: ReadonlySet<string>; field: Field } | null = null;

  /** [widthOf]: how wide the words of a line are. */
  constructor(private readonly widthOf: (words: string) => number) {}

  /** The lines of [sheet] with the map laid out as [s] has it. */
  lay(sheet: RawSheet, s: InSight): void {
    this.around = null;
    this.boxes = s.boxes;
    const connectors = connectorsIn(sheet, s);
    if (connectors.length === 0) { this.laid = []; this.worked = new Map(); this.were = new Map(); return; }
    const edge = this.edge;
    this.edge = null;
    if ([...s.boxes.values()].some((b) => b.page)) {
      let x = Infinity, y = Infinity;
      for (const b of [...s.boxes.values(), ...s.frames.flatMap((f) => (f.free ? f.pieces : []))]) { x = Math.min(x, b.x); y = Math.min(y, b.y); }
      this.edge = { x: x - PAGE_ROOM, y: y - PAGE_ROOM };
    }
    const field = new Field(s.boxes.values(), this.edge);
    const had = this.worked, news = this.news(connectors, edge), ordered = this.inOrder(connectors);
    this.worked = new Map();
    this.laid = connectors.map((c) => {
      const old = had.get(c.key), w = this.place(c, field, ordered ? old : undefined, news), { laid } = w;
      // Its words are in the way of the lines after it.
      const words = laid.wide > 0 ? wordsArea(laid.way.words, laid.wide) : undefined;
      if (words) field.add(words);
      if (laid.way !== old?.laid.way) news.add(old && old.laid.wide > 0 ? wordsArea(old.laid.way.words, old.laid.wide) : undefined, words);
      this.worked.set(c.key, w);
      return laid;
    });
  }

  /** Do the lines that were there before come in the order they had? */
  private inOrder(connectors: readonly Connector[]): boolean {
    const order = new Map([...this.worked.keys()].map((key, i) => [key, i]));
    let last = -1;
    return connectors.every((c) => { const i = order.get(c.key) ?? last; const ok = i >= last; last = i; return ok; });
  }

  /** What came, went or moved since the last layout: the boxes, and the words of lines that are gone. [edge]: a page's then. */
  private news(connectors: readonly Connector[], edge: Pt | null): News {
    const out = new News(edge, this.edge), were = this.were;
    this.were = new Map();
    for (const b of this.boxes.values()) {
      const at = { x: b.x, y: b.y, w: b.w, h: b.h };
      this.were.set(b.id, at);
      out.add(were.get(b.id), at);
    }
    for (const [id, was] of were) if (!this.were.has(id)) out.add(was, undefined);
    const keys = new Set(connectors.map((c) => c.key));
    for (const [key, { laid }] of this.worked) if (!keys.has(key) && laid.wide > 0) out.add(wordsArea(laid.way.words, laid.wide), undefined);
    return out;
  }

  /** Line [c] on the map. When all of it and round it moved by the same (or not at all), its way is the [old] one, moved. */
  private place(c: Connector, field: Field, old: Worked | undefined, news: News): Worked {
    const words = c.count > 1 ? `${c.count}` : fitted(c.words, this.widthOf, FRAME.nameMax), wide = words === '' ? 0 : Math.ceil(this.widthOf(words));
    const kept = old && old.laid.wide === wide && old.laid.connector.lane === c.lane ? this.moved(c, old, news) : null;
    if (kept) return { laid: { connector: c, words, wide, way: kept.way, area: kept.area }, seen: kept.seen };
    field.takeSeen();
    const way = wayOf(c, wide, field);
    return { laid: { connector: c, way, words, wide, area: areaOf(way, wide) }, seen: field.takeSeen() };
  }

  /** The way of [old] where line [c] is now; null when it has to be worked out. */
  private moved(c: Connector, old: Worked, news: News): Pick<LaidConnector, 'way' | 'area'> & Pick<Worked, 'seen'> | null {
    const { way, area, connector: was } = old.laid, p = c.from.areas[0], q = was.from.areas[0], d = { x: p.x - q.x, y: p.y - q.y };
    if (!stays(c.from, was.from, d) || !stays(c.to, was.to, d) || (old.seen && !news.none(old.seen, d))) return null;
    if (d.x === 0 && d.y === 0) return { way, area, seen: old.seen };
    const rect = (a: Area): Area => ({ x: a.x + d.x, y: a.y + d.y, w: a.w, h: a.h });
    return { way: shifted(way, d), area: rect(area), seen: old.seen && rect(old.seen) };
  }

  /** Those that meet [range] (null: all). */
  near(range: CullRect | null): LaidConnector[] {
    return range ? this.laid.filter((l) => meets(range, l.area)) : [...this.laid];
  }

  /** What [l] is drawn from. [faded]: the Nodes being dragged; [small]: its words would be too small to read. */
  look(l: LaidConnector, faded: ReadonlySet<string>, small: boolean): ConnectorLook {
    const c = l.connector;
    return {
      key: c.key, way: l.way, words: small ? '' : l.words, wide: small ? 0 : l.wide, arrows: c.arrows, dashed: c.dashed, colour: c.colour,
      faded: faded.size > 0 && (goes(c.from, faded) || goes(c.to, faded)),
    };
  }

  /**
   * The lines that follow a drag: Nodes [tops] with everything under them ([moved]) are carried by [by]. The preview shows
   * only the tops, so an end further down is put away in its top. One with both its ends carried goes along as it is.
   */
  carried(tops: readonly string[], moved: ReadonlySet<string>, by: Pt, small: boolean): ConnectorLook[] {
    const mine = this.laid.filter((l) => goes(l.connector.from, moved) || goes(l.connector.to, moved));
    if (mine.length === 0) return [];
    if (this.around?.moved !== moved) this.around = { moved, field: new Field([...this.boxes.values()].filter((b) => !moved.has(b.id)), this.edge) };
    const lifted = new Set(tops), move = (a: Area): Area => ({ x: a.x + by.x, y: a.y + by.y, w: a.w, h: a.h });
    // (What is seen in the preview is in the way where it is now.)
    const field = new Field(tops.flatMap((id) => { const b = this.boxes.get(id); return b ? [move(b)] : []; }), this.edge, this.around.field);
    const there = (e: End): End | null => {
      if (!goes(e, moved)) return e;
      let end = e;
      if (!lifted.has(e.box?.id ?? e.frame!.key) && !e.frame?.ids.some((id) => lifted.has(id))) {
        let up = this.boxes.get(e.box?.id ?? e.frame!.pieces[0].ids[0]);
        while (up && !lifted.has(up.id)) {
          // (The Node of a summary goes with the Nodes it is about.)
          const id: string | null = up.sum?.ids.find((x) => lifted.has(x)) ?? hangsFrom(up);
          up = id ? this.boxes.get(id) : undefined;
        }
        if (!up) return null;
        end = { id: up.id, areas: [up], inside: true };
      }
      return { ...end, areas: end.areas.map(move) };
    };
    const were = new Map(mine.map((l) => [l.connector.key, l]));
    return joined(mine.flatMap((l) => {
      const from = there(l.connector.from), to = there(l.connector.to);
      return from && to ? [{ ...l.connector, from, to, dashed: from.inside || to.inside }] : [];
    })).map((c) => {
      const l = were.get(c.key)!, was = l.connector, words = small ? '' : c.count === was.count ? l.words : `${c.count}`, wide = words === '' ? 0 : c.count === was.count ? l.wide : Math.ceil(this.widthOf(words));
      const whole = goes(was.from, moved) && goes(was.to, moved) && c.from.id === was.from.id && c.to.id === was.to.id;
      const way = whole ? shifted(l.way, by) : wayOf(c, wide, field);
      if (wide > 0) field.add(wordsArea(way.words, wide));
      return { key: c.key, way, words, wide, arrows: c.arrows, dashed: c.dashed, colour: c.colour, faded: false };
    });
  }
}
