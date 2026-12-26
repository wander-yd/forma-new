// The map laid out for drawing (space/render.ts): the tree with the text being typed in it, what Hide Done and the filters
// leave out, the look at one branch, the boundaries and the connectors, and the box that keeps its corner. It reads the
// document and never changes what is saved: the text being typed is put in its topic for the layout only and taken out at
// once. A draw where only the selection changed uses the last layout again (I4, docs/design/incremental-redraw.md
// section 15). Makes no element.

import { DATE_KEY, setWhen } from '../when';
import { type RawTopic, findTopic } from '../xmind';
import { detached, layoutTree, customWidthOf, hangsFrom, type Box, type MeasureNote } from '../layout';
import { docOf, openOf } from '../dockey';
import { NOTE_FLAG, isNoteBox, noteText, setNoteText } from '../note';
import { today } from '../board/model';
import { setTags } from '../tags';
import { sprintOf } from '../sprint/model';
import { typedNoteMeasure } from '../typing';
import type { Editing } from './editing';
import { lineStatuses } from '../note/linemarks';
import type { HideResult } from './hide';
import { type FramesLaid, type FrameSpecs, frameSpecs, framesIn } from '../treeframes';
import { ConnectorLayer } from './connectorlayer';
import type { Laid as LaidOut } from './freeframes';
import type { RenderSurface } from './rendersurface';
import type { ShownStep } from './pitchlayout';

/** The Node typed in while the map is laid out, and its words as saved (absent: undefined); see MapLayout.typing. */
export interface Typing { id: string; saved: Readonly<Record<string, unknown>> }

/**
 * The last layout, kept for a draw where only the selection or what the mouse is over changed (I4): what it was made
 * from (the file as it was, by its object and its version; the day, which a Sprint box reads) and the boxes. Kept only
 * for a layout that nothing moved after it (no text typed in, no box pinned to a corner or a place), so the boxes are
 * what the layout made and can be drawn again as they are.
 */
interface Laid { root: RawTopic; revision: number; day: string; boxes: Box[]; ids: Set<string> | null; asked: number; hide: string; naming: string }

/** What the last layout measured for the note being typed in (MapLayout.typedNote). */
type TypedNote = { id: string; customWidth: number | undefined; picks: string; w: number; h: number };

/** The tags, priority and time picked while typing (they add chips or a label to the box), as one string to compare. */
function picksOf(ed: NonNullable<Editing['preview']>): string {
  return JSON.stringify([ed.tags ?? null, ed.priority ?? null, ed.when ?? null]);
}

/** The note boxes of [root] whose words are here, as the drawer of notes measures them (all at once, in one layout of the page). */
export const notesToMeasure = (root: RawTopic): { text: string; customWidth?: number; from?: string }[] =>
  detached(root).filter((t) => isNoteBox(t, true) && (!docOf(t) || openOf(t))).map((t) => ({ text: noteText(t), customWidth: customWidthOf(t), from: docOf(t)?.file }));

export class MapLayout {
  /** The Nodes, notes and panels as laid out by the last draw. */
  boxes: Box[] = [];
  /** Those and the ones out of sight in a folded free frame, from the same layout. */
  laidOut: Box[] = [];
  /** What the last layout left out because a folded free frame holds it. */
  away: ReadonlySet<string> | undefined;
  /** The boundaries round them (src/treeframes.ts), from the same layout. */
  frames: FramesLaid = { frames: [], reach: new Map() };
  /** The lines between two things (src/connectors.ts), from the same layout. */
  readonly connectors: ConnectorLayer;
  /** What the last draw's layout hid (Hide Done, a filter). */
  private hid: HideResult | null = null;
  /** The boundaries the last draw's layout left room for. */
  private specs: FrameSpecs = new Map();
  /**
   * The note being typed in as the last layout measured it: its id, width setting, tags and priority picked while typing,
   * and its size. Null when that layout measured no note being typed in.
   */
  private typedNote: TypedNote | null = null;
  /**
   * While the map is laid out with text being typed in (withTyped): the Node typed in and its words as saved, for what
   * keys itself on the file (a Sprint box that does not show that Node is drawn from the file as saved). Null otherwise.
   */
  typing: Typing | null = null;
  /** The last layout, to draw again when only the selection changed (I4); null: the next draw lays out. */
  private laid: Laid | null = null;
  /** How many times a draw laid the map out (tests, smoke): a draw for a click does not. */
  layouts = 0;

  constructor(private readonly s: RenderSurface) {
    this.connectors = new ConnectorLayer(s.measuring.boundaryName);
  }

  /** The next draw lays the map out, whatever changed. */
  forget(): void {
    this.laid = null;
  }

  /** The tree laid out for the map, with the boards and Sprint boxes in it (a layout for a draw, or asked by an edit). */
  layout(root: RawTopic, measureNote: MeasureNote = this.s.measuring.note, hide = true): Box[] {
    return this.layWith(root, this.specsOf(root), measureNote, hide);
  }

  /** Everything the file has, laid out with nothing hidden and no look at one branch (what is in a free frame, out of sight or not). */
  everything(root: RawTopic): LaidOut {
    const specs = this.specsOf(root), boxes = this.layWith(root, specs, this.s.measuring.note, false, true);
    this.s.pins.apply(boxes, this.s.host.doc?.sheets); // (as they are seen)
    return { boxes, reach: framesIn(specs, boxes, true).reach };
  }

  /** What is drawn now, with how far each Node reaches. */
  drawn(): LaidOut { return { boxes: this.boxes, reach: framesIn(this.specs, this.boxes, true).reach }; }

  /**
   * Lays the map [root] out for a draw, with the text being typed ([ed]) in it. [mayReuse]: only what is selected or what
   * the mouse is over changed, so the last layout may do ([again]). [pinned]: the box kept at its corner; [byId]: the boxes.
   */
  lay(root: RawTopic, ed: Editing['preview'], mayReuse: boolean): { again: boolean; pinned: { id: string; x: number; y: number } | null; byId: Map<string, Box> } {
    const s = this.s, step = s.step?.();
    if (step) return this.layStep(root, step);
    const again = mayReuse ? this.reusable(root, ed) : null;
    if (again) {
      this.boxes = again;
      this.typedNote = null;
    } else this.layoutTyped(root, ed);
    // A note (or a floating Node's title) being typed in grows right and down from its top-left corner, so the text does not drift.
    // The same while its width is dragged (right edge only).
    const pinned = ed?.anchor ? { id: ed.id, ...ed.anchor } : s.pinned();
    if (pinned) {
      const nb = this.boxes.find((b) => b.id === pinned.id);
      if (nb) {
        const dx = pinned.x - nb.x, dy = pinned.y - nb.y;
        nb.x = pinned.x; nb.y = pinned.y;
        // A floating Node's own branches move with it while its title is typed in (a note box has none).
        if (ed?.anchor && (dx || dy)) for (const b of descendantsOf(this.boxes, nb.id)) { b.x += dx; b.y += dy; }
      }
    }
    if (!again) this.frames = this.layFrames(root);
    const byId = new Map(this.boxes.map((b) => [b.id, b]));
    if (!again) this.layConnectors(root, byId);
    return { again: again !== null, pinned, byId };
  }

  /** A step of a Pitch: laid out already (space/pitchlayout.ts), and only what it shows of that is drawn. */
  private layStep(root: RawTopic, { laid, ids, frames }: ShownStep): { again: boolean; pinned: null; byId: Map<string, Box> } {
    this.laid = this.typedNote = this.hid = null;
    this.away = undefined;
    this.specs = laid.specs;
    this.laidOut = laid.boxes;
    this.boxes = laid.boxes.filter((b) => ids.has(b.id));
    this.frames = frames;
    const byId = new Map(this.boxes.map((b) => [b.id, b])), out = new Set(laid.boxes.map((b) => b.id));
    this.connectors.lay(this.s.host.doc!.sheets[0], { root, shown: laid.view, boxes: byId, frames: frames.frames, hidden: (id) => out.has(id) && !ids.has(id) });
    return { again: false, pinned: null, byId };
  }

  /**
   * The boxes of the last layout, for a draw where only the selection changed (I4), or null: lay out. Used when the file
   * is the same object at the same version on the same day, the objects were asked about no other layout since, nothing is
   * typed in, pinned to a place or dragged, no object has something going on that rebuilds it, and every selected Node is
   * a box of that layout or drawn inside an object
   * (a card of a board built for it: a selected card of a board not built yet needs the layout to build it).
   */
  private reusable(root: RawTopic, ed: Editing['preview']): Box[] | null {
    const l = this.laid, s = this.s;
    if (!l || ed || l.root !== root || l.revision !== s.host.revision || l.day !== today()) return null;
    // The objects were asked about another layout since (an edit that measured, Fold to level): they hold what that one built.
    if (l.asked !== s.objects.asked) return null;
    // Hide Done or a filter changed, or the selection moved off a Node shown only because it was selected (it hides now).
    if (l.hide !== (s.hideKey?.() ?? '')) return null;
    if (l.naming !== this.namingKey()) return null; // a boundary's name is laid out as it is typed
    if (s.pinned() || s.dragged().length > 0 || !s.pins.empty || s.objects.busy()) return null;
    const ids = s.host.selectedIds;
    if (ids.length > 0) {
      const has = l.ids ??= new Set(l.boxes.map((b) => b.id));
      if (!ids.every((id) => has.has(id) || s.objects.drawsInside(id) || !!s.freeFrames?.is(id))) return null;
    }
    return l.boxes;
  }

  private namingKey(): string {
    const n = this.s.boundaries?.naming;
    return n ? `${n.key}\n${n.text}` : '';
  }

  /** The boundaries round the boxes as laid out now, the free frames before them: they are under the others. */
  private layFrames(root: RawTopic): FramesLaid {
    const free = this.s.freeFrames, shown = this.s.shown?.(root) ?? root, any = !!free?.any(shown);
    const laid = framesIn(this.specs, this.boxes, any);
    // (What is in a folded one is laid out all the same: the frames go by it.)
    const all = this.laidOut.length > this.boxes.length ? { boxes: this.laidOut, reach: framesIn(this.specs, this.laidOut, true).reach } : { boxes: this.boxes, reach: laid.reach };
    const first = free?.lay(shown, all, this.s.boundaries?.naming ?? null) ?? [];
    return first.length > 0 ? { frames: [...first, ...laid.frames], reach: laid.reach } : laid;
  }

  /** The boundaries of the file, as they are to be laid out now. */
  private specsOf(root: RawTopic): FrameSpecs {
    const b = this.s.boundaries;
    return frameSpecs(root, this.s.measuring.boundaryName, b?.naming ?? null, b?.lookedAt() ?? null);
  }

  private layWith(root: RawTopic, specs: FrameSpecs, measureNote: MeasureNote, hide: boolean, whole = false, tell?: (hid: HideResult | null) => void): Box[] {
    const shown = (whole ? null : this.s.shown?.(root)) ?? root;
    // Hide Done and the filters close up what they hide, like Fold: the layout gets a pruned copy (space/hide.ts). [hide]
    // false: everything the file has (where to put something new so that it does not land on a hidden Node).
    const hid = hide ? this.s.hide?.(shown, root) ?? null : null;
    tell?.(hid);
    let panels = this.s.objects.panels();
    // How many main branches go right is counted among all of them: the ones that stay keep their side.
    // (Only for the whole map: with one branch looked at alone the central Node has that branch only.)
    if (hid && shown === root && panels && panels.right !== null) panels = { ...panels, right: hid.right(panels.right) };
    const measuring = this.s.measuring;
    const title = measuring.titles(root);
    const boxes = measuring.together(() => layoutTree(hid?.tree ?? shown, title, measureNote, panels, measuring.tags, specs));
    for (const b of boxes) if (b.docMark?.state === 'wait' && measuring.fileGone(b.id)) b.docMark = { ...b.docMark, state: 'gone' };
    if (hid && (hid.grey.size > 0 || hid.marks.size > 0)) {
      for (const b of boxes) {
        if (hid.grey.has(b.id)) b.dim = true;
        const n = hid.marks.get(b.id);
        if (n) b.hiddenHere = n;
      }
    }
    return boxes;
  }

  /**
   * Xmind lays the edited topic out with the text being typed, so its box grows and the map reflows live. The
   * document keeps the old title until editing ends (one undo step): the typed text is put in for the layout only.
   */
  private layoutTyped(root: RawTopic, ed: Editing['preview']): void {
    const s = this.s;
    this.withTyped(root, ed, (edTopic) => {
      // The saved text drops a trailing Enter or space: measure what is typed, so the box grows at once.
      // A note typed in a plain text box (phone) is measured plain; in the note editor, as drawn.
      this.typedNote = null;
      const measureNote = edTopic && ed?.note ? this.noting(typedNoteMeasure(s.measuring.note, edTopic.id, ed.text, s.measuring.typed), ed) : s.measuring.note;
      // Notes not measured yet are measured together, in one layout of the page.
      s.notes.prewarm(notesToMeasure(root));
      this.specs = this.specsOf(root);
      this.boxes = this.layWith(root, this.specs, measureNote, true, false, (hid) => { this.hid = hid; });
      this.layouts++;
      s.pins.apply(this.boxes, s.host.doc?.sheets);
      // What a folded free frame holds is left out of what is drawn; nothing else moves for it. (Not in a look at one branch.)
      this.laidOut = this.boxes;
      const away = this.away = (s.shown?.(root) ?? root) === root ? s.freeFrames?.hidden(root) : undefined;
      if (away && away.size > 0) this.boxes = this.boxes.filter((b) => !away.has(b.id));
      // Kept for a click (I4) when nothing moves the boxes after the layout: they are drawn again as the layout made them.
      this.laid = !ed && s.pins.empty && !s.pinned() ? { root, revision: s.host.revision, day: today(), boxes: this.boxes, ids: null, asked: s.objects.asked, hide: s.hideKey?.() ?? '', naming: this.namingKey() } : null;
    });
  }

  /**
   * Runs [f] with the text being typed ([ed]) and the tags picked while typing put in the topic typed in (handed to [f]),
   * and puts the saved ones back after, whatever [f] does.
   */
  private withTyped<T>(root: RawTopic, ed: Editing['preview'], f: (edTopic: RawTopic | null) => T): T {
    const edTopic = ed ? findTopic(root, ed.id) : null;
    const oldTitle = edTopic?.title;
    const oldNotes = edTopic?.notes;
    const oldFlag = edTopic?.[NOTE_FLAG];
    const oldLabels = edTopic?.['labels'];
    const oldDate = edTopic?.[DATE_KEY];
    // The tags picked from "#word" while the title is typed show at once (docs/design/typing-tags-priority.md).
    if (edTopic && ed?.tags) setTags(edTopic, ed.tags);
    if (edTopic && ed?.when) setWhen(edTopic, ed.when); // and the label of a time taken with Tab
    if (edTopic && ed) {
      if (ed.note) setNoteText(edTopic, ed.text);
      else edTopic.title = ed.text;
    }
    const outer = this.typing;
    if (edTopic) this.typing = { id: edTopic.id, saved: { title: oldTitle, notes: oldNotes, [NOTE_FLAG]: oldFlag, labels: oldLabels, [DATE_KEY]: oldDate } };
    try {
      return f(edTopic);
    } finally {
      this.typing = outer;
      if (edTopic) {
        if (oldLabels === undefined) delete edTopic['labels'];
        else edTopic['labels'] = oldLabels;
        if (oldDate === undefined) delete edTopic[DATE_KEY];
        else edTopic[DATE_KEY] = oldDate;
        if (oldTitle === undefined) delete edTopic.title;
        else edTopic.title = oldTitle;
        if (ed?.note) {
          if (oldNotes === undefined) delete edTopic.notes;
          else edTopic.notes = oldNotes;
          if (oldFlag === undefined) delete edTopic[NOTE_FLAG];
          else edTopic[NOTE_FLAG] = oldFlag;
        }
      }
    }
  }

  /** [measure], keeping what it measures for the note being typed in ([ed]) as typedNote. */
  private noting(measure: MeasureNote, ed: NonNullable<Editing['preview']>): MeasureNote {
    return (text, customWidth, id, doc) => {
      const m = measure(text, customWidth, id, doc);
      if (id === ed.id) this.typedNote = { id, customWidth, picks: picksOf(ed), w: m.w, h: m.h };
      return m;
    };
  }

  /**
   * The text of the note being typed in changed: true when the note measures the size the last layout gave it, with the
   * same width setting and the same tags and priority picked, so nothing on the map moves and draw() need not run (the
   * editor shows the new text; the drawn note under it shows none). Its box takes the new text and lines, as a layout
   * would give them (what reads a note's lines, a line link or a picture, reads the text as typed). False: lay out and
   * draw again; always for a note that something else on the map shows as it is typed: a card of an open Sprint box (its
   * title is the note's first line) or a note that was a board (the status marks beside its lines, Kanban 6c).
   */
  typedKeepsSize(): boolean {
    const s = this.s, ed = s.editing().preview, last = this.typedNote;
    if (!ed?.note || !last || last.id !== ed.id) return false;
    const root = s.host.doc?.sheets[0].rootTopic;
    const topic = root ? findTopic(root, ed.id) : null;
    const box = this.boxes.find((b) => b.id === ed.id);
    if (!root || !topic || !box || box.noteLines === undefined) return false;
    if (customWidthOf(topic) !== last.customWidth || picksOf(ed) !== last.picks) return false;
    if (sprintOf(topic) !== null || lineStatuses(topic) !== null) return false;
    // Measured as the layout measures the note being typed in (the text as typed, from the editor).
    const typed = this.withTyped(root, ed, (t) => {
      const text = noteText(t!);
      return { text, m: typedNoteMeasure(s.measuring.note, ed.id, ed.text, s.measuring.typed)(text, last.customWidth, ed.id, box.doc && { file: box.doc.file, open: true }) };
    });
    if (typed.m.w !== last.w || typed.m.h !== last.h) return false;
    box.noteText = typed.text;
    box.noteLines = typed.m.lines;
    return true;
  }

  /** Where the lines between things go now, with the boxes and boundaries where they are drawn. */
  layConnectors(root: RawTopic, boxes: ReadonlyMap<string, Box>, layer = this.connectors): void {
    const hid = this.hid;
    layer.lay(this.s.host.doc!.sheets[0], {
      root, shown: this.s.shown?.(root) ?? root, boxes, frames: this.frames.frames,
      hidden: (id) => !!hid && (hid.hidden.has(id) || hid.away.has(id) || hid.behindFolds().has(id)),
    });
  }

  /**
   * Tests only (I4): a draw that used the last layout again is checked against a layout made now, and each box that differs
   * is told. (After the draw: the layout tells the objects what it laid out, as every layout does.)
   */
  checkAgain(root: RawTopic): string[] {
    const was = this.boxes, layouts = this.layouts;
    this.layoutTyped(root, this.s.editing().preview);
    this.layouts = layouts;
    const now = new Map(this.boxes.map((b) => [b.id, JSON.stringify(b)]));
    const out: string[] = [];
    if (was.length !== this.boxes.length) out.push(`${was.length} boxes, a layout made now has ${this.boxes.length}`);
    for (const b of was) {
      const fresh = now.get(b.id);
      if (fresh !== JSON.stringify(b)) out.push(fresh === undefined ? `${b.id} is not in a layout made now` : `${b.id} is ${JSON.stringify(b)}, a layout made now gives ${fresh}`);
    }
    // The boxes drawn stay the ones used (the page was drawn from them); the layout kept is the one made now.
    this.boxes = was;
    return out.slice(0, 5).map((p) => `draw: the last layout was used again, but ${p}`);
  }
}

/** The boxes under box [id] in the layout (its branches, at any depth, with the summaries there). */
function descendantsOf(boxes: Box[], id: string): Box[] {
  const kids = new Map<string, Box[]>();
  for (const b of boxes) {
    const up = hangsFrom(b);
    if (up) kids.set(up, [...(kids.get(up) ?? []), b]);
  }
  const out: Box[] = [];
  const walk = (at: string): void => { for (const k of kids.get(at) ?? []) { out.push(k); walk(k.id); } };
  walk(id);
  return out;
}
