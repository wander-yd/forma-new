// Drawing the map (src/space/render.ts) and measuring what is drawn (src/space/measure.ts) with a stand-in page: the
// order things are drawn in, what each Node gets, the typed text that is laid out without touching the file, the first
// fit, and the rules of the module. The note itself (formatted text, the editor) needs a real page: smoke/map.mjs
// covers it. Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Box } from '../layout';
import { isNoteBox, noteText, setNoteText, textToNote } from '../note';
import { setTags } from '../tags';
import { canon } from './drawcheck';
import { attached, detachedOf, findTopic, type RawTopic, type XmindDoc } from '../xmind';
import { ViewHost } from '../viewhost';
import { CornerPins } from './pins';
import { Measuring, type MeasureSurface } from './measure';
import { MapRender } from './render';
import type { RenderSurface } from './rendersurface';
import { BRANCH_COLOURS, branchColour } from '../core/colours';
import { NoteBoxes, type NoteBoxSurface, type NoteLook } from './objects/notes';
import type { SpaceObject } from './objects/object';
import { SpaceObjects } from './objects/registry';
import { Viewport } from './viewport';
import { font } from './font';
import { drawRange, plan } from './cull';
import { FOLD_DISTANCE } from '../fold';
import { SpaceDisplay } from './display';
import { setManual, setStatus } from '../board/model';
import type { Pictures } from '../attach/shown';

// ---------------------------------------------------------------- a stand-in page: SVG elements that keep what was set
class Node {
  readonly attrs: Record<string, string> = {};
  readonly children: Node[] = [];
  readonly dataset: Record<string, string> = {};
  readonly classes = new Set<string>();
  readonly style: Record<string, string> = {};
  parent: Node | null = null;
  textContent = '';
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  getAttribute(k: string): string | null { return this.attrs[k] ?? null; }
  appendChild(c: Node): Node { return this.insertBefore(c, null); }
  insertBefore(c: Node, before: Node | null): Node {
    c.parent?.children.splice(c.parent.children.indexOf(c), 1);
    const at = before ? this.children.indexOf(before) : -1;
    if (before && at < 0) throw new Error('insertBefore: not a child');
    this.children.splice(at < 0 ? this.children.length : at, 0, c);
    c.parent = this;
    return c;
  }
  remove(): void { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } }
  replaceChildren(): void { for (const c of this.children) c.parent = null; this.children.length = 0; }
  /** Only `[data-id="x"]`, what the drawing asks. */
  querySelectorAll(sel: string): Node[] {
    const id = /^\[data-id="(.*)"\]$/.exec(sel)?.[1];
    const out: Node[] = [];
    const walk = (n: Node): void => { for (const c of n.children) { if (c.dataset.id === id) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  get classList() { return { toggle: (c: string, on: boolean) => { if (on) this.classes.add(c); else this.classes.delete(c); } }; }
  /** As the page reports them (space/drawcheck.ts reads them): the data and style attributes are attributes too. */
  get attributes(): { name: string; value: string }[] {
    const style = Object.entries(this.style).map(([k, v]) => `${k}:${v}`).join(';');
    return [...Object.entries(this.attrs), ...Object.entries(this.dataset).map(([k, v]) => [`data-${k}`, v]), ...(style ? [['style', style]] : [])].map(([name, value]) => ({ name, value }));
  }
  get tagName(): string { return this.tag; }
  get parentNode(): Node | null { return this.parent; }
  get firstChild(): Node | null { return this.children[0] ?? null; }
}
const page = { createElementNS: (_ns: string, tag: string) => new Node(tag) };

// ---------------------------------------------------------------- measuring

/** Every character 10 px wide. */
const ctx = { font: '', measureText: (s: string) => ({ width: s.length * 10 }) } as unknown as CanvasRenderingContext2D;

function measuring(over: Partial<MeasureSurface> = {}, preview: { id: string; text: string; table?: boolean } | null = null) {
  const sized: string[] = [];
  const recorded: string[] = [];
  /** The titles handed to the notes to measure, one list for each time (one layout of the page). */
  const titled: string[][] = [];
  const drawn = () => ({ w: 150, h: 40, lines: [] as string[] });
  const surface: MeasureSurface = {
    ctx,
    notes: {
      measure: drawn,
      size: (text) => { sized.push(text); return { w: 200, h: 80 }; },
      record: (reason) => { recorded.push(reason); },
      // (As if every title were 100 x 20, and each picture 50 x 20 under the words.)
      titles: (asks) => {
        titled.push(asks.map((a) => a.text));
        return asks.map((a) => ({ w: a.customWidth !== undefined ? a.customWidth - 2 * font(a.depth).padX : 100, h: 20,
          pictures: [...a.text.matchAll(/!\[\[([^\]|]+\.png)/g)].map((x, i) => ({ target: x[1], x: 0, y: 24 * (i + 1), w: 50, h: 20 })) }));
      },
    },
    preview: () => preview,
    editor: () => null,
    scale: () => 1,
    ...over,
  };
  return { m: new Measuring(surface), sized, recorded, titled };
}

{
  const { m } = measuring();
  const f = font(2);
  assert.deepEqual(m.title('Hello', 2, undefined, 'x'), { w: 50 + 2 * f.padX, h: 1 * f.size * 1.3 + 2 * f.padY, lines: ['Hello'] }, 'a title is as wide as its text, plus its padding');
  assert.equal(m.title('Hello', 2, 300, 'x').w, 300, 'a custom width is the width');
  const long = m.title('word '.repeat(80), 2, 200, 'x');
  assert.ok(long.lines!.length > 1 && long.h > 2 * font(2).size, 'a custom width wraps the title');
  assert.ok(m.title('A', 0, undefined, 'x').w >= 2 * font(0).padX, 'the central Node has its own padding');
}

// A title unfolded from an .md looks for its pictures from that file, not from the map's folder (EM5: a note added from
// another folder, with a relative path in a line).
{
  let home: string | null = 'Notes/Plan.md';
  const asked: (string | undefined)[] = [];
  let walks = 0;
  const pics = (from: string | null): Pictures => ({ of: pics, path: () => (from === null ? 'near-the-map.png' : 'near-the-file.png'), url: () => null, natural: () => null }) as unknown as Pictures;
  const { m } = measuring({
    pictures: pics(null),
    titleFiles: () => { walks++; return new Map(home ? [['x', home], ['z', home]] : []); },
    notes: {
      measure: () => ({ w: 1, h: 1, lines: [] }), size: () => ({ w: 1, h: 1 }), record: () => {},
      titles: (asks) => { asked.push(...asks.map((a) => a.from)); return asks.map(() => ({ w: 100, h: 20, pictures: [] })); },
    },
  });
  assert.equal(m.title('![[../pic.png]]', 2, undefined, 'x').rich!.from, 'Notes/Plan.md');
  home = null; // (the same words in the map itself are another title)
  assert.equal(m.title('![[../pic.png]]', 2, undefined, 'y').rich!.from, undefined);
  assert.deepEqual(asked, ['Notes/Plan.md', undefined]);
  home = 'Notes/Plan.md';
  walks = 0;
  m.together(() => [m.title('![[a.png]]', 2, undefined, 'x'), m.title('![[b.png]]', 2, undefined, 'z')]);
  assert.equal(walks, 1, 'one layout walks the map once for this, not once a title');
}

// The title being typed counts a space just typed, a saved title does not.
{
  const typing = measuring({}, { id: 'a', text: 'Hi ' });
  const typed = typing.m.title('Hi ', 2, undefined, 'a').w;
  const saved = measuring().m.title('Hi ', 2, undefined, 'a').w;
  assert.ok(typed > saved, `a typed space shows at once (${typed} > ${saved})`);
}

// Spaces typed at the end of the FIRST line of a two-line title widen the Node too, not only those at the very end.
{
  const text = 'Hi there \nsecond';
  const typed = measuring({}, { id: 'a', text }).m.title(text, 2, undefined, 'a').w;
  const saved = measuring().m.title(text, 2, undefined, 'a').w;
  assert.ok(typed > saved, `a space typed in the first of two lines shows at once (${typed} > ${saved})`);
  const none = measuring({}, { id: 'a', text: 'Hi there\nsecond' }).m.title('Hi there\nsecond', 2, undefined, 'a').w;
  assert.equal(saved, none, 'a saved title ignores its trailing spaces');
}

// A table written in a title is measured like a note; the title being edited is a plain text box.
{
  const table = 'a | b\n- | -\n1 | 2';
  const { m, sized } = measuring();
  const r = m.title(table, 2, undefined, 'x');
  assert.deepEqual([r.w, r.h, r.lines, r.tableTitle], [200, 80, [], true]);
  assert.deepEqual(sized, [table]);
  const editing = measuring({}, { id: 'x', text: table });
  assert.equal(editing.m.title(table, 2, undefined, 'x').tableTitle, undefined, 'while it is typed in, it is plain text');
  assert.equal(editing.sized.length, 0);
  // Typed in the note editor (desktop), it stays a table Node and is measured as the editor shows it.
  const rich = measuring({}, { id: 'x', text: table, table: true });
  const t = rich.m.title(table, 2, undefined, 'x');
  assert.deepEqual([t.w, t.h, t.lines, t.tableTitle], [150, 40, [], true], 'a table typed in the note editor is still a table Node');
  assert.equal(rich.m.title(table, 2, undefined, 'other').tableTitle, true, 'another Node with a table is unchanged');
  const away = measuring({}, { id: 'x', text: 'plain', table: true });
  assert.equal(away.m.title('plain', 2, undefined, 'y').tableTitle, undefined, 'a plain Node is unchanged');
  assert.equal(away.m.title('plain', 2, undefined, 'x').tableTitle, true, 'the table editor stays the Node\'s size until it closes, even if the table is deleted');
}

// A title with bold, italic, a link, a check box or an attachment is measured by the notes, as it is drawn (refactor step
// 4); its lines are the words it shows. The title being typed in is plain text, and so is a page's title.
{
  const pics = { url: (t: string) => `vault://${t}`, natural: () => null };
  const { m, titled } = measuring({ pictures: pics });
  const f = font(2);
  const r = m.title('**Buy** milk', 2, undefined, 'x');
  assert.deepEqual([r.w, r.h], [100 + 2 * f.padX, 20 + 2 * f.padY], 'what is drawn, and the Node\'s padding');
  assert.deepEqual([r.lines, r.rich], [['Buy milk'], { w: 100, h: 20 }], 'the lines are the words, without the symbols');
  assert.equal(m.title('Hello', 2, undefined, 'x').rich, undefined, 'a title with nothing to draw is as before');
  assert.deepEqual(titled, [['**Buy** milk']], '…and the notes are not asked');
  const wide = m.title('**Buy** milk', 1, 120, 'x');
  assert.deepEqual([wide.w, wide.rich], [120, { w: 120 - 2 * font(1).padX, h: 20, width: 120 }], 'a set width holds, and is what it is drawn at');
  assert.deepEqual([m.title('milk', 2, undefined, 'x', 'done').lines, m.title('milk', 2, undefined, 'x', 'done').rich], [['☑ milk'], { w: 100, h: 20, check: 'done' }], 'a done item shows a ticked box');
  const file = m.title('see ![[clip.mp4]]', 2, undefined, 'x');
  assert.deepEqual([file.lines, file.rich, file.pictures], [['see'], { w: 100, h: 20, files: true }, undefined], 'a video is a card, not words');
  assert.deepEqual(m.title('![[a.png|50x20]] after', 2, undefined, 'x').pictures, [{ target: 'a.png', x: 0, y: 24, w: 50, h: 20 }], 'a picture says where it is');
  assert.equal(measuring().m.title('![[clip.mp4]]', 2, undefined, 'x').rich, undefined, 'a surface with no files draws the words');
  const editing = measuring({ pictures: pics }, { id: 'x', text: '**Buy** milk ![[a.png]]' });
  const typed = editing.m.title('**Buy** milk ![[a.png]]', 2, undefined, 'x');
  assert.deepEqual([typed.lines, typed.rich, typed.pictures], [['**Buy** milk ![[a.png]]'], undefined, undefined], 'the title being typed in is the text as typed');
  assert.equal(editing.m.title('milk', 2, undefined, 'x', 'done').lines![0], 'milk', 'no check box while it is typed in');
  const page = m.title('**Trip** [a](https://x.y)', -1, undefined, 'page');
  assert.deepEqual([page.lines, page.rich], [['Trip a'], undefined], 'a page\'s title is plain words');
  assert.deepEqual(m.title('report ![[x.pdf]]', -1, undefined, 'page').lines, ['report ![[x.pdf]]'], 'a file named in a page\'s title is not lost: nothing else would show it');
}

// The formatted titles a layout meets for the first time are measured together, in one layout of the page (a map just
// opened may have thousands); one new title (an edit) needs no second layout of the map.
{
  const { m, titled } = measuring();
  let runs = 0;
  const lay = (texts: string[]) => m.together(() => { runs++; return texts.map((t) => m.title(t, 2, undefined, t).w); });
  assert.deepEqual(lay(['*a*', 'plain', '*b*', '*c*', '*b*']), [112, 62, 112, 112, 112]);
  assert.deepEqual([runs, titled], [2, [['*a*'], ['*b*', '*c*']]], 'the first at once, the rest together, then laid out again');
  lay(['*a*', '*b*', '*c*', '*d*']);
  assert.deepEqual([runs, titled.length], [3, 3], 'one new title: one layout');
  lay(['*a*', '*b*', '*c*', '*d*']);
  assert.deepEqual([runs, titled.length], [4, 3], 'nothing new: nothing measured');
}

// A title measured once keeps its size (V4a): a redraw after one edit measures only the Node that changed. The key is
// everything the size depends on; a title being typed in and a table are never kept; the page's font changing (reset) drops everything; the memory has a limit.
{
  let calls = 0;
  const counting = { font: '', measureText: (s: string) => { calls++; return { width: s.length * 10 }; } } as unknown as CanvasRenderingContext2D;
  const { m } = measuring({ ctx: counting });
  const ask = (text: string, depth = 2, width?: number, check?: 'open' | 'done') => m.title(text, depth, width, 'x', check);
  const text = 'word '.repeat(20).trim();
  const first = ask(text, 2, 200);
  const spent = calls;
  assert.ok(spent > 0);
  assert.deepEqual(ask(text, 2, 200), first, 'the same title and width give the same size');
  assert.equal(calls, spent, 'the second time nothing is measured');
  const spentBefore = calls;
  ask(text, 2, 200, undefined);
  assert.equal(calls, spentBefore, 'no check box and an omitted one are the same key');
  // Everything the size depends on is part of the key.
  assert.ok(ask(text, 2, 300).lines!.length < first.lines!.length, 'another width wraps again');
  assert.ok(ask(text, 0, 200).h !== first.h, 'another depth measures again');
  assert.equal(ask('milk', 2, undefined, 'done').lines![0], '☑ milk', 'a check box measures again');
  assert.equal(ask('milk', 2, undefined, 'open').lines![0], '☐ milk');
  assert.equal(ask('milk', 2, undefined, undefined).lines![0], 'milk');
  assert.notEqual(ask(text + ' more', 2, 200).lines!.length, 0);
  assert.ok(ask('**Buy** milk').rich && !ask('Buy milk').rich, 'formatting is in the text, so in the key');
  // The same title in another Node is the same size.
  const other = m.title(text, 2, 200, 'another');
  assert.deepEqual(other, first);
  // What was returned can be changed without changing what is kept.
  other.lines!.push('junk'); other.w = 1;
  assert.deepEqual(m.title(text, 2, 200, 'x'), first, 'a caller changing a result does not change the next one');
  // A font change drops the memory.
  m.reset();
  const before = calls;
  assert.deepEqual(m.title(text, 2, 200, 'x'), first);
  assert.ok(calls > before, 'after reset the title is measured again');
}

// The title being typed in is measured as typed every time, and is not kept for the Node that comes after.
{
  let preview: { id: string; text: string } | null = { id: 'a', text: 'Hi ' };
  const typing = measuring({ preview: () => preview }).m;
  const typed = typing.title('Hi ', 2, undefined, 'a').w;
  preview = { id: 'a', text: 'Hi' };
  assert.ok(typing.title('Hi ', 2, undefined, 'b').w < typed, 'a saved title does not get the width of the same text typed in');
  preview = { id: 'a', text: 'Hi ' };
  assert.equal(typing.title('Hi ', 2, undefined, 'a').w, typed, 'the title typed in still shows its space');
  preview = null;
  assert.ok(typing.title('Hi ', 2, undefined, 'a').w < typed, 'once typing ends the saved size is read again');
}

// A title with a file is measured again when the vault has something else to say of it: the picture has loaded (its shape
// is known), or a file came or went.
{
  let natural: { w: number; h: number } | null = null, there = true;
  const pics = { url: (t: string) => (there ? `vault://${t}` : null), natural: () => natural };
  const { m, titled } = measuring({ pictures: pics });
  const ask = (): number => { m.title('x ![[wide.png]] y', 2, undefined, 'x'); return titled.length; };
  assert.deepEqual([ask(), ask()], [1, 1], 'kept while nothing changed');
  natural = { w: 100, h: 50 };
  assert.deepEqual([ask(), ask()], [2, 2], 'its shape is known now');
  there = false;
  assert.equal(ask(), 3, 'the file is gone');
}

// The memory has a limit: a long session or many files cannot grow it without end.
{
  const { m } = measuring();
  for (let i = 0; i < 50_000; i++) m.title(`title ${i}`, 2, undefined, 'x');
  assert.ok(m.cached <= 20_000, `kept titles stay within the limit (${m.cached})`);
  assert.ok(m.cached > 0);
}

// A Node or note box with no tags has no tag row, and asking for it touches nothing on the canvas (Q8): the layout asks for
// every box on every redraw, and setting the canvas font alone cost about 8 ms per redraw for 2,000 Nodes on a phone.
{
  let fonts = 0, widths = 0;
  const counting = { measureText: (s: string) => { widths++; return { width: s.length * 10 }; } } as unknown as CanvasRenderingContext2D;
  Object.defineProperty(counting, 'font', { get: () => '', set: () => { fonts++; } });
  const { m } = measuring({ ctx: counting });
  for (const kind of [0, 1, 2, 'note'] as const) assert.equal(m.tags([], kind, { w: 120, h: 30 }), null, `no tags, no row (${kind})`);
  assert.equal(m.tags([], 2, { w: 120, h: 30 }, 200), null, 'no tags, no row (a set width)');
  assert.deepEqual([fonts, widths], [0, 0], 'no tags: the canvas font is not set and nothing is measured');
  const row = m.tags(['home'], 2, { w: 120, h: 30 });
  assert.ok(row && row.row.chips.length === 1 && fonts === 1 && widths > 0, 'a tag is still measured');
}

// A note that is not the one typed in is measured as drawn; without an open editor the drawn size is all there is.
{
  const { m, recorded } = measuring({}, { id: 'n', text: 'typed' });
  assert.deepEqual(m.typed('x', undefined, 'other'), { w: 150, h: 40, lines: [] });
  assert.deepEqual(m.typed('x', undefined, 'n'), { w: 150, h: 40, lines: [] }, 'no editor open: the drawn size');
  assert.equal(recorded.length, 0);
}

// An empty page title is measured as the file name shown in grey in its place (docs/design/page-space.md), so the line
// under it and the place to click reach the end of the name.
{
  const { m } = measuring({ hint: () => 'Quarterly plans' });
  const empty = m.title('', -1, undefined, 'page');
  assert.equal(empty.w, 'Quarterly plans'.length * 10, 'as wide as the grey name');
  assert.deepEqual(empty.lines, ['Quarterly plans'], 'with its lines');
  assert.equal(m.title('Q', -1, undefined, 'page').w, 10, 'a title with words is measured as itself');
  assert.equal(m.title('', 1, undefined, 'n').w, measuring().m.title('', 1, undefined, 'n').w, 'a Node is not measured as the page name');
}

// ---------------------------------------------------------------- drawing

/** How many places link to each box (what the view's backlinks say). */
const linked = new Map<string, number>();

interface Stand { render: MapRender; host: ViewHost; world: Node; viewport: Viewport; log: string[]; looks: Map<string, NoteLook>; doc: XmindDoc; surface: RenderSurface; set(over: Partial<RenderSurface>): void }

/** [note]: what the note box is told of its surroundings; [panel]: one more kind of space object, asked first. */
interface Extra { note?: Partial<NoteBoxSurface>; panel?: SpaceObject }

/** What the stand-in notes draw for a formatted title. */
const titleNode = (b: Box): Node => { const el = new Node('foreignObject'); el.dataset.words = b.title; return el; };

function stand(over: Partial<RenderSurface> = {}, preview: { id: string; text: string; note?: boolean; anchor?: { x: number; y: number } } | null = null, extra: Extra = {}): Stand {
  const log: string[] = [];
  const looks = new Map<string, NoteLook>();
  const note = textToNote('Note line\nsecond');
  note.id = 'n';
  note.position = { x: 100, y: 300 };
  const doc: XmindDoc = {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [
      { id: 'a', title: 'A', children: { attached: [{ id: 'a1', title: 'A1' }] } },
      { id: 'b', title: 'B' },
    ], detached: [note] } } }],
  };
  const host = new ViewHost({ cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: () => ({ w: 120, h: 40, lines: [] }), notice: () => {} });
  host.open(doc);
  const world = new Node('g');
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => { log.push('apply'); } });
  const m = measuring({}, preview);
  // As the note renderer does: a title's element is kept while its text stays the same, and only moved.
  const titles = new Map<string, { text: string; el: Node }>();
  const notes: RenderSurface['notes'] = {
    prewarm: () => { log.push('prewarm'); },
    draw: (b) => {
      log.push(`note ${b.id}`);
      if (!b.rich) return new Node('foreignObject') as unknown as SVGElement;
      const had = titles.get(b.id), el = had?.text === b.title ? had.el : titleNode(b);
      titles.set(b.id, { text: b.title, el });
      return el as unknown as SVGElement;
    },
    drawKey: (b) => (b.rich && titles.get(b.id)?.text === b.title ? b.title : null),
    sweep: (kept) => { log.push(`sweep ${[...kept].sort().join(',')}`); },
  };
  const surface: RenderSurface = {
    host,
    viewport,
    measuring: m.m,
    notes,
    parts: {
      statusBadge: (status) => new Node(`status-${status}`) as unknown as SVGGElement,
      refBadge: () => new Node('ref') as unknown as SVGGElement,
      priorityBadge: () => new Node('priority') as unknown as SVGGElement,
      pinBadge: () => new Node('pin') as unknown as SVGGElement,
      linkBadge: (count, id) => new Node(`link-${id}-${count}`) as unknown as SVGGElement,
    },
    linkCounts: () => linked,
    pins: new CornerPins(),
    editing: () => ({ preview } as never),
    page: page as unknown as Pick<Document, 'createElementNS'>,
    world: () => world as unknown as SVGGElement,
    viewRect: () => ({ width: 800, height: 600 }),
    remembered: () => null,
    mobile: () => false,
    pinned: () => null,
    lookAgain: () => { log.push('lookAgain'); return false; },
    showView: () => { log.push('showView'); },
    drawn: () => { log.push('drawn'); },
    viewSize: () => null,
    dragged: () => [],
    held: () => false,
    focused: () => null,
    added: (g) => { log.push(`added ${g.dataset.id}`); },
    objects: new SpaceObjects([...(extra.panel ? [extra.panel] : []), new NoteBoxes({
      drawNote: (_g, _r, b, look) => { looks.set(b.id, look); },
      content: (b) => notes.draw(b),
      editing: () => preview?.id,
      selectedIds: () => host.selectedIds,
      hovered: () => null,
      gripShown: () => false,
      mobile: () => surface.mobile(),
      scale: () => viewport.scale,
      pageTyping: () => false,
      progress: () => null,
      ...extra.note,
    })]),
    ...over,
  };
  return { render: new MapRender(surface), host, world, viewport, log, looks, doc, surface, set: (o) => Object.assign(surface, o) };
}

// Branches of a floating Node take their own colours, like the lanes of a board made from it (core/colours.ts).
{
  const s = stand();
  (s.doc.sheets[0].rootTopic.children!.detached as unknown[]).push({ id: 'f', title: 'Float', position: { x: 600, y: 0 }, children: { attached: [
    { id: 'f1', title: 'One', children: { attached: [{ id: 'f11', title: 'Deep' }] } },
    { id: 'f2', title: 'Two' },
  ] } } as never);
  s.host.open(s.doc);
  s.render.draw();
  const lineTo = (id: string) => s.world.children.find((c) => c.tag === 'path' && c.dataset.id === id)!;
  assert.equal(lineTo('f1').attrs.stroke, BRANCH_COLOURS[0], 'the first branch of a floating Node has the first colour');
  assert.equal(lineTo('f2').attrs.stroke, BRANCH_COLOURS[1], 'the second branch has the second');
  assert.equal(lineTo('f11').attrs.stroke, BRANCH_COLOURS[0], 'a sub-Node keeps its branch colour');
  assert.equal(lineTo('a').attrs.stroke, BRANCH_COLOURS[0], 'main branches are not shifted by a floating Node');
  assert.equal(lineTo('b').attrs.stroke, BRANCH_COLOURS[1]);
  assert.equal(s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'f')!.children[0].attrs.stroke, BRANCH_COLOURS[1], 'a floating Node counts among the floating ones (the note box is the first)');
  assert.equal(branchColour(BRANCH_COLOURS.length), BRANCH_COLOURS[0], 'the palette wraps');
}

// A Node whose title has something to draw takes it from the notes; while it only moves, or is selected, the drawing stays.
{
  const s = stand();
  s.doc.sheets[0].rootTopic.children!.attached![1].title = '**Buy** milk';
  s.host.open(s.doc);
  s.render.draw();
  const g = () => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'b')!;
  assert.deepEqual(g().children.filter((c) => c.tag === 'foreignObject').length, 1, 'drawn by the notes');
  assert.ok(!g().children.some((c) => c.tag === 'text'), 'and no SVG words');
  assert.ok(s.log.filter((l) => l.startsWith('sweep ')).pop()!.split(' ')[1].split(',').includes('b'), 'the notes keep what is drawn');
  const plain = s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  assert.ok(plain.children.some((c) => c.tag === 'text' && c.textContent === 'A'), 'plain words are SVG text, as before');
}

// A first draw: lines first, then one group per box; the file is fitted; what follows a redraw is told once, last.
{
  const s = stand();
  s.host.selectedIds = ['b'];
  s.render.draw();
  const kids = s.world.children.map((c) => c.tag);
  const lines = kids.filter((t) => t === 'path').length;
  assert.equal(lines, 3, 'a line to each of A, B and A1');
  assert.deepEqual(kids.slice(0, lines), ['path', 'path', 'path'], 'the lines are drawn first, so boxes sit on top');
  assert.deepEqual(kids.slice(lines), ['g', 'g', 'g', 'g', 'g'], 'a group for Root, A, B, A1 and the note');
  assert.deepEqual(s.render.boxes.map((b) => b.id).sort(), ['a', 'a1', 'b', 'n', 'root']);
  assert.equal(s.log[0], 'lookAgain');
  assert.equal(s.log.filter((l) => l === 'drawn').length, 1);
  assert.equal(s.log[s.log.length - 1], 'drawn', 'the redraw is reported last');
  assert.ok(s.log.indexOf('showView') < s.log.indexOf('note n'), 'the notes are told what is on screen before they are drawn');
  assert.ok(s.log.some((l) => l.startsWith('sweep ') && l.includes('n')), 'notes gone from the map are swept');
  assert.ok(s.viewport.fitted, 'the first draw fits the map');

  const group = (id: string) => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === id)!;
  const rect = (id: string) => group(id).children[0];
  assert.equal(rect('b').attrs.stroke, '#2f80ed', 'the selected Node has the selection outline');
  assert.equal(rect('b').attrs['stroke-width'], '3');
  assert.equal(rect('a').attrs.stroke, '#e05a47', 'the first main branch has the first colour');
  assert.equal(rect('a').attrs.fill, '#e05a4722');
  assert.equal(rect('b').attrs.rx, '6');
  assert.equal(rect('root').attrs.rx, '10');
  assert.equal(rect('root').attrs.fill, '#2b3a4e');
  assert.equal(group('a').children.find((c) => c.tag === 'text')!.textContent, 'A');
  assert.equal(group('a1').children.filter((c) => c.tag === 'path').length, 1, 'a sub-Node has its underline');
  // The line from A to A1 takes A1's branch colour (A's).
  const lineTo = (id: string) => s.world.children.find((c) => c.tag === 'path' && c.dataset.id === id)!;
  assert.equal(lineTo('a1').attrs.stroke, '#e05a47');
  assert.equal(lineTo('a').attrs['stroke-width'], '2.5');
  assert.equal(lineTo('a1').attrs['stroke-width'], '1.5');
  // The note went to the note box drawing, with its look.
  const look = s.looks.get('n')!;
  assert.deepEqual([look.selected, look.hovered, look.editing, look.mobile, look.handle], [false, false, false, false, false]);

  // A second draw does not fit again, and replaces what was drawn.
  const before = s.viewport.pan;
  s.render.draw();
  assert.deepEqual(s.viewport.pan, before);
  assert.equal(s.world.children.length, kids.length);
}

// Who links to a box: a count on it, on a note at its top right, on an attached Node at its bottom; none zoomed far out.
{
  linked.clear();
  linked.set('a1', 2);
  linked.set('n', 1);
  const s = stand();
  s.render.draw();
  const tags = (id: string) => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === id)!.children.map((c) => c.tag);
  assert.ok(tags('a1').includes('link-a1-2') && tags('n').includes('link-n-1'), 'a count on what is linked');
  assert.ok(!tags('a').some((t) => t.startsWith('link-')), 'nothing on what is not');
  s.viewport.jumpTo({ tx: 0, ty: 0, scale: 0.2 });
  s.render.draw();
  assert.ok(!tags('a1').some((t) => t.startsWith('link-')), 'zoomed far out: no counts');
  linked.clear();
}

// What the note box is told about its surroundings.
{
  const s = stand({ mobile: () => true }, null, { note: { hovered: () => 'n', gripShown: () => true, progress: () => ({ done: 1, total: 3 }) } });
  s.host.selectedIds = ['n'];
  s.render.draw();
  const look = s.looks.get('n')!;
  assert.deepEqual([look.selected, look.hovered, look.grip, look.handle, look.mobile, look.progress], [true, true, true, true, true, { done: 1, total: 3 }]);
  assert.equal(look.scale, s.viewport.scale);
  // A phone typing in the page has no width handle.
  const typing = stand({ mobile: () => true }, null, { note: { pageTyping: () => true } });
  typing.host.selectedIds = ['n'];
  typing.render.draw();
  assert.equal(typing.looks.get('n')!.handle, false);
}

// The text being typed is laid out in place of the title, and the file keeps the old one.
{
  const plain = stand();
  plain.render.draw();
  const narrow = plain.render.boxes.find((b) => b.id === 'a')!.w;
  const s = stand({}, { id: 'a', text: 'A much longer title typed' });
  s.render.draw();
  const typed = s.render.boxes.find((b) => b.id === 'a')!;
  assert.ok(typed.w > narrow, 'the box grows with the typed text');
  assert.equal(findTopic(s.doc.sheets[0].rootTopic, 'a')!.title, 'A', 'the file keeps the old title');
  const group = s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  assert.ok(!group.children.some((c) => c.tag === 'text'), 'the edited Node shows the editor\'s text, none of its own');
}

// A note being typed in keeps its top-left corner while it grows.
{
  const s = stand({}, { id: 'n', text: 'a note that grows\nand grows', note: true, anchor: { x: 11, y: 22 } });
  s.render.draw();
  const note = s.render.boxes.find((b) => b.id === 'n')!;
  assert.deepEqual([note.x, note.y], [11, 22]);
  assert.equal(s.looks.get('n')!.editing, true);
  assert.equal(findTopic(s.doc.sheets[0].rootTopic, 'n')!.notes !== undefined, true, 'its text is put back as it was');
  // A width drag pins its Node the same way.
  const drag = stand({ pinned: () => ({ id: 'b', x: 5, y: 6 }) });
  drag.render.draw();
  const b = drag.render.boxes.find((x) => x.id === 'b')!;
  assert.deepEqual([b.x, b.y], [5, 6]);
}

// A panel (an in-place board or a Sprint box) is drawn by the space object that measured it, inside the panel outline;
// it gets no text, no underline and no fold button of its own.
{
  const drawn: string[] = [];
  const panel = (draw: SpaceObject['draw']): SpaceObject => ({
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => ({ right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }),
    draws: (b) => !!b.panel && b.id === 'a',
    draw,
  });
  const s = stand({}, null, { panel: panel((g, _rect, b) => { drawn.push(b.id); g.appendChild(new Node('panel-content') as unknown as SVGElement); }) });
  s.host.selectedIds = ['a'];
  s.render.draw();
  assert.deepEqual(drawn, ['a']);
  const group = s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  assert.deepEqual(group.children.map((c) => c.tag), ['rect', 'panel-content'], 'the outline, then what the panel draws');
  assert.deepEqual([group.children[0].attrs.rx, group.children[0].attrs.stroke, group.children[0].attrs['stroke-width']], ['10', '#568bde', '4'], 'selected panel outline');
  assert.ok(!s.render.boxes.some((b) => b.id === 'a1'), 'what is inside a panel is not laid out as Nodes');
  const other = stand({}, null, { panel: panel(() => {}) });
  other.render.draw();
  const outline = other.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!.children[0];
  assert.deepEqual([outline.attrs.stroke, outline.attrs['stroke-width']], ['#e05a47', '2'], 'an unselected panel has its branch colour');
  // A panel no kind draws stays an empty outline: never a Node's title or badges.
  const lost = stand({}, null, { panel: { ...panel(() => {}), draws: () => false } });
  lost.render.draw();
  assert.deepEqual(lost.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!.children.map((c) => c.tag), ['rect']);
}

// A box whose parent is not in the layout (a file that is not as expected) is drawn without its line; the map is not blank.
{
  const s = stand();
  // The parent A is missing from the boxes after the layout, as a damaged file or a hidden branch would leave it.
  s.set({ pins: { apply: (boxes: Box[]) => { const i = boxes.findIndex((b) => b.id === 'a'); if (i >= 0) boxes.splice(i, 1); } } as unknown as CornerPins });
  assert.doesNotThrow(() => s.render.draw(), 'drawing with a missing parent');
  const ids = s.world.children.filter((c) => c.tag === 'g').map((c) => c.dataset.id).sort();
  assert.deepEqual(ids, ['a1', 'b', 'n', 'root'], 'the other Nodes are still drawn');
  assert.equal(s.world.children.filter((c) => c.tag === 'path' && c.dataset.id === 'a1').length, 0, 'no line to a parent that is not there');
  assert.equal(s.log[s.log.length - 1], 'drawn', 'and the redraw finishes');
}

// ---------------------------------------------------------------- only what is near the screen (V3b, docs/design/draw-visible.md)

/** Every element of [n] as text: tag, attributes, data, style and children (what a person would see, and what code finds). */
const shape = (n: Node): string => `<${n.tag} ${JSON.stringify(n.attrs)} ${JSON.stringify(n.dataset)} ${JSON.stringify(n.style)}>${n.textContent}${n.children.map(shape).join('')}</${n.tag}>`;
/** What the page holds, in order: "path a", "g root"... */
const order = (w: Node): string[] => w.children.map((c) => `${c.tag} ${c.dataset.id ?? '-'}`);

/**
 * A map with a column of 120 Nodes under the central one (tall: a screen is 600 px, a row about 30), a floating Node far
 * to the right with a child, and a note box far below. The view is 800 x 600 px at 100 %, its top-left corner at
 * [at] (map units).
 */
function big(at = { x: -400, y: -300 }, over: Partial<RenderSurface> = {}): Stand {
  const s = stand({ viewSize: () => ({ w: 800, h: 600 }), remembered: () => ({ tx: -at.x, ty: -at.y, scale: 1 }), ...over });
  const root = s.doc.sheets[0].rootTopic;
  root.children!.attached = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, title: `Row ${i}` }));
  const far = textToNote('Far note');
  far.id = 'farnote';
  far.position = { x: 0, y: 9000 };
  root.children!.detached = [
    { id: 'far', title: 'Far', position: { x: 5000, y: 0 }, children: { attached: [{ id: 'far1', title: 'Far child' }] } } as never,
    far,
  ];
  s.host.open(s.doc);
  return s;
}

/** The ids drawn as groups, and as lines (by their child's id). */
const drawn = (s: Stand): { boxes: string[]; lines: string[] } => ({
  boxes: s.world.children.filter((c) => c.tag === 'g').map((c) => c.dataset.id),
  lines: s.world.children.filter((c) => c.tag === 'path').map((c) => c.dataset.id),
});

// A draw makes elements only for what space/cull.ts says meets the screen and half a screen around it; the layout keeps
// the whole map, and every note is still kept for later.
{
  const s = big();
  s.render.draw();
  const all = s.render.boxes.map((b) => b.id);
  assert.ok(['far', 'far1', 'farnote', 'r0', 'r39'].every((id) => all.includes(id)), 'the layout has the whole map');
  const want = plan(s.render.boxes, drawRange({ x: -400, y: -300, w: 800, h: 600 }), new Set(), FOLD_DISTANCE);
  assert.deepEqual(drawn(s), want, 'the elements are the plan, in the order of the boxes');
  assert.ok(!drawn(s).boxes.includes('far') && !drawn(s).boxes.includes('farnote') && !drawn(s).lines.includes('far1'), 'what is far away has no element');
  assert.ok(drawn(s).boxes.length < all.length, `fewer groups than boxes (${drawn(s).boxes.length} of ${all.length})`);
  assert.ok(s.log.some((l) => l.startsWith('sweep ') && l.includes('farnote')), 'a note off screen is kept (its size and text stay for when it comes back)');
  assert.ok(!s.log.some((l) => l.startsWith('added ')), 'a draw is not reported group by group (the redraw reports it all)');
}

// With no size yet (a tab in the background) everything is drawn.
{
  const s = big(undefined, { viewSize: () => null });
  s.render.draw();
  assert.equal(drawn(s).boxes.length, s.render.boxes.length, 'every box');
  assert.ok(drawn(s).lines.includes('far1'));
}

// What is in use is drawn wherever it is: the selection (and the board that shows a selected card), the Node typed in,
// the one holding the focus, and the Nodes being dragged with their branches, which are faded (line, group and the link
// count in it).
{
  const s = big();
  s.host.selectedIds = ['far'];
  s.render.draw();
  assert.ok(drawn(s).boxes.includes('far') && !drawn(s).boxes.includes('far1'), 'a selected Node is drawn far away; its child is not');

  const f = big(undefined, { focused: () => 'farnote' });
  f.render.draw();
  assert.ok(drawn(f).boxes.includes('farnote'), 'the Node holding the keyboard focus is drawn');

  linked.set('far1', 2);
  const d = big(undefined, { dragged: () => ['far'] });
  d.render.draw();
  linked.delete('far1');
  assert.ok(drawn(d).boxes.includes('far') && drawn(d).boxes.includes('far1'), 'a dragged Node and its branch are drawn');
  const g = d.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'far1')!;
  assert.equal(g.style.opacity, '0.3', 'faded');
  assert.equal(g.children.find((c) => c.tag === 'link-far1-2')?.style.opacity, undefined, 'a part not marked with the id keeps its own look');
  assert.ok(!drawn(d).lines.includes('far1'), 'lines follow the line rule (far away: none)');
  assert.equal(d.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'root')?.style.opacity, undefined, 'the others are not');
}

// Moving the view: nothing happens while the screen is well inside what was drawn; near its edge, what comes into range
// is drawn from the last layout (no new layout), looking exactly as a full draw there would, in the same order, under
// anything put on top since; what is more than a screen away goes.
{
  const s = big();
  s.render.draw();
  const before = [...s.world.children];
  const top = new Node('g'); // a drag preview, the flash of a link
  s.world.appendChild(top);
  s.viewport.jumpTo({ tx: 400, ty: 250, scale: 1 }); // 50 px up: still well inside
  s.render.refill();
  assert.deepEqual(s.world.children, [...before, top], 'a small move changes nothing');

  s.log.length = 0;
  const layouts = s.render.boxes;
  s.viewport.jumpTo({ tx: 400, ty: -300, scale: 1 }); // one screen down: some rows stay, some come, some go
  s.render.refill();
  assert.equal(s.render.boxes, layouts, 'no new layout');
  assert.equal(s.world.children[s.world.children.length - 1], top, 'what was put on top stays on top');
  s.world.children.pop();
  const fresh = big({ x: -400, y: 300 });
  fresh.render.draw();
  const full = big({ x: -400, y: 300 }, { viewSize: () => null });
  full.render.draw();
  const ids = new Set(order(s.world));
  assert.deepEqual(order(s.world), order(full.world).filter((x) => ids.has(x)), 'every element is where a full draw puts it');
  assert.ok(order(fresh.world).every((x) => ids.has(x)), 'everything a draw there would make is on the page');
  const byKey = (w: Node) => new Map(w.children.map((c) => [`${c.tag} ${c.dataset.id}`, shape(c)]));
  const mine = byKey(s.world), theirs = byKey(full.world);
  for (const [k, v] of mine) assert.equal(v, theirs.get(k), `${k} looks as a full draw draws it`);
  assert.ok(s.log.some((l) => l.startsWith('added r')), 'each group drawn by the move is reported (the links in it are checked)');
  assert.ok(!s.log.includes('drawn'), 'a move is no redraw');

  s.viewport.jumpTo({ tx: -4600, ty: 300, scale: 1 }); // to the floating Node
  s.render.refill();
  assert.deepEqual(drawn(s), { boxes: ['far', 'far1'], lines: ['far1'] }, 'far from the rows, only what is there stays');
}

// While a finger or a button is down, a move only adds: a drag stays tied to the element it began on.
{
  let held = true;
  const s = big(undefined, { held: () => held });
  s.render.draw();
  const r0 = s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'root')!;
  assert.ok(r0, 'the central Node is drawn');
  s.viewport.jumpTo({ tx: -4600, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(s.world.children.includes(r0) && drawn(s).boxes.includes('far'), 'held: added, nothing taken off');
  held = false;
  s.viewport.jumpTo({ tx: -4700, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(s.world.children.includes(r0), 'let go: still there until the screen nears the edge again');
  s.viewport.jumpTo({ tx: -5300, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(!s.world.children.includes(r0), 'then taken off');
}
// Zooming in leaves the screen well inside what was drawn, so no edge is near: the elements of the wide look still go
// (Q5), at once when nothing is held, and never the ones in use; held, they stay until the pointer is let go.
{
  const zoomed = (over: Partial<RenderSurface> = {}, ids: string[] = []): Stand => {
    const s = big(undefined, { remembered: () => ({ tx: 400, ty: 300, scale: 0.1 }), ...over });
    s.host.selectedIds = ids;
    s.render.draw();
    return s;
  };
  const s = zoomed();
  const wide = drawn(s).boxes.length;
  assert.ok(drawn(s).boxes.includes('far') && wide > 100, 'zoomed out, the far Node and the rows are on the page');
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(!drawn(s).boxes.includes('far') && drawn(s).boxes.length < wide * 0.8, `zoomed in: far things taken off (${drawn(s).boxes.length} of ${wide})`);
  assert.ok(drawn(s).boxes.includes('root'), 'what is on screen stays');

  const sel = zoomed({}, ['far']);
  sel.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  sel.render.refill();
  assert.ok(drawn(sel).boxes.includes('far'), 'a selected Node far away stays');

  let held = true;
  const h = zoomed({ held: () => held });
  h.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  h.render.refill();
  assert.ok(drawn(h).boxes.includes('far'), 'held: nothing taken off');
  held = false;
  h.render.refill(true);
  assert.ok(!drawn(h).boxes.includes('far'), 'let go: taken off');

  const near = zoomed();
  near.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.08 });
  const n0 = drawn(near).boxes.length;
  near.render.refill();
  assert.equal(drawn(near).boxes.length, n0, 'a small zoom keeps what is drawn');
}
// What a held move left far away goes as soon as the pointer is let go (refill(true)), not only at the next edge.
{
  let held = true;
  const s = big(undefined, { held: () => held });
  s.render.draw();
  const root = s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'root')!;
  s.viewport.jumpTo({ tx: -4600, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(s.world.children.includes(root), 'held: kept');
  s.render.refill(true);
  assert.ok(s.world.children.includes(root), 'still held: a trim does nothing');
  held = false;
  s.render.refill();
  assert.ok(s.world.children.includes(root), 'let go, but no move: a plain refill waits for the edge');
  s.render.refill(true);
  assert.ok(!s.world.children.includes(root), 'the trim on letting go takes it off');
  const kids = [...s.world.children];
  s.render.refill(true);
  assert.deepEqual(s.world.children, kids, 'a second trim has nothing to do');
}

// The Nodes being dragged stay faded when they come into view as the map scrolls (the edge of the view while dragging).
{
  const s = big(undefined, { dragged: () => ['far'], held: () => true });
  s.render.draw();
  s.viewport.jumpTo({ tx: -4600, ty: 300, scale: 1 });
  s.render.refill();
  assert.equal(s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'far1')?.style.opacity, '0.3');
  assert.equal(s.world.children.find((c) => c.tag === 'path' && c.dataset.id === 'far1')?.style.opacity, '0.3', 'its line too');
}

// V4c (docs/design/big-map-open.md section 6, owner choice A): zoomed far out, the plain Nodes whose words would be
// smaller than about 4.5 px are painted together on the canvas (as grey bars) instead of one group each, with their
// lines; what is in use, note boxes and readable words stay SVG. Zooming back in brings the groups back.
{
  const shown: (string[] | null)[] = [];
  const far = { show: (src: { ids: ReadonlySet<string> } | null) => { shown.push(src ? [...src.ids].sort() : null); } };
  const s = big(undefined, { remembered: () => ({ tx: 400, ty: 300, scale: 0.15 }), far });
  s.render.draw();
  const all = s.render.boxes.map((b) => b.id);
  const painted = shown[shown.length - 1]!;
  assert.ok(painted && ['root', 'r0', 'r119', 'far', 'far1'].every((id) => painted.includes(id)), 'the plain Nodes are painted on the canvas, near or far');
  assert.ok(!painted.includes('farnote'), 'a note box keeps its own drawing');
  assert.deepEqual(drawn(s), { boxes: ['farnote'].filter((id) => drawn(s).boxes.includes(id)), lines: [] }, 'no group and no line for what the canvas paints');
  assert.ok(drawn(s).boxes.length < 5, `${drawn(s).boxes.length} groups for ${all.length} boxes`);

  // A selected Node is drawn in full, in SVG, wherever it is; its line too.
  s.host.selectedIds = ['r7'];
  s.render.draw();
  assert.ok(drawn(s).boxes.includes('r7') && drawn(s).lines.includes('r7'), 'the selection is SVG');
  assert.ok(!shown[shown.length - 1]!.includes('r7'), 'and not painted under it');
  s.host.selectedIds = [];
  s.render.draw();

  // Zooming in a little: the central Node's words would be 5.3 px, readable coming from nearer, but still under 5.5 px
  // coming from farther, so nothing changes (no flipping at the edge).
  const kids = [...s.world.children];
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.24 });
  s.render.refill();
  assert.deepEqual(s.world.children, kids, 'still the simple look');
  assert.ok(shown[shown.length - 1] !== null, 'still painted');

  // While a finger is down (a pinch) the look does not change under it; on letting go it does.
  let held = true;
  s.set({ held: () => held });
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(!drawn(s).boxes.includes('r0'), 'held: no new groups yet');
  held = false;
  s.render.refill(true);
  const want = plan(s.render.boxes, drawRange({ x: -400, y: -300, w: 800, h: 600 }), new Set(), FOLD_DISTANCE);
  assert.deepEqual(drawn(s), want, 'let go at 100 %: the groups and lines are back, exactly as a full draw there');
  assert.equal(shown[shown.length - 1], null, 'and the canvas is empty');

  // Zoomed out with the wheel (nothing held): at once.
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.2 });
  s.render.refill();
  assert.ok(!drawn(s).boxes.includes('r0') && shown[shown.length - 1]!.includes('r0'), 'zoomed out: painted again');
}

// A redraw while a finger or button is down (a picture loads during a pinch) keeps the look the gesture began with.
{
  let held = false;
  const shown: (string[] | null)[] = [];
  const s = big(undefined, { held: () => held, far: { show: (src: { ids: ReadonlySet<string> } | null) => { shown.push(src ? [...src.ids] : null); } } });
  s.render.draw();
  assert.equal(shown[shown.length - 1], null, 'at 100 %: nothing painted');
  held = true;
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.15 });
  s.render.draw();
  assert.equal(shown[shown.length - 1], null, 'held: a redraw does not change the look');
  assert.ok(drawn(s).boxes.includes('r0'), 'held: the Nodes keep their elements');
  held = false;
  s.render.refill(true);
  assert.ok(shown[shown.length - 1]!.includes('r0') && !drawn(s).boxes.includes('r0'), 'let go: the far look');
}

// The central Node and the main branches keep their words while those can be read (at 30 % only the rest are bars).
{
  const shown: (string[] | null)[] = [];
  const s = big(undefined, { remembered: () => ({ tx: 400, ty: 300, scale: 0.3 }), far: { show: (src: { ids: ReadonlySet<string> } | null) => { shown.push(src ? [...src.ids] : null); } } });
  findTopic(s.doc.sheets[0].rootTopic, 'r3')!.children = { attached: [{ id: 'r3a', title: 'Deep' }] };
  s.host.open(s.doc);
  s.render.draw();
  const painted = shown[shown.length - 1]!;
  assert.ok(drawn(s).boxes.includes('root') && drawn(s).boxes.includes('r3'), 'the central Node and main branches are SVG text');
  assert.ok(painted.includes('r3a') && !painted.includes('r3'), 'the Node below them is painted');
}

// Zoomed far out, a board whose cards cannot be read is painted grey on the canvas (G3, docs/design/grey-boards.md): it gets
// no element and is not built (willDraw is not told), its line is painted with it. Selected, it is drawn as itself; zoomed
// in, it is built and drawn; with no grey outline known it is drawn as itself.
{
  const built: string[] = [];
  const shapes: { ghost: unknown }[] = [];
  const ghost = { fills: [], cards: [10, 10, 100, 30], edges: [], dots: [], bars: [], colours: [] };
  let known = true;
  const board: SpaceObject = {
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => ({ right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }),
    draws: (b) => !!b.panel && b.id === 'a',
    draw: () => {},
    willDraw: (ids) => { built.push(...ids.filter((id) => id === 'a')); },
    ghost: (id) => (known && id === 'a' ? ghost : null),
  };
  const shown: (string[] | null)[] = [];
  const s = stand({
    viewSize: () => ({ w: 800, h: 600 }), remembered: () => ({ tx: 400, ty: 300, scale: 0.3 }),
    far: { show: (src) => { shown.push(src ? [...src.ids] : null); if (src) shapes.push({ ghost: src.ghostOf(s.render.boxes.find((b) => b.id === 'a')!) }); } },
  }, null, { panel: board });
  s.render.draw();
  assert.ok(!drawn(s).boxes.includes('a') && !drawn(s).lines.includes('a'), 'grey: neither the board nor its line has an element');
  assert.ok(shown[shown.length - 1]!.includes('a'), 'the canvas paints it');
  assert.equal(shapes[shapes.length - 1].ghost, ghost, 'with its grey outline');
  assert.equal(built.length, 0, 'and it is not built');
  s.host.selectedIds = ['a'];
  s.render.draw();
  assert.ok(drawn(s).boxes.includes('a') && built.includes('a'), 'selected: built and drawn as itself');
  s.host.selectedIds = [];
  s.render.draw();
  assert.ok(!drawn(s).boxes.includes('a'), 'unselected: grey again');
  built.length = 0;
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  s.render.refill();
  assert.ok(drawn(s).boxes.includes('a') && built.includes('a') && !(shown[shown.length - 1] ?? []).includes('a'), 'zoomed in: built and drawn, not painted');
  known = false;
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.3 });
  s.render.draw();
  assert.ok(drawn(s).boxes.includes('a'), 'no grey outline known: drawn as itself');
}

// With no size (a background tab) nothing is painted: everything is SVG as before.
{
  const shown: unknown[] = [];
  const s = big(undefined, { viewSize: () => null, remembered: () => ({ tx: 0, ty: 0, scale: 0.1 }), far: { show: (src: unknown) => { shown.push(src); } } });
  s.render.draw();
  assert.equal(drawn(s).boxes.length, s.render.boxes.length);
  assert.ok(shown.every((x) => x === null));
}

// No document: nothing is drawn.
{
  const s = stand();
  s.host.open(null);
  s.render.draw();
  assert.deepEqual(s.log, []);
}

// ---------------------------------------------------------------- a redraw equals a full draw (I1, docs/design/incremental-redraw.md section 8)

// The check finds what is not as a full draw makes it: an element that looks different from one built fresh, one out of
// order, one missing, one too many; a page drawn in full has nothing to report.
{
  const s = big();
  const told: string[] = [];
  s.render.check = (p) => { told.push(p); };
  s.render.draw();
  assert.deepEqual(told, [], 'a full draw is what a full draw makes');
  const rows = s.world.children.filter((c) => c.tag === 'g' && /^r\d+$/.test(c.dataset.id ?? ''));
  assert.ok(rows.length > 3, 'rows are drawn');
  const [one, two] = rows;
  const was = one.children[0].attrs.stroke;
  one.children[0].setAttribute('stroke', 'red');
  assert.ok(s.render.checkPage().some((p) => p.includes(`Node ${one.dataset.id} differs`) && p.includes('red')), 'a changed look is found, with what differs');
  one.children[0].setAttribute('stroke', was);
  assert.deepEqual(s.render.checkPage(), [], 'put back: nothing to report');
  s.world.appendChild(two);
  assert.ok(s.render.checkPage().some((p) => p.includes('the page holds')), 'an element out of order is found');
  s.render.draw();
  s.world.children.find((c) => c.tag === 'path')!.remove();
  assert.ok(s.render.checkPage().some((p) => p.includes('the page holds')), 'an element taken off is found');
  s.render.draw();
  s.set({ focused: () => 'far' }); // the focus moved into a far Node: a draw would draw it
  assert.ok(s.render.checkPage().some((p) => p.includes('also draw box far')), 'what a draw would add is found');
  s.set({ focused: () => null });
  s.render.draw();
  assert.deepEqual(s.render.checkPage(), [], 'drawn again: nothing');
}

/** A random source that gives the same numbers for the same seed (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Many random steps on one map (adding, deleting, renaming, folding, moving branches, notes growing, selecting, dragging,
// status and priority, tags, undo and redo, panning and zooming). After every step one drawing that lives through all of
// them draws again, and a drawing made new for that step draws the same map in full: the two pages must be the same,
// element for element, in the same order. After a pan the living one only fills in, and checks itself.
{
  const rnd = seeded(20261217);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  // What is typed in and hovered changes as the steps go; a note box says what it draws its text from (so it can be kept),
  // and its look is written on its group, so a note kept with a look that is no longer its look is found.
  let typed: { id: string; text: string; note?: boolean } | null = null;
  let hovered: string | null = null;
  const s = stand({
    viewSize: () => ({ w: 800, h: 600 }), remembered: () => ({ tx: 400, ty: 300, scale: 1 }),
    editing: () => ({ preview: typed } as never), measuring: measuring({ preview: () => typed }).m,
  }, null, { note: {
    editing: () => typed?.id, hovered: () => hovered, gripShown: (b) => hovered === b.id,
    content: (b) => { const fo = new Node('foreignObject'); fo.textContent = `${b.noteText}`; fo.setAttribute('at', `${b.x},${b.y},${b.w},${b.h}`); return fo as unknown as SVGElement; },
    contentKey: (b) => `${b.customWidth ?? ''}|${b.noteText}`,
    // (As the real note box: the zoom only sizes the grip and the handle.)
    drawNote: (g, _rect, _b, look) => { const { content, ...rest } = look; g.setAttribute('look', JSON.stringify({ ...rest, scale: rest.grip || rest.handle ? rest.scale : null })); if (content) g.appendChild(content); },
  } });
  const root = s.doc.sheets[0].rootTopic;
  let n = 0;
  const topic = (depth: number): RawTopic => {
    const id = `t${n++}`;
    const kids = depth < 3 ? Array.from({ length: Math.floor(rnd() * 4) }, () => topic(depth + 1)) : [];
    return { id, title: `Topic ${id}${rnd() < 0.2 ? ' with **bold** words' : ''}`, ...(kids.length ? { children: { attached: kids } } : {}) };
  };
  root.children!.attached = Array.from({ length: 8 }, () => topic(1));
  const note2 = textToNote('Second note\nwith a few lines\nof text');
  note2.id = 'n2';
  note2.position = { x: -700, y: 250 };
  (root.children!.detached as RawTopic[]).push(note2, { id: 'fl', title: 'Floating', position: { x: 900, y: -200 }, children: { attached: [topic(2), topic(2)] } } as never);
  // Lines between things (connectors): some to a note, some between Nodes, some with words, a Boundary at one end.
  (root.children!.attached![0] as RawTopic).boundaries = [{ id: 'fr', range: 'master', title: 'Round' }];
  s.doc.sheets[0].relationships = [
    { id: 'l0', end1Id: 'n', end2Id: 'n2', title: 'two notes' }, { id: 'l1', end1Id: 'fr', end2Id: 'fl' }, { id: 'l2', end1Id: 'fl', end2Id: 'n', title: 'words on it' }, { id: 'l3', end1Id: 'n', end2Id: 'fl' },
  ];
  s.host.open(s.doc);
  const problems: string[] = [];
  s.render.check = (p) => { problems.push(p); };
  const all = (): RawTopic[] => { const out: RawTopic[] = []; const walk = (t: RawTopic): void => { out.push(t); for (const k of [...attached(t), ...detachedOf(t)]) walk(k); }; walk(s.host.doc!.sheets[0].rootTopic); return out; };
  const parentOf = (id: string): RawTopic | null => all().find((t) => [...attached(t), ...detachedOf(t)].some((k) => k.id === id)) ?? null;
  const under = (t: RawTopic, id: string): boolean => t.id === id || [...attached(t), ...detachedOf(t)].some((k) => under(k, id));
  const nodes = (): RawTopic[] => all().filter((t) => t.id !== s.host.doc!.sheets[0].rootTopic.id && !isNoteBox(t, true));
  let dragged: string[] = [];
  s.set({ dragged: () => dragged });
  const steps: [string, () => 'draw' | 'pan'][] = [
    ['select', () => { s.host.selectedIds = rnd() < 0.15 ? [] : [pick(all()).id]; return 'draw'; }],
    ['select several', () => { s.host.selectedIds = Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => pick(all()).id); return 'draw'; }],
    ['add', () => { const p = pick([...nodes(), s.host.doc!.sheets[0].rootTopic]); s.host.change(() => { p.children = { ...p.children, attached: [...attached(p), { id: `t${n++}`, title: rnd() < 0.3 ? 'A longer title that wraps over a line or two in the map' : 'New' }] }; return p.id; }); return 'draw'; }],
    ['delete', () => { const leaves = nodes().filter((x) => attached(x).length === 0); const t = rnd() < 0.85 && leaves.length ? pick(leaves) : pick(nodes()), p = parentOf(t.id); if (p) s.host.change(() => { p.children = { ...p.children, attached: attached(p).filter((k) => k.id !== t.id), detached: detachedOf(p).filter((k) => k.id !== t.id) }; return p.id; }); return 'draw'; }],
    ['rename', () => { const t = pick(all()); if (!isNoteBox(t, true)) s.host.change(() => { t.title = rnd() < 0.5 ? `Renamed ${n++}` : `**Big** news ${'word '.repeat(Math.floor(rnd() * 12))}`; return t.id; }); return 'draw'; }],
    ['fold', () => { const t = pick(nodes().filter((x) => attached(x).length > 0)); if (t) s.host.change(() => { if (t.branch === 'folded') delete t.branch; else t.branch = 'folded'; return t.id; }); return 'draw'; }],
    ['move', () => { const t = pick(nodes()), to = pick(nodes()), p = parentOf(t.id); if (p && !under(t, to.id)) s.host.change(() => { p.children = { ...p.children, attached: attached(p).filter((k) => k.id !== t.id), detached: detachedOf(p).filter((k) => k.id !== t.id) }; to.children = { ...to.children, attached: [...attached(to), t] }; return t.id; }); return 'draw'; }],
    ['status', () => { s.host.selectedIds = [pick(nodes()).id]; s.host.send({ do: 'status', status: pick(['wip', 'done', 'backlog']) } as never); return 'draw'; }],
    ['priority', () => { s.host.selectedIds = [pick(nodes()).id]; s.host.send({ do: 'priority', priority: pick([0, 1, 2, 3]) } as never); return 'draw'; }],
    ['tags', () => { const t = pick(nodes()); s.host.change(() => { setTags(t, rnd() < 0.3 ? [] : [pick(['home', 'work', 'later'])]); return t.id; }); return 'draw'; }],
    ['note grows', () => { const t = pick(all().filter((x) => isNoteBox(x, true))); if (t) s.host.change(() => { setNoteText(t, `${noteText(t)}\nmore ${n++}`); return t.id; }); return 'draw'; }],
    ['float moves', () => { const t = pick(detachedOf(s.host.doc!.sheets[0].rootTopic)); if (t) s.host.change(() => { t.position = { x: Math.round(rnd() * 2000 - 1000), y: Math.round(rnd() * 1400 - 700) }; return t.id; }); return 'draw'; }],
    ['connect', () => { const a = pick(all()), b = pick(all()); s.host.change(() => { const sheet = s.host.doc!.sheets[0]; sheet.relationships = [...(sheet.relationships as unknown[]).slice(-12), { id: `l${n++}`, end1Id: a.id, end2Id: b.id, ...(rnd() < 0.5 ? { title: `line ${n}` } : {}) }]; return a.id; }); return 'draw'; }],
    ['drag', () => { dragged = rnd() < 0.5 ? [] : [pick(nodes()).id]; return 'draw'; }],
    ['type', () => { const t = pick(all()); typed = rnd() < 0.4 ? null : isNoteBox(t, true) ? { id: t.id, text: `${noteText(t)}\ntyped ${n++}`, note: true } : { id: t.id, text: `Typing ${n++}${rnd() < 0.3 ? ' and more words that make it wider' : ''}` }; return 'draw'; }],
    ['hover', () => { hovered = rnd() < 0.4 ? null : pick(all().filter((x) => isNoteBox(x, true))).id; return 'draw'; }],
    ['again', () => 'draw'],
    ['undo', () => { s.host.undo(); return 'draw'; }],
    ['redo', () => { s.host.redo(); return 'draw'; }],
    ['zoom', () => { const scale = pick([0.5, 0.75, 1, 1.25, 1.5]); s.viewport.jumpTo({ tx: 400 - rnd() * 600 * scale, ty: 300 - rnd() * 400 * scale, scale }); return 'draw'; }],
    ['pan', () => { const p = s.viewport.pan; s.viewport.jumpTo({ ...p, tx: p.tx + Math.round(rnd() * 900 - 450), ty: p.ty + Math.round(rnd() * 700 - 350) }); return 'pan'; }],
  ];
  const key = (c: Node): string => `${c.tag} ${c.dataset.id ?? c.dataset.connector ?? c.dataset.frame ?? '-'}`;
  let moved = false, joined = 0, dashes = 0, keptJoined = 0;
  let draws = 0, kept = 0, shown = 0, keptNotes = 0, keptOnSelect = 0, shownOnSelect = 0, untouched = 0, reused = 0;
  for (let step = 0; step < 2000; step++) {
    // A map that lost most of its Nodes to deleting grows again first.
    const [name, act] = nodes().length < 50 ? steps[2] : pick(steps);
    // What is typed in is put down before the file changes under it (as the app does).
    if (name !== 'type' && name !== 'hover' && name !== 'select' && name !== 'again' && name !== 'pan' && name !== 'zoom') typed = null;
    const what = act();
    if (typed && !all().some((t) => t.id === typed!.id)) typed = null;
    s.log.length = 0;
    if (what === 'pan') { s.render.refill(rnd() < 0.3); moved = true; continue; }
    const had = new Set(s.world.children);
    // (After a move of the view a draw has another range to draw: only a draw right after a draw changes nothing.)
    const was: Node[] | null = name === 'again' && !moved ? [...s.world.children] : null;
    moved = false;
    // A click, a hover, or nothing: the view says only the selection changed (I4), and the last layout may be drawn again.
    const only = name === 'select' || name === 'select several' || name === 'hover' || name === 'again';
    const layouts = s.render.layouts;
    s.render.draw(only);
    draws++;
    if (s.render.layouts === layouts) reused++;
    // I2: what did not change is the element it was.
    const still = s.world.children.filter((c) => had.has(c));
    kept += still.length;
    shown += s.world.children.length;
    keptNotes += still.filter((c) => c.tag === 'g' && (c.dataset.id === 'n' || c.dataset.id === 'n2')).length;
    const lines = s.world.children.filter((c) => c.dataset.connector !== undefined);
    joined += lines.length;
    dashes += lines.filter((c) => c.children[0].attrs['stroke-dasharray']).length;
    keptJoined += lines.filter((c) => had.has(c)).length;
    if (name === 'select') { keptOnSelect += still.length; shownOnSelect += s.world.children.length; }
    if (was) { assert.ok(was.length === s.world.children.length && was.every((c, i) => c === s.world.children[i]), `step ${step}: a draw with nothing changed leaves every element as it is`); untouched++; }
    const fresh = new Node('g');
    // (Its own registry of the same kinds: asking it what to lay out does not tell the living drawing's that another layout was made.)
    // (And its own drawings of the formatted titles: an element is in one place only.)
    const notes: RenderSurface['notes'] = { ...s.surface.notes, draw: (b) => (b.rich ? titleNode(b) as unknown as SVGElement : s.surface.notes.draw(b)), drawKey: undefined };
    const full = new MapRender({ ...s.surface, notes, objects: new SpaceObjects([...s.surface.objects.kinds]), world: () => fresh as unknown as SVGGElement });
    full.draw();
    // I4: the boxes drawn are the ones a layout made now gives.
    if (JSON.stringify(s.render.boxes) !== JSON.stringify(full.boxes)) assert.deepEqual(s.render.boxes, full.boxes, `step ${step} (${name}): the boxes are a full layout's`);
    const mine = s.world.children.map(key), theirs = fresh.children.map(key);
    if (mine.join('|') !== theirs.join('|')) assert.deepEqual(mine, theirs, `step ${step} (${name}): the same elements, in the same order, as a full draw`);
    s.world.children.forEach((c, i) => { assert.equal(canon(c), canon(fresh.children[i]), `step ${step} (${name}): ${key(c)} looks as a full draw draws it`); });
  }
  assert.deepEqual(problems.slice(0, 5), [], 'the living drawing never found itself different from a full draw');
  assert.ok(draws > 1500 && all().length > 50, `enough was drawn (${draws} draws, ${all().length} topics at the end)`);
  // I2: the living drawing kept most of what it had (a full draw keeps nothing), a click nearly all of it.
  assert.ok(kept > shown * 0.5, `most elements were kept from one draw to the next (${kept} of ${shown})`);
  assert.ok(keptOnSelect > shownOnSelect * 0.9, `a selection keeps nearly every element (${keptOnSelect} of ${shownOnSelect})`);
  assert.ok(keptNotes > 300, `note boxes were kept too (${keptNotes} times)`);
  assert.ok(joined > 3000 && dashes > 300 && keptJoined > joined * 0.4, `connectors were drawn, dashed and kept (${joined}, ${dashes}, ${keptJoined})`);
  assert.ok(untouched > 20, `draws with nothing changed were tried (${untouched})`);
  // (Fewer than the clicks: a click while text is typed in or Nodes are dragged, or on a Node folded away, lays out.)
  assert.ok(reused > 50, `clicks and hovers drew the last layout again (${reused} times)`);
}

// ---------------------------------------------------------------- the lines between two things (docs/design/connectors.md, C2)

/** The connectors on the page of [s], and what each is made of. */
const connectorsOn = (s: Stand): Node[] => s.world.children.filter((c) => c.dataset.connector !== undefined);
const wordsOf = (g: Node): string => g.children.find((c) => c.tag === 'text')?.textContent ?? '';

// Over the lines of the tree and under every Node; it takes no pointer; its words are in a gap; selecting keeps it.
{
  const s = stand();
  s.doc.sheets[0].relationships = [{ id: 'l', end1Id: 'a1', end2Id: 'n', title: 'see  also' }, { id: 'door', end1Id: 'a1', end2Id: 'elsewhere' }];
  s.host.open(s.doc);
  s.render.check = (p) => assert.fail(p);
  s.render.draw();
  assert.deepEqual(s.world.children.map((c) => c.dataset.connector ?? `${c.tag} ${c.dataset.id}`), ['path a', 'path a1', 'path b', 'l', 'g root', 'g a', 'g a1', 'g b', 'g n']);
  const [g] = connectorsOn(s);
  assert.equal(g.attrs['pointer-events'], 'none');
  assert.deepEqual([g.children.map((c) => c.tag), wordsOf(g)], [['path', 'path', 'rect', 'text'], 'see also'], 'the line, its arrow, the gap, the words');
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.equal(connectorsOn(s)[0], g, 'the same element');
  // Folded: dashed, to the Node that holds the end. Dragged: faded, as what it goes to.
  s.host.change(() => { findTopic(s.host.doc!.sheets[0].rootTopic, 'a')!.branch = 'folded'; return 'a'; });
  s.render.draw();
  assert.ok(connectorsOn(s)[0].children[0].attrs['stroke-dasharray']);
  s.set({ dragged: () => ['a'] });
  s.render.draw();
  assert.equal(connectorsOn(s)[0].style.opacity, '0.3');
}

// A line across the screen between two things that are both off it is drawn; one that is nowhere near is not, until the view goes there.
{
  const s = big({ x: -400, y: -300 });
  const root = s.doc.sheets[0].rootTopic, far = (id: string, x: number, y: number): RawTopic => ({ id, title: id, position: { x, y } } as RawTopic);
  root.children!.detached = [...detachedOf(root), far('w', -3000, 100), far('e', 3000, 100), far('s1', 0, 6000), far('s2', 900, 6000)];
  s.doc.sheets[0].relationships = [{ id: 'across', end1Id: 'w', end2Id: 'e' }, { id: 'south', end1Id: 's1', end2Id: 's2', title: 'down there' }];
  s.host.open(s.doc);
  s.render.check = (p) => assert.fail(p);
  s.render.draw();
  assert.deepEqual([connectorsOn(s).map((c) => c.dataset.connector), drawn(s).boxes.some((id) => id === 'w' || id === 'e')], [['across'], false]);
  s.viewport.jumpTo({ tx: 0, ty: -5700, scale: 1 });
  s.render.refill();
  assert.deepEqual(connectorsOn(s).map((c) => c.dataset.connector), ['south'], 'the view moved: one comes, the other goes');
  assert.ok(s.world.children.indexOf(connectorsOn(s)[0]) < s.world.children.findIndex((c) => c.tag === 'g' && c.dataset.id === 's1'), 'under the Nodes that came with it');
}

// Zoomed out so far that words are bars, the line stays and its words go; and back.
{
  const s = stand({ viewSize: () => ({ w: 800, h: 600 }), remembered: () => ({ tx: 400, ty: 300, scale: 1 }), far: { show: () => {} } });
  s.doc.sheets[0].relationships = [{ id: 'l', end1Id: 'a1', end2Id: 'n', title: 'words' }];
  s.host.open(s.doc);
  s.render.check = (p) => assert.fail(p);
  s.render.draw();
  const say = (): string[] => connectorsOn(s).map(wordsOf);
  assert.deepEqual(say(), ['words']);
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 0.2 });
  s.render.refill();
  assert.deepEqual(say(), ['']);
  s.render.draw();
  assert.deepEqual(say(), ['']);
  s.viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  s.render.refill();
  assert.deepEqual(say(), ['words']);
}

// The lines that follow a drag: from where the hand is; an end further down goes to the Node that is carried; both ends in it: none.
{
  const s = stand();
  s.doc.sheets[0].relationships = [{ id: 'l', end1Id: 'a1', end2Id: 'n' }, { id: 'in', end1Id: 'a', end2Id: 'a1' }, { id: 'other', end1Id: 'b', end2Id: 'n' }];
  s.host.open(s.doc);
  s.render.draw();
  assert.equal(connectorsOn(s).length, 3);
  s.set({ dragged: () => ['a'] });
  s.render.draw();
  const lines = s.render.carriedConnectors(['a'], { x: 1000, y: 0 }) as unknown as Node[];
  assert.deepEqual(lines.map((g) => g.dataset.connector), ['l']);
  assert.ok(lines[0].children[0].attrs['stroke-dasharray'], 'put away in A');
  const from = Number(/^M([-\d.]+)/.exec(lines[0].children[0].attrs.d)![1]), a = s.render.boxes.find((b) => b.id === 'a')!;
  assert.ok(from >= a.x + 1000 - 10 && from <= a.x + a.w + 1010, 'at the hand');
  assert.equal(connectorsOn(s).length, 3, 'the page is as it was');
}

// ---------------------------------------------------------------- what did not change stays on the page (I2, docs/design/incremental-redraw.md section 5.2)

/** Are [a] and [b] the very same elements, in the same order? (Not compared by what they hold: only which they are.) */
const sameElements = (a: readonly Node[], b: readonly Node[]): boolean => a.length === b.length && a.every((c, i) => c === b[i]);

/** A page that counts the elements made in it. */
function counted(): { page: Pick<Document, 'createElementNS'>; made: () => number } {
  let n = 0;
  return { page: { createElementNS: (_ns: string, tag: string) => { n++; return new Node(tag); } } as unknown as Pick<Document, 'createElementNS'>, made: () => { const was = n; n = 0; return was; } };
}

// A click: the Node that was selected and the one that is now are drawn again, every other element is the one it was.
{
  const c = counted();
  const s = big(undefined, { page: c.page });
  /** The page is what a full draw makes (the check builds elements to compare with: they are not counted). */
  const checked = (what: string): void => { assert.deepEqual(s.render.checkPage(), [], what); c.made(); };
  s.render.draw();
  // Two Nodes on screen.
  const [one, two] = drawn(s).boxes.filter((id) => /^r\d+$/.test(id)).slice(3, 5);
  c.made();
  s.render.forget();
  s.host.selectedIds = [one];
  s.render.draw();
  const first = c.made();
  const before = new Map(s.world.children.map((el) => [`${el.tag} ${el.dataset.id}`, el]));
  assert.ok(first > 100 && before.size > 40, `a first draw makes everything near the screen (${first} elements)`);
  s.host.selectedIds = [two];
  s.render.draw();
  const click = c.made();
  assert.ok(click > 0 && click <= 12, `a click makes only the two Nodes it changes (${click} elements, ${first} at first)`);
  const changed = s.world.children.filter((el) => before.get(`${el.tag} ${el.dataset.id}`) !== el).map((el) => `${el.tag} ${el.dataset.id}`);
  assert.deepEqual(changed.sort(), [`g ${one}`, `g ${two}`].sort(), 'only their groups are new');
  assert.equal(s.world.children.length, before.size, 'and nothing is there twice');
  checked('after a click');
  // The same draw again: nothing at all is made, and nothing is moved.
  const page = [...s.world.children];
  s.render.draw();
  assert.equal(c.made(), 0, 'a draw with nothing changed makes no element');
  assert.ok(sameElements(s.world.children, page), 'and every element is the one it was, where it was');
  // Forgotten (the theme changed): everything is made again.
  s.render.forget();
  s.render.draw();
  assert.equal(c.made(), first, 'after forget() every element is built again');
  assert.ok(s.world.children.every((el) => !page.includes(el)), 'none of the old elements stays');
  assert.equal(s.world.children.length, page.length);
  checked('after forget()');
}

// I3 (docs/design/incremental-redraw.md section 5.3): Nodes added in the middle of a column moves the Nodes around it.
// Those are the same elements, moved (their group's transform, their line's shape): only what is new or looks different
// is built.
{
  const c = counted();
  const s = big(undefined, { page: c.page });
  s.render.draw();
  const rows = drawn(s).boxes.filter((id) => /^r\d+$/.test(id));
  const parent = rows[Math.floor(rows.length / 2)], below = rows[rows.length - 2], above = rows[1];
  const before = new Map(s.world.children.map((el) => [`${el.tag} ${el.dataset.id}`, el]));
  const where = (id: string): { x: number; y: number } => { const b = s.render.boxes.find((x) => x.id === id)!; return { x: b.x, y: b.y }; };
  const was = { below: where(below), above: where(above) };
  c.made();
  const root = s.doc.sheets[0].rootTopic;
  const topic = root.children!.attached!.find((t) => t.id === parent)!;
  topic.children = { attached: [1, 2, 3].map((n) => ({ id: `new${n}`, title: `New ${n}` })) }; // (three: the branch grows taller)
  s.render.draw();
  const made = c.made();
  const g = (id: string): Node => s.world.children.find((el) => el.tag === 'g' && el.dataset.id === id)!;
  const line = (id: string): Node => s.world.children.find((el) => el.tag === 'path' && el.dataset.id === id)!;
  assert.ok(where(below).y !== was.below.y && where(above).y !== was.above.y, 'the rows around it moved');
  assert.ok(made > 0 && made <= 25, `adding Nodes builds only what is new or looks different (${made} elements)`);
  for (const id of [below, above]) {
    assert.equal(g(id), before.get(`g ${id}`), `row ${id} is the element it was`);
    assert.equal(g(id).attrs.transform, `translate(${where(id).x},${where(id).y})`, `row ${id} is where the layout puts it`);
    assert.equal(line(id), before.get(`path ${id}`), `the line to ${id} is the element it was, with its new shape`);
  }
  assert.deepEqual(s.render.checkPage(), [], 'and the page is what a full draw makes');
  c.made();
  // Taken away again: the same elements go back.
  delete topic.children;
  s.render.draw();
  assert.equal(g(below), before.get(`g ${below}`));
  assert.ok(c.made() <= 12, 'taking it away builds only its parent again');
  assert.deepEqual(s.render.checkPage(), []);
}

// What something else put on the map (a drag preview, the flash of a link) goes at a draw, as it always did; what the
// draw keeps is not moved for it.
{
  const s = stand();
  s.render.draw();
  const ours = [...s.world.children];
  const overlay = new Node('g');
  s.world.insertBefore(overlay, s.world.children[2]);
  s.world.appendChild(new Node('rect'));
  s.render.draw();
  assert.ok(sameElements(s.world.children.filter((c) => c.tag !== 'g' || c.dataset.id !== 'n'), ours.filter((c) => c.tag !== 'g' || c.dataset.id !== 'n')), 'only the map is on the page, every element the one it was');
  assert.equal(s.world.children.length, ours.length);
  assert.equal(overlay.parent, null);
}

// A Node moved to another branch: its elements go where a full draw puts them, the others stay the elements they were.
{
  const s = stand();
  const root = s.doc.sheets[0].rootTopic;
  root.children!.attached!.push({ id: 'c', title: 'C' }, { id: 'd', title: 'D' });
  s.host.open(s.doc);
  s.render.check = (p) => { assert.fail(p); };
  s.render.draw();
  const before = new Map(s.world.children.map((el) => [`${el.tag} ${el.dataset.id}`, el]));
  // B goes after D.
  const kids = root.children!.attached!;
  kids.push(kids.splice(1, 1)[0]);
  s.render.draw();
  assert.deepEqual(s.world.children.filter((c) => c.tag === 'g').map((c) => c.dataset.id), s.render.boxes.map((b) => b.id), 'the groups are in the order of the boxes');
  assert.equal(s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'root'), before.get('g root'), 'the central Node is the element it was');
  assert.equal(s.world.children.find((c) => c.tag === 'path' && c.dataset.id === 'a'), before.get('path a'), 'a line that did not change is the element it was');
}

// The Node being typed in shows no words of its own (the editor is over it); when typing ends they are drawn again.
{
  let typed: { id: string; text: string } | null = null;
  const s = stand({ editing: () => ({ preview: typed } as never), measuring: measuring({ preview: () => typed }).m });
  s.render.check = (p) => { assert.fail(p); };
  s.render.draw();
  const words = (): number => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'b')!.children.filter((c) => c.tag === 'text').length;
  assert.equal(words(), 1);
  typed = { id: 'b', text: 'B' };
  s.render.draw();
  assert.equal(words(), 0, 'typed in: no words under the editor, though its box is the same');
  typed = null;
  s.render.draw();
  assert.equal(words(), 1, 'typing ended: the words are back');
}

// A space object that says what it is drawn from (keyOf) is kept while that stays the same; one that does not say is
// drawn again every time, as before. What is kept is found by the check when its key is no longer true.
{
  let key: string | null = 'one';
  const drawn: string[] = [];
  const panel: SpaceObject = {
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => ({ right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }),
    draws: (b) => !!b.panel && b.id === 'a',
    draw: (g, _rect, b) => { drawn.push(b.id); g.appendChild(new Node(`panel-${key}`) as unknown as SVGElement); },
    keyOf: () => key,
  };
  const s = stand({}, null, { panel });
  const group = (): Node => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  s.render.draw();
  const first = group();
  s.render.draw();
  assert.equal(group(), first, 'the same key: the same element');
  assert.deepEqual(drawn, ['a'], 'and the object is not asked to draw again');
  key = 'two';
  assert.ok(s.render.checkPage().some((p) => p.includes('a') && p.includes('no longer')), 'the check finds an object kept with a key that is no longer true');
  s.render.draw();
  assert.notEqual(group(), first, 'another key: drawn again');
  assert.deepEqual(group().children.map((c) => c.tag), ['rect', 'panel-two']);
  assert.deepEqual(s.render.checkPage(), []);
  // Selected: the outline changes, so the group is drawn again though the object's own key is the same.
  const second = group();
  s.host.selectedIds = ['a'];
  s.render.draw();
  assert.notEqual(group(), second);
  assert.equal(group().children[0].attrs['stroke-width'], '4');
  // No key: every draw builds it again.
  key = null;
  s.render.draw();
  const third = group();
  s.render.draw();
  assert.notEqual(group(), third, 'an object that cannot say what it is drawn from is never kept');
  assert.equal(drawn.length, 5, 'drawn: at first, for the new key, when selected, and at both draws with no key');
}

// A draw that throws half way (review of I2, finding 1): a board's body is one element, moved into each new group. When
// the draw stops after moving it, the page still has the old group, now empty; the next draw must not keep that group
// because its key looks the same: it is built again, with the body in it.
{
  const body = new Node('div');
  let fail = false;
  const panel: SpaceObject = {
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => ({ right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }),
    draws: (b) => !!b.panel && b.id === 'a',
    draw: (g) => {
      const fo = new Node('foreignObject');
      fo.appendChild(body);
      g.appendChild(fo as unknown as SVGElement);
      if (fail) throw new Error('a draw that stops half way');
    },
    // (as LocalBoards.keyOf: the body, while it sits in a frame)
    keyOf: () => (body.parent?.tag === 'foreignObject' ? 'board' : null),
  };
  const s = stand({}, null, { panel });
  const group = (): Node => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  s.render.draw();
  assert.equal(body.parent?.parent, group(), 'the body is in the board');
  // Selected: the group is built again, and that draw throws after moving the body into it.
  fail = true;
  s.host.selectedIds = ['a'];
  assert.throws(() => s.render.draw(), /half way/);
  fail = false;
  assert.deepEqual(s.render.checkPage().filter((p) => p.includes('frame is empty')).length, 1, 'the check finds the board on the page empty');
  // Back as it was: what the board is drawn from is what the old group (on the page, empty) was drawn from.
  s.host.selectedIds = [];
  s.render.draw();
  assert.equal(body.parent?.parent, group(), 'after a draw that threw, the next one puts the body back in the board');
  assert.deepEqual(s.render.checkPage(), []);
}

// An object whose key exists only once it is drawn (a board names the element it built) is kept from the next draw on:
// the key is asked again after the build, not only before it.
{
  let built = 0;
  const panel: SpaceObject = {
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => ({ right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }),
    draws: (b) => !!b.panel && b.id === 'a',
    draw: (g) => { built++; g.appendChild(new Node('panel') as unknown as SVGElement); },
    keyOf: () => (built ? `#${built}` : null),
  };
  const s = stand({}, null, { panel });
  const group = (): Node => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'a')!;
  s.render.draw();
  const first = group();
  s.render.draw();
  s.render.draw();
  assert.equal(group(), first, 'a key that is only there after the build keeps the element at the next draws');
  assert.equal(built, 1);
  assert.deepEqual(s.render.checkPage(), []);
}

// Another group to draw into (the screen was built again): nothing is taken from the old one.
{
  const s = stand();
  s.render.draw();
  const old = [...s.world.children];
  const other = new Node('g');
  s.set({ world: () => other as unknown as SVGGElement });
  s.render.draw();
  assert.equal(other.children.length, old.length, 'the new group holds the whole map');
  assert.ok(other.children.every((c) => !old.includes(c)), 'made of its own elements');
  assert.ok(sameElements(s.world.children, old), 'and the old group keeps what it had');
}

// A note box is kept while its look and its text are the same (it says so through contentKey); a note that cannot say is
// drawn again every time.
{
  let hovered: string | null = null;
  const s = stand({}, null, { note: { contentKey: (b) => `${b.noteText}`, hovered: () => hovered } });
  const note = (): Node => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'n')!;
  s.render.draw();
  const first = note();
  s.log.length = 0;
  s.host.selectedIds = ['b'];
  s.render.draw();
  assert.equal(note(), first, 'a click elsewhere keeps the note box');
  assert.ok(!s.log.includes('note n'), 'its text is not asked for again');
  hovered = 'n';
  s.render.draw();
  assert.notEqual(note(), first, 'hovered: drawn again');
  assert.equal(s.looks.get('n')!.hovered, true);
  const plain = stand();
  plain.render.draw();
  const was = plain.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'n');
  plain.render.draw();
  assert.notEqual(plain.world.children.find((c) => c.tag === 'g' && c.dataset.id === 'n'), was, 'no contentKey: never kept');
}

// A move of the view fills in from the last layout; the next draw keeps what the fill-in drew.
{
  const s = big();
  s.render.draw();
  s.viewport.jumpTo({ tx: 400, ty: 300 - 1500, scale: 1 });
  s.render.refill();
  const filled = s.world.children.filter((c) => c.tag === 'g');
  s.render.draw();
  const after = s.world.children.filter((c) => c.tag === 'g');
  assert.ok(after.filter((c) => filled.includes(c)).length > after.length * 0.8, 'what a fill-in drew is kept by the next draw');
  assert.deepEqual(s.render.checkPage(), []);
}

// ---------------------------------------------------------------- a click lays nothing out (I4, docs/design/incremental-redraw.md section 5.4)

// A draw where only the selection or the hover changed draws the boxes of the last layout again; every other draw, and
// one where anything the layout reads may have changed, lays the map out.
{
  let missing = false;
  let dragged: string[] = [];
  const s = stand({ lookAgain: () => missing, dragged: () => dragged });
  const root = s.doc.sheets[0].rootTopic;
  s.render.draw();
  assert.equal(s.render.layouts, 1);
  const laid = s.render.boxes;
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.equal(s.render.layouts, 1, 'a click lays nothing out');
  assert.equal(s.render.boxes, laid, 'the boxes of the last layout are drawn again');
  s.host.selectedIds = [];
  s.render.draw(true);
  assert.equal(s.render.layouts, 1, 'nothing selected: the same');
  s.render.draw();
  assert.equal(s.render.layouts, 2, 'a draw for anything else lays out');
  const after = (what: string, change: () => void, back = () => {}): void => {
    change();
    const n = s.render.layouts;
    s.render.draw(true);
    assert.equal(s.render.layouts, n + 1, `${what}: laid out`);
    back();
    s.render.draw();
  };
  after('the file changed (its version moved)', () => { s.host.change(() => { root.children!.attached![1].title = 'B is longer now'; return 'b'; }); });
  after('a Node selected that the layout left out (folded away)', () => {
    s.host.change(() => { root.children!.attached![0].branch = 'folded'; return 'a'; });
    s.render.draw();
    s.host.selectedIds = ['a1'];
  }, () => { s.host.change(() => { delete root.children!.attached![0].branch; return 'a'; }); });
  after('a picture was missing', () => { missing = true; }, () => { missing = false; });
  after('Nodes dragged', () => { dragged = ['b']; }, () => { dragged = []; });
  after('a map shifted to keep a board\'s corner', () => { s.surface.pins.hold(s.render.boxes, 'b', 0, 0); s.render.draw(); s.surface.pins.hold(s.render.boxes, 'b', 40, 0); }, () => { s.surface.pins.clear(); });
  after('the styles changed (forget)', () => { s.render.forget(); });
  after('an edit laid the map out for itself (the objects were told that layout)', () => { s.render.layout(root); });
  after('another file object (a reload)', () => { s.host.open(JSON.parse(JSON.stringify(s.doc)) as XmindDoc); });
  // A Node typed in: laid out, and that layout is not kept (the typed text is in it).
  const typed = stand({}, { id: 'b', text: 'Typed' });
  typed.render.draw();
  typed.render.draw(true);
  assert.equal(typed.render.layouts, 2, 'text typed in: every draw lays out');
}

// The objects are told every draw, laid out or not, what is selected (a card shows it); a selected Node drawn inside one
// (a card) is drawn again from the last layout, one that nothing draws is laid out; an object with something going on
// lays out at every draw.
{
  let busy = false;
  const told: string[][] = [];
  let panels = 0;
  const panel: SpaceObject = {
    kind: 'board', field: 'formaKanban', placement: 'in-place',
    panels: () => { panels++; return { right: null, measure: (t) => (t.id === 'a' ? { w: 300, h: 200 } : undefined) }; },
    draws: (b) => !!b.panel && b.id === 'a',
    draw: () => {},
    drawing: (ids) => { told.push([...ids]); },
    busy: () => busy,
    drawsInside: (id) => id === 'a1',
  };
  const s = stand({}, null, { panel });
  s.render.draw();
  assert.deepEqual([panels, told], [1, [[]]]);
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.deepEqual([panels, told[told.length - 1]], [1, ['a1']], 'a card selected: not laid out, and the object is told');
  s.host.selectedIds = ['b', 'nowhere'];
  s.render.draw(true);
  assert.equal(panels, 2, 'a Node neither laid out nor drawn inside: laid out');
  busy = true;
  s.host.selectedIds = ['b'];
  s.render.draw(true);
  assert.equal(panels, 3, 'something going on in an object: laid out');
  busy = false;
  // The objects asked for what they lay out outside a draw (Fold to level reads which Nodes are boards, and may change
  // nothing): they were told about another layout, so the next click lays out (code review of I4).
  s.surface.objects.panels();
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.equal(panels, 5, 'the objects were asked outside a draw: the next click lays out');
}

// Tests check a draw that used the last layout against a layout made now (I4): a missed change is told.
{
  const s = stand();
  const problems: string[] = [];
  s.render.check = (p) => { problems.push(p); };
  s.render.draw();
  s.render.draw(true);
  assert.deepEqual(problems, [], 'nothing changed: nothing told');
  // A title changed without the file's version moving (as a change that skipped the undo step would).
  s.doc.sheets[0].rootTopic.children!.attached![1].title = 'B, renamed where the drawing was not told, with many more words';
  s.render.draw(true);
  assert.ok(problems.join('\n').includes('the last layout was used again'), `the stale layout is found (${problems.join('; ')})`);
  assert.equal(s.render.layouts, 1, 'the check does not count as a layout');
}

// ---------------------------------------------------------------- Hide Done (docs/design/top-bar-display.md, HD1)

// Hide Done closes up what it hides (the layout gets a pruned copy), greys a Done parent with work under it, counts what
// is hidden under each Node, keeps a selected Done Node until the selection moves (rule 8), and a click that only moves the
// selection among shown Nodes still draws the last layout again (I4). Every draw equals a full one (the draw check).
{
  const display = new SpaceDisplay();
  let selected: () => readonly string[] = () => [];
  const s = stand({
    hide: (shown, root) => display.hide(shown, root, selected()),
    hideKey: () => display.key(selected()),
  });
  selected = () => s.host.selectedIds;
  s.render.check = (p) => { assert.fail(p); };
  const root = s.doc.sheets[0].rootTopic;
  const [a, b] = attached(root);
  setManual(a, 'done'); // A is Done by hand, A1 under it is not
  setStatus(b, 'done', '2026-12-20');
  s.render.draw();
  const ids = (): string[] => s.render.boxes.map((x) => x.id).sort();
  assert.deepEqual(ids(), ['a', 'a1', 'b', 'n', 'root'], 'nothing on: everything');
  display.set({ hideDone: true, filter: {} });
  s.render.draw();
  assert.deepEqual(ids(), ['a', 'a1', 'n', 'root'], 'B (Done) is hidden');
  const box = (id: string): Box => s.render.boxes.find((x) => x.id === id)!;
  assert.equal(box('a').dim, true, 'A (Done, A1 open under it) is greyed');
  assert.equal(box('root').hiddenHere, 1, 'one hidden under the central Node');
  const group = (id: string): Node => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === id)!;
  assert.equal(group('a').attrs.opacity, '0.5');
  assert.equal(group('a1').attrs.opacity, undefined);
  assert.equal(display.result?.hidden.size, 1);
  // A click among shown Nodes: the last layout is drawn again.
  const n = s.render.layouts;
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.equal(s.render.layouts, n, 'a click lays nothing out while Hide Done is on');
  s.host.selectedIds = ['a'];
  s.render.draw(true);
  assert.equal(s.render.layouts, n, 'a click on the greyed A: nothing laid out');
  assert.equal(box('a').dim, true, 'and A stays greyed (the draw check finds any difference with a full draw)');
  // A Done Node selected (a jump to it) shows; it hides once the selection moves away, by a click.
  s.host.selectedIds = ['b'];
  s.render.draw(true);
  assert.deepEqual(ids(), ['a', 'a1', 'b', 'n', 'root'], 'the selected Done Node shows');
  assert.equal(box('b').dim, undefined, 'drawn as usual');
  s.host.selectedIds = ['a1'];
  s.render.draw(true);
  assert.deepEqual(ids(), ['a', 'a1', 'n', 'root'], 'the selection moved: it hides');
  // Off again: everything comes back.
  display.set({ hideDone: false, filter: {} });
  s.render.draw(true);
  assert.deepEqual(ids(), ['a', 'a1', 'b', 'n', 'root']);
  assert.equal(box('a').dim, undefined);
  assert.equal(group('a').attrs.opacity, undefined);
}

// The "✓ N" mark (HD2): a Node with Nodes hidden right under it carries it, drawn from its own box so the draw check
// finds no difference between a kept draw and a full one; it goes when Hide Done goes, and not at far-out zoom.
{
  const display = new SpaceDisplay();
  const s = stand({ hide: (shown, root) => display.hide(shown, root, []), hideKey: () => display.key([]) });
  s.render.check = (p) => { assert.fail(p); };
  const root = s.doc.sheets[0].rootTopic;
  const [a, b] = attached(root);
  setStatus(a, 'done', '2026-12-20');
  setStatus(b, 'done', '2026-12-20');
  display.set({ hideDone: true, filter: {} });
  s.render.draw();
  const group = (id: string): Node | undefined => s.world.children.find((c) => c.tag === 'g' && c.dataset.id === id);
  const markOf = (id: string): Node | undefined => group(id)?.children.find((c) => c.tag === 'g' && c.attrs.class === 'fn-hidmark');
  const rootBox = s.render.boxes.find((x) => x.id === 'root')!;
  assert.ok(rootBox.hiddenHere && rootBox.hiddenHere >= 1, 'something is hidden under the central Node');
  const mark = markOf('root');
  assert.ok(mark, 'the central Node has its mark');
  assert.equal(mark!.dataset.hidden, String(rootBox.hiddenHere));
  assert.ok(mark!.children.some((c) => c.tag === 'text' && c.textContent === `✓ ${rootBox.hiddenHere}`), 'it says how many');
  assert.equal(markOf('n'), undefined, 'a Node with nothing hidden has none');
  display.set({ hideDone: false, filter: {} });
  s.render.draw(true);
  assert.equal(markOf('root'), undefined, 'off: no mark');
}

// ---------------------------------------------------------------- the rules of the module
{
  assert.ok(existsSync(join('src', 'space', 'render.ts')), 'run from obsidian-plugin/');
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const files = sources('src').map((p) => p.split('\\').join('/'));
  assert.ok(files.length > 100, 'the sources were found');
  // Comments may say anything.
  const code = (p: string): string => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  // The map is drawn in src/space/render.ts: the view makes no SVG element and has no part of the drawing.
  const view = code('src/mapscreen.ts') + code('src/view.ts') + files.filter((p) => p.startsWith('src/screen/')).map(code).join('\n'); // the map screen, its parts and its Obsidian shell (S5)
  for (const drawn of [/createElementNS\([^)]*'(?:path|rect|text|circle)'/, /\bfoldButton\b/, /\bbadgeMap\b/, /\bpriorityMap\b/, /\bpinMap\b/, /\btypedNoteMeasure\b/, /\bwrapLines\b/, /\bthis\.boxes\s*=(?!=)/]) {
    assert.ok(!drawn.test(view), `the map screen (src/mapscreen.ts, src/screen/, src/view.ts) has ${drawn}: that is src/space/render.ts or measure.ts`);
  }
  // Drawing never writes the file (it sets the host's selection, and puts the typed text in for the layout only), never waits, never moves the map by itself (the first fit asks the
  // viewport), and knows nothing of Obsidian, the window or the page it is shown in.
  const parts = ['render', 'drawbox', 'keptelements', 'branchcolours', 'maplayout', 'pagecheck', 'measure'].map((n) => `src/space/${n}.ts`);
  const own = parts.map(code).join('\n');
  for (const banned of [/\bsetTimeout\b/, /\bsetInterval\b/, /\brequestAnimationFrame\b/, /from 'obsidian'/, /\.(?:change|send|setNoteBody|undo|redo)\(/, /\.(?:panBy|zoomAt|pinch|jumpTo|reveal|revealSoon)\(/, /\bwindow\./, /\bdocument\./, /\bPlatform\b/]) {
    assert.ok(!banned.test(own), `${parts.find((p) => banned.test(code(p)))} has ${banned}`);
  }
}

console.log('space render ok');
