// What one Node, note or panel looks like on the map: its box and words, its marks (tags, time, note, door, .md, status,
// priority, Sprint pin, who links to it), its fold button, or a page's title. What a space object draws in its box is its
// own (space/objects/). Which boxes are drawn, and when an element on the page is kept instead, is space/render.ts and
// space/keptelements.ts; [BoxDrawing.keyOf] says what a box is drawn from, so a new thing drawn here must be read there too.

import { textLeft, PAGE, WHEN_MARK, type Box, PROPS_ROW } from '../layout';
import type { badgeMap } from '../board/model';
import type { priorityMap } from '../board/priority';
import { tagTint } from '../tags';
import type { pinMap } from '../sprint/model';
import { foldButton, foldCount } from '../fold';
import { font } from './font';
import { whenRect } from './whenmark';
import { type MarkRect, markRect } from './notemark';
import { doorLabel, doorRect } from './doormark';
import { docLabel, docReach, docRect, docTip } from './docmark';
import { drawPropsRow, propsIn } from './propsrow';
import type { DoorLook } from '../door';
import type { Editing } from './editing';
import { TAG } from '../tagrow';
import { hiddenRect, hiddenShown, hiddenText } from './hidemark';
import { createdLabel, pageHint } from '../page';
import type { RenderSurface } from './rendersurface';

export const SVG_NS = 'http://www.w3.org/2000/svg';
/** Zoomed out further than this the counts of who links are left off (the text is not readable, they would only crowd). */
const LINK_BADGE_MIN_SCALE = 0.4;
/** The opacity of a Node greyed by Hide Done or a filter (docs/design/top-bar-display.md section 5, rule 3: faded by half). */
const DIM = '0.5';

/** What drawing one box needs from the whole map. */
export interface DrawContext {
  byId: ReadonlyMap<string, Box>;
  colourOf: (b: Box) => string;
  ed: Editing['preview'];
  badges: ReturnType<typeof badgeMap>;
  links: ReadonlyMap<string, number>;
  /** How each door looks (its count, lost or not, its hover text). */
  doors: ReadonlyMap<string, DoorLook>;
  priorities: ReturnType<typeof priorityMap>;
  pins: ReturnType<typeof pinMap>;
  /** The zoom of the draw: what is drawn when the view moves looks like what the draw drew (fold buttons, link counts). */
  scale: number;
}

export class BoxDrawing {
  constructor(private readonly s: Pick<RenderSurface, 'host' | 'mobile' | 'notes' | 'objects' | 'page' | 'parts' | 'titlePictures'>) {}

  /** One Node, note or panel as an SVG group. */
  box(b: Box, c: DrawContext): SVGGElement {
    if (!this.movable(b)) return this.drawBox(b, c);
    const g = this.drawBox({ ...b, x: 0, y: 0 }, c);
    g.setAttribute('transform', at0(b));
    return g;
  }

  /**
   * Is [b] drawn from its own top-left corner and put in place by its group's transform (I3)? Plain Nodes are: one that
   * only moved (a Node was added above it) is moved, not built again. Not a space object, a panel, a table title or a
   * title with pictures: something in those places itself where the map is (a picture's handles, a board's corner, a
   * note's page), so they are built again where they are (docs/design/incremental-redraw.md section 6, point 4).
   */
  movable(b: Box): boolean {
    return !b.panel && !b.tableTitle && !b.pictures?.length && !this.s.objects.draws(b);
  }

  /**
   * Everything [box] draws box [b] from, as one string: the box as laid out (its place, size, words, pictures, tags),
   * its branch's colour, whether it is selected, faded or typed in, its marks (status, priority, Sprint pin, who links
   * to it, the fold button) and, for a space object, a note or a title's pictures, what they say they draw from. Two
   * draws with the same string give the same group. Null: not known (a space object that does not say): built every time.
   * It must read whatever [box] reads; the draw check (MapRender.checkPage, on in every test) finds what it misses for a Node.
   */
  keyOf(b: Box, c: DrawContext, faded: boolean): string | null {
    const s = this.s;
    const sel = s.host.selectedIds.includes(b.id);
    const linked = c.links.get(b.id);
    // (A phone's count of who links takes no tap: see linkCount.)
    const common = [c.colourOf(b), sel && s.objects.pickedInside(b.id) ? 'other' : sel, faded, linked && c.scale >= LINK_BADGE_MIN_SCALE ? linked : 0, s.mobile()];
    const object = s.objects.draws(b);
    // (The zoom only while a finger's area is sized by it.)
    const doc = b.docMark ? [b.docMark, this.docTouch(b) ? c.scale : 0] : [];
    if (b.panel || object) {
      // Around a space object the drawing itself reads only the box's place, size, level and tags; what the object reads
      // more of the box (a note's text) is in what the object says (a long note is not written out here at every draw).
      const own = object ? s.objects.keyOf(b, sel) : '';
      return own === null ? null : JSON.stringify([b.id, b.x, b.y, b.w, b.h, b.depth, b.side, !!b.panel, b.tags ?? null, ...common, own, ...doc]);
    }
    const typed = b.id === c.ed?.id;
    let inside: unknown = null;
    if (typed) inside = null; // the editor is over it: no words are drawn
    // A page's title draws the file's name while it has none, and the date in the words of today's locale.
    else if (b.page) inside = [b.title.trim() === '' ? pageHint(s.host.ownPath) : '', createdLabel(b.page.created)];
    else if (b.tableTitle) {
      inside = s.notes.drawKey?.({ ...b, noteText: b.title }) ?? null;
      if (inside === null) return null;
    } else if (b.rich) {
      const own = s.notes.drawKey?.(b) ?? null;
      if (own === null) return null;
      inside = [own, b.pictures?.length ? s.titlePictures?.keyOf(b) ?? '' : ''];
    }
    // A plain Node is drawn from its own corner, put in place by its group (I3): where it is, is not part of how it looks.
    const at = this.movable(b) ? { ...b, x: 0, y: 0 } : b;
    return JSON.stringify([at, ...common, typed, inside, c.badges.get(b.id) ?? null, c.priorities.get(b.id) ?? null, c.pins.has(b.id), foldButton(at, sel, c.scale), hiddenShown(b, c.scale), b.doorMark ? c.doors.get(b.id) ?? null : null, ...doc]);
  }

  /** Box [b]'s group, everything in it where [b] says (box() gives a plain Node its own corner as [b]). */
  private drawBox(b: Box, c: DrawContext): SVGGElement {
    const s = this.s, page = s.page, ed = c.ed;
    const f = font(b.depth);
    const colour = c.colourOf(b);
    const g = page.createElementNS(SVG_NS, 'g');
    g.dataset.id = b.id;
    // Kept by Hide Done or a filter for what is below it (a Done parent with work still open, the way to a match): greyed.
    if (b.dim) g.setAttribute('opacity', DIM);
    const rect = page.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', `${b.x}`);
    rect.setAttribute('y', `${b.y}`);
    rect.setAttribute('width', `${b.w}`);
    rect.setAttribute('height', `${b.h}`);
    rect.setAttribute('rx', b.depth === 0 ? '10' : '6');
    rect.setAttribute('fill', b.depth === 0 ? '#2b3a4e' : b.sum ? 'var(--forma-background-primary, #fff)' : b.depth === 1 ? colour + '22' : 'transparent');
    const sel = s.host.selectedIds.includes(b.id);
    rect.setAttribute('stroke', sel ? '#2f80ed' : b.depth === 1 ? colour : 'transparent');
    // Selected as a card of a box beside its branch: that card has the edge, this one a pale one.
    if (sel && s.objects.pickedInside(b.id)) rect.setAttribute('stroke-opacity', '.4');
    rect.setAttribute('stroke-width', sel ? '3' : '1.5');
    g.appendChild(rect);
    if (b.page) {
      this.drawPageTitle(g, b, rect, sel, b.id === ed?.id);
      this.linkCount(g, b, c);
      return g;
    }
    // A panel (a box the layout measured as an object) has the panel outline and nothing of a Node's own, whichever
    // object draws in it.
    if (b.panel) {
      rect.setAttribute('rx', '10');
      rect.setAttribute('stroke', sel ? '#568bde' : colour);
      rect.setAttribute('stroke-width', sel ? '4' : '2');
      // (The row of its file's properties is below what the object draws.)
      s.objects.draw(g, rect, propsIn(b) ? { ...b, h: b.h - PROPS_ROW.h } : b, sel);
      this.drawDocMark(g, b, c);
      this.drawProps(g, b, c);
      this.linkCount(g, b, c);
      return g;
    }
    if (s.objects.draw(g, rect, b, sel)) {
      this.drawTags(g, b);
      this.linkCount(g, b, c);
      return g;
    }
    // The topic being edited shows the editor's text instead (Xmind hides its own).
    if (b.tableTitle && b.id !== ed?.id) {
      const table = s.notes.draw({ ...b, noteText: b.title });
      table.classList.toggle('fn-central-table', b.depth === 0);
      g.appendChild(table);
    } else if (b.id !== ed?.id && b.rich) {
      g.appendChild(s.notes.draw(b));
      if (b.pictures) s.titlePictures?.draw(g, b);
    } else if (b.id !== ed?.id) b.lines.forEach((line, i) => {
      const t = page.createElementNS(SVG_NS, 'text');
      t.setAttribute('x', `${textLeft(b, f.padX)}`);
      t.setAttribute('y', `${b.y + f.padY + f.size * (1.3 * i + 1)}`);
      t.setAttribute('font-size', `${f.size}`);
      t.setAttribute('font-weight', `${f.weight}`);
      t.setAttribute('font-family', 'sans-serif');
      t.setAttribute('fill', b.depth === 0 ? '#fff' : 'var(--forma-text-normal)');
      t.textContent = line;
      g.appendChild(t);
    });
    this.drawNumber(g, b);
    this.drawTags(g, b);
    this.drawWhen(g, b);
    this.drawNoteMark(g, b);
    this.drawDoorMark(g, b, c);
    this.drawDocMark(g, b, c);
    this.drawProps(g, b, c);
    if (b.depth >= 2) {
      // Xmind draws sub-topics as text on an underline.
      const u = page.createElementNS(SVG_NS, 'path');
      u.setAttribute('d', `M${b.x},${b.y + b.h} H${b.x + b.w}`);
      u.setAttribute('stroke', colour);
      u.setAttribute('stroke-width', '1.5');
      g.appendChild(u);
    }
    const badge = c.badges.get(b.id);
    if (badge) {
      const bx = b.side > 0 ? b.x + b.w : b.x;
      g.appendChild(badge === 'ref' ? s.parts.refBadge(bx, b.y) : s.parts.statusBadge(badge, bx, b.y));
    }
    const prio = c.priorities.get(b.id);
    // Top corner nearest the parent, opposite the status badge.
    if (prio) g.appendChild(s.parts.priorityBadge(prio, b.side > 0 ? b.x : b.x + b.w, b.y));
    // In a Sprint: a pin on the bottom corner nearest the status badge (src/sprint/model.ts).
    if (c.pins.has(b.id)) g.appendChild(s.parts.pinBadge(b.side > 0 ? b.x + b.w : b.x, b.y + b.h));
    this.linkCount(g, b, c);
    // Xmind's fold / unfold button (fold.ts).
    const fb = foldButton(b, sel, c.scale);
    if (fb) {
      if (fb.folded) {
        const line = page.createElementNS(SVG_NS, 'path');
        line.setAttribute('d', `M${fb.edgeX},${fb.cy} H${fb.cx}`);
        line.setAttribute('stroke', colour);
        line.setAttribute('stroke-width', b.depth === 1 ? '2.5' : '1.5');
        g.appendChild(line);
      }
      const circle = page.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', `${fb.cx}`);
      circle.setAttribute('cy', `${fb.cy}`);
      circle.setAttribute('r', `${fb.r}`);
      circle.setAttribute('fill', 'var(--forma-background-primary)');
      circle.setAttribute('stroke', colour);
      circle.setAttribute('stroke-width', '1');
      g.appendChild(circle);
      if (fb.folded) {
        const n = foldCount(b.hiddenChildren);
        const t = page.createElementNS(SVG_NS, 'text');
        t.setAttribute('x', `${fb.cx}`);
        t.setAttribute('y', `${fb.cy}`);
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('dominant-baseline', 'central');
        t.setAttribute('font-size', n === '···' ? '12' : '10');
        t.setAttribute('font-weight', n === '···' ? '500' : '300');
        t.setAttribute('font-family', 'Helvetica, Arial, sans-serif');
        t.setAttribute('fill', colour);
        t.textContent = n;
        g.appendChild(t);
      }
    }
    // Nodes hidden right under this one by Hide Done or a filter: its "✓ N" (a click shows them: space/gestures.ts).
    if (hiddenShown(b, c.scale)) g.appendChild(this.hiddenMark(b, colour));
    return g;
  }

  /**
   * A page's title (docs/design/page-space.md): its words at the top left with no box (the file's name in grey while it
   * has none), a line under them as wide as the title, and the date the page was made below the line. Selected, the box
   * shows a thin outline. [typed]: the editor is over the words, which are not drawn.
   */
  private drawPageTitle(g: SVGGElement, b: Box, rect: SVGRectElement, sel: boolean, typed: boolean): void {
    const page = this.s.page, f = font(b.depth), mark = b.page!;
    rect.setAttribute('x', `${b.x - 6}`);
    rect.setAttribute('y', `${b.y - 4}`);
    rect.setAttribute('width', `${b.w + 12}`);
    rect.setAttribute('height', `${mark.textH + 8}`);
    rect.setAttribute('rx', '4');
    rect.setAttribute('fill', 'transparent');
    rect.setAttribute('stroke', sel ? '#2f80ed' : 'transparent');
    rect.setAttribute('stroke-width', '1.5');
    if (!typed) {
      const empty = b.title.trim() === '';
      // An empty title was measured as the grey name (space/measure.ts): its lines, or the name on one line.
      const named = b.lines.some((l) => l.trim() !== '');
      (empty && !named ? [pageHint(this.s.host.ownPath)] : b.lines).forEach((line, i) => {
        const t = page.createElementNS(SVG_NS, 'text');
        t.setAttribute('x', `${b.x + f.padX}`);
        t.setAttribute('y', `${b.y + f.padY + f.size * (1.3 * i + 1) - f.size * 0.15}`);
        t.setAttribute('font-size', `${f.size}`);
        t.setAttribute('font-weight', `${f.weight}`);
        t.setAttribute('font-family', 'sans-serif');
        t.setAttribute('fill', empty ? 'var(--forma-text-faint)' : 'var(--forma-text-normal)');
        t.textContent = line;
        g.appendChild(t);
      });
    }
    const ruleY = b.y + mark.textH + PAGE.rule;
    const rule = page.createElementNS(SVG_NS, 'path');
    rule.setAttribute('d', `M${b.x},${ruleY} H${b.x + b.w}`);
    rule.setAttribute('stroke', 'var(--forma-background-modifier-border)');
    rule.setAttribute('stroke-width', '1');
    rule.dataset.forma = 'page-rule';
    g.appendChild(rule);
    const label = createdLabel(mark.created);
    if (label) {
      const d = page.createElementNS(SVG_NS, 'text');
      d.setAttribute('x', `${b.x}`);
      d.setAttribute('y', `${ruleY + PAGE.dateBase}`);
      d.setAttribute('font-size', `${PAGE.dateSize}`);
      d.setAttribute('font-family', 'sans-serif');
      d.setAttribute('fill', 'var(--forma-text-muted)');
      d.setAttribute('xml:space', 'preserve');
      d.style.whiteSpace = 'pre';
      d.dataset.forma = 'page-date';
      d.textContent = label;
      g.appendChild(d);
    }
  }

  /** The chips of a Node's tags (layout.ts Box.tags): a tinted pill for each, the colour from its name; "+N" is plain. */
  private drawTags(g: SVGGElement, b: Box): void {
    if (!b.tags) return;
    const page = this.s.page;
    for (const c of b.tags.chips) {
      const x = b.x + c.x, y = b.y + b.tags.y;
      const pill = page.createElementNS(SVG_NS, 'rect');
      pill.setAttribute('x', `${x}`);
      pill.setAttribute('y', `${y}`);
      pill.setAttribute('width', `${c.w}`);
      pill.setAttribute('height', `${TAG.h}`);
      pill.setAttribute('rx', `${TAG.h / 2}`);
      pill.setAttribute('fill', c.name === null ? 'rgba(130, 130, 130, 0.25)' : tagTint(c.name));
      pill.dataset.forma = 'tag';
      if (c.name !== null) pill.dataset.tag = c.name;
      g.appendChild(pill);
      const t = page.createElementNS(SVG_NS, 'text');
      t.setAttribute('x', `${x + c.w / 2}`);
      t.setAttribute('y', `${y + TAG.h / 2}`);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('dominant-baseline', 'central');
      t.setAttribute('font-size', `${TAG.size}`);
      t.setAttribute('font-weight', '500');
      t.setAttribute('font-family', 'sans-serif');
      t.setAttribute('fill', b.depth === 0 && !b.floating ? '#fff' : 'var(--forma-text-normal)');
      t.setAttribute('pointer-events', 'none');
      t.textContent = c.text;
      g.appendChild(t);
    }
  }

  /** The number of a numbered list, light grey before the title's first line (note/numbers.ts); no part of the title. */
  private drawNumber(g: SVGGElement, b: Box): void {
    if (!b.num || b.tableTitle) return;
    const f = font(b.depth);
    const t = this.s.page.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', `${b.x + f.padX}`);
    t.setAttribute('y', `${b.y + f.padY + f.size}`);
    t.setAttribute('font-size', `${f.size}`);
    t.setAttribute('font-family', 'sans-serif');
    t.setAttribute('fill', 'var(--forma-text-faint, #999)');
    t.dataset.forma = 'number';
    t.textContent = b.num.text;
    g.appendChild(t);
  }

  /** The label of a Node's time (space/whenmark.ts): a tinted pill, red when it runs outside the time of the Node above. */
  private drawWhen(g: SVGGElement, b: Box): void {
    const r = whenRect(b);
    if (!r) return;
    const page = this.s.page;
    const late = b.when!.late;
    const pill = page.createElementNS(SVG_NS, 'rect');
    pill.setAttribute('x', `${r.x}`);
    pill.setAttribute('y', `${r.y}`);
    pill.setAttribute('width', `${r.w}`);
    pill.setAttribute('height', `${r.h}`);
    pill.setAttribute('rx', '4');
    pill.setAttribute('fill', late ? 'rgba(214, 69, 69, 0.18)' : 'rgba(127, 109, 242, 0.16)');
    pill.dataset.forma = 'when';
    if (late) pill.dataset.late = 'true';
    g.appendChild(pill);
    const t = page.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', `${r.x + r.w / 2}`);
    t.setAttribute('y', `${r.y + r.h / 2}`);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('font-size', `${WHEN_MARK.size}`);
    t.setAttribute('font-weight', '500');
    t.setAttribute('font-family', 'sans-serif');
    t.setAttribute('fill', late ? 'var(--forma-text-error, #d64545)' : b.depth === 0 && !b.floating ? '#fff' : 'var(--forma-text-accent, #6a55d9)');
    t.textContent = b.when!.text;
    g.appendChild(t);
  }

  /** The page icon after the title of a Node that has a note (space/notemark.ts): the "file-text" icon, in the text's colour. */
  private drawNoteMark(g: SVGGElement, b: Box): void {
    const r = markRect(b);
    if (!r) return;
    const page = this.s.page;
    const icon = page.createElementNS(SVG_NS, 'g');
    icon.dataset.forma = 'note-mark';
    icon.setAttribute('transform', `translate(${r.x} ${r.y}) scale(${r.w / 24})`);
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', b.depth === 0 && !b.floating ? '#fff' : 'var(--forma-text-normal)');
    icon.setAttribute('stroke-width', '2');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    icon.setAttribute('opacity', '0.7');
    icon.setAttribute('pointer-events', 'none');
    for (const d of ['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M10 9H8', 'M16 13H8', 'M16 17H8']) {
      const path = page.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      icon.appendChild(path);
    }
    g.appendChild(icon);
  }

  /**
   * The mark of a door (space/doormark.ts): a pill "↘3" in the colour of the words, grey and "↘?" when its file is lost;
   * its tooltip shows the file's first two levels (door.ts peekText). A click on it opens the file (space/gestures.ts).
   */
  private drawDoorMark(g: SVGGElement, b: Box, c: DrawContext): void {
    const r = doorRect(b);
    if (!r) return;
    const look = c.doors.get(b.id) ?? null;
    const lost = !!look?.lost;
    const ink = lost ? 'var(--forma-text-faint, #999)' : b.depth === 0 && !b.floating ? '#fff' : 'var(--forma-text-normal)';
    const mark = this.pill(r, doorLabel(look?.count ?? null, lost), ink, lost, look?.tip);
    mark.dataset.forma = 'door-mark';
    mark.dataset.door = b.id;
    if (lost) mark.dataset.lost = '1';
    g.appendChild(mark);
  }

  /** A mark in a title: [label] in a pill at [r], dashed when what it leads to is lost. */
  private pill(r: MarkRect, label: string, ink: string, lost: boolean, tip?: string): SVGGElement {
    const page = this.s.page;
    const mark = page.createElementNS(SVG_NS, 'g');
    const pill = page.createElementNS(SVG_NS, 'rect');
    pill.setAttribute('x', `${r.x}`);
    pill.setAttribute('y', `${r.y}`);
    pill.setAttribute('width', `${r.w}`);
    pill.setAttribute('height', `${r.h}`);
    pill.setAttribute('rx', `${r.h / 2}`);
    pill.setAttribute('fill', 'transparent');
    pill.setAttribute('stroke', ink);
    pill.setAttribute('stroke-width', '1.2');
    pill.setAttribute('opacity', '0.75');
    if (lost) pill.setAttribute('stroke-dasharray', '3 2');
    mark.appendChild(pill);
    const t = page.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', `${r.x + r.w / 2}`);
    t.setAttribute('y', `${r.y + r.h / 2}`);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('font-size', '11');
    t.setAttribute('font-family', 'sans-serif');
    t.setAttribute('fill', ink);
    t.setAttribute('pointer-events', 'none');
    t.textContent = label;
    mark.appendChild(t);
    if (tip) {
      const says = page.createElementNS(SVG_NS, 'title');
      says.textContent = tip;
      mark.appendChild(says);
    }
    return mark;
  }

  /** Can the mark of the .md of [b] be pressed: always with a mouse; with a finger on the one selected Node, as a door's. */
  private docTouch(b: Box): boolean {
    const { host } = this.s;
    return this.s.mobile() && host.selected === b.id && host.selectedIds.length === 1;
  }

  /** The mark of a Node or board that shows an .md (space/docmark.ts): a press on it is a note box's (space/objects/notes.ts tapAt). */
  private drawDocMark(g: SVGGElement, b: Box, c: DrawContext): void {
    const r = docRect(b);
    if (!r) return;
    const d = b.docMark!, gone = d.state === 'gone', touch = this.docTouch(b);
    const ink = d.state !== 'open' ? 'var(--forma-text-faint, #999)' : b.depth === 0 && !b.floating && !b.panel ? '#fff' : 'var(--forma-text-normal)';
    const mark = this.pill(r, docLabel(d), ink, gone, docTip(d));
    mark.dataset.docMark = d.state;
    if (touch || !this.s.mobile()) {
      const to = docReach(b, c.scale, touch)!;
      const area = this.s.page.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of [['x', to.x], ['y', to.y], ['width', to.w], ['height', to.h]] as const) area.setAttribute(k, `${v}`);
      area.setAttribute('fill', 'transparent');
      mark.insertBefore(area, mark.firstChild);
      Object.assign(mark.dataset, { forma: 'note-doc', id: b.id, act: gone ? 'choose' : 'open' });
      mark.style.cursor = 'pointer';
    }
    g.appendChild(mark);
  }

  /** The row of the properties of the .md of a Node or board: pressed with a mouse, or with a finger on the one selected, as its mark. */
  private drawProps(g: SVGGElement, b: Box, c: DrawContext): void {
    const touch = this.docTouch(b);
    drawPropsRow(g, b, touch || !this.s.mobile(), touch ? c.scale : 0, b.depth === 0 && !b.panel ? '#fff' : 'var(--forma-text-muted)');
  }

  /** Who links to it: a count in the corner that is free (notes, panels and floating Nodes: top right; the others: bottom, away from the parent). */
  private linkCount(g: SVGGElement, b: Box, c: DrawContext): void {
    const s = this.s, linked = c.links.get(b.id);
    if (!linked || c.scale < LINK_BADGE_MIN_SCALE) return;
    const floating = !!b.floating || !!b.noteLines || !!b.panel;
    const at = floating ? { x: b.x + b.w - 12, y: b.y } : { x: b.side > 0 ? b.x + 12 : b.x + b.w - 12, y: b.y + b.h };
    g.appendChild(s.parts.linkBadge(linked, b.id, at.x, at.y, !s.mobile()));
  }

  /** The small "✓ N" under a Node that has Nodes hidden under it (docs/design/top-bar-display.md section 5). */
  private hiddenMark(b: Box, colour: string): SVGGElement {
    const page = this.s.page, n = b.hiddenHere ?? 0, r = hiddenRect(b, n);
    const m = page.createElementNS(SVG_NS, 'g');
    m.setAttribute('class', 'fn-hidmark');
    m.dataset.hidden = String(n);
    m.style.cursor = 'pointer';
    const tip = page.createElementNS(SVG_NS, 'title');
    tip.textContent = `${n} hidden here · click to show`;
    m.appendChild(tip);
    const rect = page.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', `${r.x}`);
    rect.setAttribute('y', `${r.y}`);
    rect.setAttribute('width', `${r.w}`);
    rect.setAttribute('height', `${r.h}`);
    rect.setAttribute('rx', `${r.h / 2}`);
    rect.setAttribute('fill', 'var(--forma-background-primary)');
    rect.setAttribute('stroke', colour);
    rect.setAttribute('stroke-width', '1');
    m.appendChild(rect);
    const t = page.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', `${r.x + r.w / 2}`);
    t.setAttribute('y', `${r.y + r.h / 2}`);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('font-size', '10');
    t.setAttribute('font-family', 'Helvetica, Arial, sans-serif');
    t.setAttribute('fill', colour);
    t.textContent = hiddenText(n);
    m.appendChild(t);
    return m;
  }
}

/** The transform that puts a group drawn from its own corner where box [b] is (I3). */
export function at0(b: Box): string {
  return `translate(${b.x},${b.y})`;
}
