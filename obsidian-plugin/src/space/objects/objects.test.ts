// Space objects (refactor R8, src/space/objects/): the registry asked by the drawing, the pointers and the Node drag,
// with stand-in kinds; and the rules: every kind is registered once by its field (K1), declares its placement (K2), and
// the drawing, the pointers, the editing and the Node drag never ask which kind a Node is. What each kind draws and does
// on screen is smoke/local-*.mjs, smoke/sprint-box.mjs and smoke/map.mjs. Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Box, BranchPanels } from '../../layout';
import type { RawTopic, XmindDoc } from '../../xmind';
import { NOTE } from '../../layout';
import { KANBAN_KEY } from '../../board/display';
import { GANTT_KEY } from '../../ganttkey';
import { SPRINT_BOX_KEY } from '../../sprintboxkey';
import { DAYWHEEL_BOX_KEY } from '../../daywheelboxkey';
import { NOTE_FLAG } from '../../note/model';
import { FILE_KEY } from '../../filekey';
import type { SpaceObject } from './object';
import { SpaceObjects } from './registry';
import { NoteBoxes, type NoteLook } from './notes';
import { FreeFiles, type FreeFileSurface } from './files';

assert.ok(existsSync(join('src', 'space', 'objects', 'registry.ts')), 'run from obsidian-plugin/');

const box = (id: string, extra: Partial<Box> = {}): Box => ({ id, x: 0, y: 0, w: 10, h: 10, depth: 1, side: 1, parentId: null, title: id, lines: [id], ...extra } as Box);
const topic = (id: string): RawTopic => ({ id, title: id });

/** A stand-in kind that logs what it is asked. */
function kind(name: string, log: string[], over: Partial<SpaceObject> = {}): SpaceObject {
  return {
    kind: name, field: `f-${name}`, placement: 'floating',
    draws: (b) => b.id.startsWith(name),
    draw: (_g, _r, b, sel) => { log.push(`${name} draw ${b.id} ${sel}`); },
    ...over,
  };
}
const g = {} as SVGGElement, rect = {} as SVGRectElement;

// K1: one kind per name and per field.
{
  const log: string[] = [];
  assert.throws(() => new SpaceObjects([kind('a', log), kind('a', log, { field: 'other' })]), /kind "a"/);
  assert.throws(() => new SpaceObjects([kind('a', log), kind('b', log, { field: 'f-a' })]), /field "f-a"/);
  assert.doesNotThrow(() => new SpaceObjects([kind('a', log), kind('b', log)]));
}

// Drawing: the first kind that draws a box draws it; a box no kind draws is the map's.
{
  const log: string[] = [];
  const objects = new SpaceObjects([kind('a', log), kind('b', log), kind('ab', log)]);
  assert.equal(objects.draw(g, rect, box('a1'), true), true);
  assert.equal(objects.draw(g, rect, box('ab1'), false), true);
  assert.equal(objects.draw(g, rect, box('x'), false), false);
  assert.deepEqual(log, ['a draw a1 true', 'a draw ab1 false'], 'kinds are asked in the order they were registered');
}

// The layout: no panels at all is undefined (the layout then skips its panel pass); one kind's panels are its own;
// several are merged, the first kind that measures a Node wins and the first side count kept is used.
{
  const log: string[] = [];
  const panels = (right: number | null, ids: string[], w: number): (() => BranchPanels) => () => ({
    right, measure: (t) => (ids.includes(t.id) ? { w, h: 1 } : undefined),
  });
  assert.equal(new SpaceObjects([kind('a', log), kind('b', log, { panels: () => undefined })]).panels(), undefined);
  const one = panels(3, ['x'], 5)();
  assert.equal(new SpaceObjects([kind('a', log, { panels: () => one }), kind('b', log)]).panels(), one);
  const merged = new SpaceObjects([
    kind('a', log, { panels: panels(null, ['x'], 1) }),
    kind('b', log, { panels: panels(2, ['x', 'y'], 2) }),
    kind('c', log, { panels: panels(4, ['z'], 3) }),
  ]).panels()!;
  assert.equal(merged.right, 2);
  assert.deepEqual(['x', 'y', 'z', 'n'].map((id) => merged.measure(topic(id))?.w), [1, 2, 3, undefined]);
  // Every kind is asked at the start of every layout: each forgets what it measured last time.
  let asked = 0;
  new SpaceObjects([kind('a', log, { panels: () => { asked++; return undefined; } }), kind('b', log, { panels: () => { asked++; return undefined; } })]).panels();
  assert.equal(asked, 2);
}

// A Node that lands free (a free picture) is asked of every kind; no kind says so by default.
{
  const log: string[] = [];
  const objects = new SpaceObjects([kind('a', log), kind('b', log, { landsFree: (id) => id === 'p' })]);
  assert.equal(objects.landsFree('p'), true);
  assert.equal(objects.landsFree('q'), false);
  assert.equal(new SpaceObjects([kind('a', log)]).landsFree('p'), false);
}

// Presses, Nodes that move alone, Escape, a new file, navigation and editing.
{
  const log: string[] = [];
  const objects = new SpaceObjects([
    kind('a', log, {
      ownsPress: (t, ctrl) => !ctrl && (t as unknown) === 'a-card',
      cancelDrag: () => { log.push('a cancel'); return true; },
      reset: () => { log.push('a reset'); },
      reveal: (_root, id) => { log.push(`a reveal ${id}`); return false; },
      edit: (id) => id === 'card',
      visibleSelection: (_root, ids) => ids.map((id) => (id === 'hidden' ? 'board' : id)),
    }),
    kind('b', log, {
      ownsPress: (t) => (t as unknown) === 'b-card',
      alone: (id) => id === 'box',
      cancelDrag: () => { log.push('b cancel'); return true; },
      reset: () => { log.push('b reset'); },
      reveal: (_root, id) => { log.push(`b reveal ${id}`); return true; },
      visibleSelection: (_root, ids) => [...new Set(ids)],
    }),
    kind('c', log),
  ]);
  assert.equal(objects.ownsPress('a-card' as never, false), true);
  assert.equal(objects.ownsPress('a-card' as never, true), false, 'a kind may leave a Ctrl press to the map');
  assert.equal(objects.ownsPress('b-card' as never, true), true);
  assert.equal(objects.ownsPress('map' as never, false), false);
  assert.deepEqual(['box', 'node'].map((id) => objects.alone(id)), [true, false]);
  assert.equal(objects.cancelDrag(), true);
  assert.deepEqual(log.splice(0), ['a cancel'], 'Escape stops the first drag found; the kinds after it are not asked');
  objects.reset();
  assert.deepEqual(log.splice(0), ['a reset', 'b reset'], 'every kind forgets its session');
  assert.equal(objects.reveal(topic('r'), 'n'), true);
  assert.deepEqual(log.splice(0), ['a reveal n', 'b reveal n'], 'every kind opens what hides the Node');
  assert.deepEqual([objects.edit('card'), objects.edit('node')], [true, false]);
  assert.deepEqual(objects.visibleSelection(topic('r'), ['hidden', 'board', 'x'], new Map()), ['board', 'x'], 'each kind in turn');
  const none = new SpaceObjects([kind('a', log)]);
  assert.deepEqual([none.ownsPress(null, false), none.alone('x'), none.cancelDrag(), none.reveal(topic('r'), 'x'), none.edit('x')], [false, false, false, false, false]);
  assert.deepEqual(none.visibleSelection(topic('r'), ['x'], new Map()), ['x']);
}

// A Node that two kinds draw inside (a card of a board and of the time levels): the one it was picked in keeps it selected and has its keys first.
{
  let picked = 'hidden';
  const objects = new SpaceObjects([
    kind('a', [], { visibleSelection: (_root, ids) => [...new Set(ids.map((id) => (id === 'hidden' ? 'board' : id)))], keyOn: () => 'edit' }),
    kind('b', [], { picks: (id) => id === picked, keyOn: (_id, key) => (key === 'Tab' ? 'stop' : undefined) }),
  ]);
  assert.deepEqual(objects.visibleSelection(topic('r'), ['x', 'hidden', 'board'], new Map()), ['x', 'hidden', 'board']);
  assert.deepEqual([objects.keyOn('hidden', 'Tab'), objects.keyOn('hidden', 'F2'), objects.keyOn('x', 'Tab')], ['stop', 'edit', 'edit'], 'a key it says nothing about goes to the others');
  picked = 'x';
  assert.deepEqual(objects.visibleSelection(topic('r'), ['x', 'hidden'], new Map()), ['x', 'board']);
}

// N7: menus and keys. The first kind with a menu at the point shows it (none: the map's own menu); a Node is left out
// of cut, copy, duplicate and paste when any kind keeps it out; the first kind that draws a Node inside says what a key
// does; arrow navigation lands on what shows a Node, each kind in turn.
{
  const log: string[] = [];
  const objects = new SpaceObjects([
    kind('a', log, {
      menuAt: (b) => (b?.id === 'a-card' ? [{ title: 'A card', cmd: { do: 'edit' } }] : null),
      keyOn: (id, key) => (id === 'a-card' ? (key === 'Enter' ? 'edit' : key.startsWith('Arrow') ? 'stop' : 'pass') : undefined),
      owners: (ids) => ids.map((id) => (id === 'a-card' ? 'a-board' : id)),
    }),
    kind('b', log, {
      menuAt: (b) => (b ? [{ title: `B ${b.id}`, cmd: { do: 'edit' } }] : null),
      staysOut: (id) => id === 'b-box',
      owners: (ids) => [...new Set(ids)],
    }),
    kind('c', log),
  ]);
  const titles = (m: ReturnType<SpaceObjects['menuAt']>): string[] | null => m?.map((e) => (typeof e === 'string' ? e : e.title)) ?? null;
  assert.deepEqual(titles(objects.menuAt(box('a-card'), 0, 0)), ['A card'], 'the first kind with a menu there');
  assert.deepEqual(titles(objects.menuAt(box('node'), 0, 0)), ['B node'], 'a kind without a menu there lets the next one answer');
  assert.equal(objects.menuAt(null, 0, 0), null, 'on blank space no kind has one: the map\'s menu shows');
  assert.deepEqual(objects.leaveOut(['x', 'b-box', 'y']), ['x', 'y']);
  assert.deepEqual(['Enter', 'ArrowUp', 'a'].map((k) => objects.keyOn('a-card', k)), ['edit', 'stop', 'pass']);
  assert.equal(objects.keyOn('node', 'Enter'), undefined, 'a Node no kind draws inside keeps the map\'s keys');
  assert.deepEqual(objects.owners(['a-card', 'x', 'a-board']), ['a-board', 'x'], 'each kind in turn');
  const none = new SpaceObjects([kind('a', log)]);
  assert.deepEqual([none.menuAt(box('x'), 0, 0), none.leaveOut(['x']), none.keyOn('x', 'Enter'), none.owners(['x'])], [null, ['x'], undefined, ['x']]);
}

// S5: commands and the phone's ⋮ menu. The first kind that takes a command runs it and the kinds after it never hear
// it; a command no kind takes is the map's (false). The first kind with its own ⋮ list for a Node shows it.
{
  const log: string[] = [];
  const objects = new SpaceObjects([
    kind('a', log, {
      run: (c) => { log.push(`a ${c.do}`); return c.do === 'toggle-kanban'; },
      moreMenu: (id) => (id === 'pic' ? [{ title: 'Crop', cmd: { do: 'file', key: 'crop', id } }] : null),
    }),
    kind('b', log, {
      run: (c) => { log.push(`b ${c.do}`); return c.do === 'toggle-kanban' || c.do === 'sprint-end'; },
      moreMenu: (id, multi) => (multi ? [{ title: `B ${id}`, cmd: { do: 'edit' } }] : null),
    }),
    kind('c', log),
  ]);
  assert.equal(objects.run({ do: 'toggle-kanban', id: 'x' }), true);
  assert.equal(objects.run({ do: 'sprint-end', id: 'x' }), true);
  assert.equal(objects.run({ do: 'cut' }), false, 'a command no kind takes is the map\'s');
  assert.deepEqual(log, ['a toggle-kanban', 'a sprint-end', 'b sprint-end', 'a cut', 'b cut'], 'the first kind that takes it is the last asked');
  const titles = (m: ReturnType<SpaceObjects['moreMenu']>): string[] | null => m?.map((e) => (typeof e === 'string' ? e : e.title)) ?? null;
  assert.deepEqual(titles(objects.moreMenu('pic', true)), ['Crop'], 'the first kind with its own list');
  assert.deepEqual(titles(objects.moreMenu('node', true)), ['B node']);
  assert.equal(objects.moreMenu('node', false), null, 'no kind has a list: the map\'s ⋮ menu');
}

// B1 (docs/design/planner-levels.md): an object that is worked in has the keys, says where text is typed in it, and hears
// that it is on the page again, to put back what the move lost.
{
  const log: string[] = [];
  const at = { x: 1, y: 2 } as DOMRect;
  let inside = false;
  const objects = new SpaceObjects([
    kind('a', log, { placed: (only) => { log.push(`a placed ${only}`); } }),
    kind('b', log, { hasKeys: () => inside, typedAt: () => (inside ? at : null), placed: (only) => { log.push(`b placed ${only}`); } }),
  ]);
  assert.deepEqual([objects.hasKeys(), objects.typedAt()], [false, null], 'the keys are the map\'s');
  inside = true;
  assert.deepEqual([objects.hasKeys(), objects.typedAt()], [true, at]);
  objects.placed('n');
  objects.placed();
  assert.deepEqual(log, ['a placed n', 'b placed n', 'a placed undefined', 'b placed undefined'], 'every kind is told');
}

// K3: Nodes dragged onto an object. Every kind that takes Nodes is asked (so the ones not under the pointer take their
// marks away), the first answer wins, the drop goes to the kind that answered.
{
  const log: string[] = [];
  const taker = (name: string, at: (x: number) => object | null | undefined): SpaceObject => kind(name, log, {
    dropAt: (ids, x) => { log.push(`${name} at ${ids.join('+')} ${x}`); return at(x); },
    endDrop: () => { log.push(`${name} end`); },
    dropIn: (ids, to) => { log.push(`${name} in ${ids.join('+')} ${JSON.stringify(to)}`); },
  });
  const objects = new SpaceObjects([
    taker('a', (x) => (x === 1 ? { cell: 'a1' } : x === 2 ? null : undefined)),
    kind('plain', log),
    taker('b', (x) => (x === 1 || x === 3 ? { cell: 'b' } : undefined)),
  ]);
  const into = objects.dropAt(['n', 'm'], 1, 0);
  assert.deepEqual(log.splice(0), ['a at n+m 1', 'b at n+m 1'], 'every kind that takes Nodes is asked');
  assert.equal(into?.object.kind, 'a', 'the first answer wins');
  assert.equal(objects.dropAt(['n'], 2, 0), null, 'over an object that does not take them there');
  assert.equal(objects.dropAt(['n'], 3, 0)?.object.kind, 'b');
  assert.equal(objects.dropAt(['n'], 9, 0), undefined, 'over no object: the map\'s own rules');
  log.length = 0;
  objects.endDrop();
  assert.deepEqual(log.splice(0), ['a end', 'b end']);
  objects.dropIn(['n', 'm'], into!);
  assert.deepEqual(log.splice(0), ['a in n+m {"cell":"a1"}'], 'only the kind that answered writes the drop');
  assert.equal(new SpaceObjects([kind('plain', log)]).dropAt(['n'], 1, 0), undefined, 'no kind takes Nodes');
}

// Free pictures (F2): a drag of pictures only asks pictureDropAt, in the same way; the drop goes to the kind that answered.
{
  const log: string[] = [];
  const taker = (name: string, at: (x: number) => object | null | undefined): SpaceObject => kind(name, log, {
    pictureDropAt: (ids, x) => { log.push(`${name} pictures ${ids.join('+')} ${x}`); return at(x); },
    endDrop: () => { log.push(`${name} end`); },
    pictureDropIn: (ids, to) => { log.push(`${name} pin ${ids.join('+')} ${JSON.stringify(to)}`); },
  });
  const objects = new SpaceObjects([taker('a', (x) => (x === 1 ? { line: 2 } : x === 2 ? null : undefined)), kind('plain', log), taker('b', (x) => (x === 3 ? { line: 0 } : undefined))]);
  const into = objects.pictureDropAt(['p', 'q'], 1, 0);
  assert.deepEqual(log.splice(0), ['a pictures p+q 1', 'b pictures p+q 1'], 'every kind that takes pictures is asked');
  assert.equal(objects.pictureDropAt(['p'], 2, 0), null);
  assert.equal(objects.pictureDropAt(['p'], 3, 0)?.object.kind, 'b');
  assert.equal(objects.pictureDropAt(['p'], 9, 0), undefined);
  log.length = 0;
  objects.pictureDropIn(['p', 'q'], into!);
  assert.deepEqual(log, ['a pin p+q {"line":2}']);
  assert.equal(new SpaceObjects([kind('plain', [])]).pictureDropAt(['p'], 1, 0), undefined, 'no kind takes pictures');
}

// The note box takes free pictures between its lines (F2): the line it would go on, and one undo step to write it.
{
  const text = 'Hello\nthere\nfriend';
  const note = { ...box('n', { noteLines: ['x'], noteText: text, x: 100, y: 200, w: 120, h: 3 * 18 + 2 * NOTE.padY }) };
  const marks: ({ x: number; y: number; w: number } | null)[] = [];
  const topics: RawTopic[] = [{ id: 'n', title: 'Hello', [NOTE_FLAG]: true, notes: { plain: { content: 'there\nfriend' } }, position: { x: 0, y: 0 } }, { id: 'p', title: '![[a.png|10x10]]', position: { x: 5, y: 5 }, [FILE_KEY]: {} }];
  const doc = { entries: {}, sheets: [{ id: 's', rootTopic: { id: 'root', title: 'R', children: { attached: [], detached: topics } } }] } as unknown as XmindDoc;
  let changes = 0;
  const surface = {
    drawNote: () => {}, content: () => ({} as SVGElement), editing: (): string | undefined => undefined, selectedIds: () => [], hovered: () => null, gripShown: () => false,
    mobile: () => false, scale: () => 1, pageTyping: () => false, progress: () => null,
  };
  let point: { box: Box; y: number } | null = { box: note, y: 20 };
  const notes = new NoteBoxes(surface, {
    host: { doc, change: (edit: () => string | null) => { changes++; edit(); return true; }, movedText: (t: string) => t },
    noteAt: () => point,
    spans: () => [{ line: 0, y: 0, h: 18 }, { line: 1, y: 18, h: 18 }, { line: 2, y: 36, h: 18 }],
    mark: (at) => { marks.push(at); },
  });
  const drop = notes.pictureDropAt(['p'], 0, 0) as { note: string; line: number };
  assert.deepEqual(drop, { note: 'n', line: 1 }, 'the gap nearest the point');
  assert.deepEqual(marks.pop(), { x: 100, y: 200 + NOTE.padY + 18, w: 120 }, 'the line shows there');
  point = { box: note, y: 500 };
  assert.equal((notes.pictureDropAt(['p'], 0, 0) as { line: number }).line, 3, 'below the text: at the end');
  point = null;
  assert.equal(notes.pictureDropAt(['p'], 0, 0), undefined, 'over no note');
  assert.equal(marks.pop(), null, 'and the line goes');
  notes.pictureDropIn(['p'], drop);
  assert.equal(changes, 1, 'one undo step');
  assert.equal(topics.length, 1, 'the picture Node is gone');
  assert.equal(topics[0].title + '|' + (topics[0].notes as { plain: { content: string } }).plain.content, 'Hello|![[a.png|10x10]]\nthere\nfriend');
  // A note typed in takes none from here; one with no surface asks nothing.
  const typing = new NoteBoxes({ ...surface, editing: () => 'n' }, { host: { doc, change: () => false, movedText: (t: string) => t }, noteAt: () => ({ box: note, y: 0 }), spans: () => [], mark: () => {} });
  assert.equal(typing.pictureDropAt(['p'], 0, 0), null);
  assert.equal(new NoteBoxes(surface).pictureDropAt(['p'], 0, 0), undefined);
  // A cropped picture cannot go into a note: over a note it only moves (null), elsewhere it is like any picture (undefined),
  // so it may be let go on a Node (F3).
  topics.push({ id: 'c', title: '![[a.png|10x10]]', position: { x: 5, y: 5 }, [FILE_KEY]: { crop: { l: 0.2, t: 0, r: 0, b: 0 } } });
  point = { box: note, y: 20 };
  assert.equal(notes.pictureDropAt(['c'], 0, 0), null, 'over a note: refused');
  point = null;
  assert.equal(notes.pictureDropAt(['c'], 0, 0), undefined, 'not over a note: the map\'s own rules');
}

// The note box: what it is told about its surroundings becomes its look.
{
  const looks: NoteLook[] = [];
  const surface = {
    drawNote: (_g: SVGGElement, _r: SVGRectElement, _b: Box, look: NoteLook) => { looks.push(look); },
    content: () => ({ tag: 'content' } as unknown as SVGElement),
    editing: (): string | undefined => undefined,
    selectedIds: () => ['n'],
    hovered: () => 'n',
    gripShown: () => true,
    mobile: () => true,
    scale: () => 2,
    pageTyping: () => false,
    progress: () => ({ done: 1, total: 2 }),
  };
  const notes = new NoteBoxes(surface);
  assert.equal(notes.draws(box('n', { noteLines: ['x'] })), true);
  assert.equal(notes.draws(box('t')), false, 'a Node is no note box');
  notes.draw(g, rect, box('n', { noteLines: ['x'] }), true);
  const look = looks.pop()!;
  assert.deepEqual([look.selected, look.hovered, look.editing, look.grip, look.handle, look.scale, look.mobile, look.progress],
    [true, true, false, true, true, 2, true, { done: 1, total: 2 }]);
  assert.ok(look.content, 'its formatted text');
  new NoteBoxes({ ...surface, editing: () => 'n' }).draw(g, rect, box('n', { noteLines: ['x'] }), true);
  const editing = looks.pop()!;
  assert.deepEqual([editing.editing, editing.content, editing.handle], [true, undefined, false], 'the editor shows the text; no handle while typed in');
  new NoteBoxes({ ...surface, selectedIds: () => ['n', 'm'] }).draw(g, rect, box('n', { noteLines: ['x'] }), true);
  assert.equal(looks.pop()!.handle, false, 'the width handle is for a lone selected note');
}

// ---------------------------------------------------------------- the rules
{
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const files = sources('src').map((p) => p.split('\\').join('/'));
  assert.ok(files.length > 100, 'the sources were found');
  // Comments may say anything.
  const code = (p: string): string => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  // K1: the kinds are the classes that implement SpaceObject, each registered by the real field that makes a Node that kind.
  const fields: Record<string, { file: string; constant: string; value: string }> = {
    LocalBoards: { file: 'src/mapview/localboards.ts', constant: 'KANBAN_KEY', value: KANBAN_KEY },
    Gantts: { file: 'src/mapview/gantts.ts', constant: 'GANTT_KEY', value: GANTT_KEY },
    SprintBoxes: { file: 'src/mapview/sprintboxes.ts', constant: 'SPRINT_BOX_KEY', value: SPRINT_BOX_KEY },
    DaywheelBoxes: { file: 'src/mapview/daywheelbox.ts', constant: 'DAYWHEEL_BOX_KEY', value: DAYWHEEL_BOX_KEY },
    NoteBoxes: { file: 'src/space/objects/notes.ts', constant: 'NOTE_FLAG', value: NOTE_FLAG },
    FreeFiles: { file: 'src/space/objects/files.ts', constant: 'FILE_KEY', value: FILE_KEY },
  };
  const kinds = files.flatMap((p) => [...code(p).matchAll(/\bclass\s+(\w+)(?:<[^>]*>)?\s+implements\s+SpaceObject\b/g)].map((m) => ({ name: m[1], file: p })));
  assert.deepEqual(kinds.map((k) => k.name).sort(), Object.keys(fields).sort(), 'the kinds of space object (a new one gets a line here)');
  for (const k of kinds) {
    const f = fields[k.name];
    assert.equal(k.file, f.file);
    assert.match(code(k.file), new RegExp(`readonly field = ${f.constant};`), `${k.name} is registered by ${f.constant}`);
    assert.match(code(k.file), /readonly placement = '(?:in-place|floating)';/, `${k.name} says where it sits (K2)`);
  }
  assert.equal(new Set(Object.values(fields).map((f) => f.value)).size, 6, 'one field per kind');

  // The map screen (src/mapscreen.ts; src/view.ts is only Obsidian's shell around it, S5) registers every kind once, in
  // one registry (src/screen/objects.ts), and asks the registry, not a kind, what every kind is asked.
  const view = code('src/mapscreen.ts');
  const parts = files.filter((p) => p.startsWith('src/screen/')).map(code).join('\n'); // the parts of the screen
  const made = files.filter((p) => /\bnew SpaceObjects\(/.test(code(p)));
  assert.deepEqual(made, ['src/screen/objects.ts'], 'one registry, made by the map screen\'s part for the space objects');
  const maker = code('src/screen/objects.ts');
  const list = maker.slice(maker.indexOf('new SpaceObjects(['), maker.indexOf(']);', maker.indexOf('new SpaceObjects([')));
  assert.ok(list.length > 0);
  for (const k of kinds) {
    const field = maker.match(new RegExp(`readonly (\\w+) = new ${k.name}\\(`))?.[1];
    assert.ok(list.includes(`new ${k.name}(`) || (field !== undefined && list.includes(`this.${field},`)), `${k.name} is registered in the screen's SpaceObjects`);
  }
  assert.ok(!/\b(?:localBoards|gantts|sprintBoxes|daywheelBoxes|freeFiles)\.(?:panels|placed|hasKeys|typedAt|draws?|reset|cancelDrag|visibleSelection|reveal|edit|dropAt|endDrop|dropIn|ownsPress|owns|alone|menuAt|staysOut|keyOn|owners|shows|cardAt|laneAt|boxOfCard|run|moreMenu|toggle|startCrop|resetSize|targetOf|canCrop|resizable)\(/.test(view + parts),
    'src/mapscreen.ts or src/screen/ asks a kind what the registry answers for all of them');
  assert.ok(!/\b(?:localBoards|gantts|sprintBoxes|daywheelBoxes|freeFiles)\.(?:panels|placed|hasKeys|typedAt|draws?|run|moreMenu|menuAt|keyOn)\(|\bnew (?:LocalBoards|Gantts|SprintBoxes|FreeFiles|SpaceObjects)\(/.test(code('src/view.ts')), 'src/view.ts is the shell only: no kind and no registry');
  // N7: the right-click menu builds no kind's menu itself (each kind builds its own, objects.menuAt).
  const menus = code('src/screen/menus.ts');
  const menuStart = menus.indexOf('  onMap(e: MouseEvent)'), menuEnd = menus.indexOf('\n  }\n', menuStart);
  assert.ok(menuStart >= 0 && menuEnd > menuStart, 'the right-click menu is found in src/screen/menus.ts');
  assert.ok(!/\b(?:sprintCardMenu|laneMenu|cardMenu|ganttRowMenu|pictureMenu)\(/.test(menus.slice(menuStart, menuEnd)),
    'src/screen/menus.ts builds an object\'s menu in the right-click menu: the kind builds it (menuAt)');
  // S5: a kind's own commands are the kind's (objects.run): the screen's command switch names none of them, and the
  // phone's ⋮ menu builds no kind's list (objects.moreMenu).
  const commands = code('src/screen/commands.ts');
  const runStart = commands.indexOf('  run(c: Command)'), runEnd = commands.indexOf('\n  }\n', runStart);
  assert.ok(runStart >= 0 && runEnd > runStart, 'the command switch is found in src/screen/commands.ts');
  const run = commands.slice(runStart, runEnd);
  assert.ok(run.includes('this.s.objects.run(c)'), 'the screen offers every command to the space objects first');
  for (const own of ['toggle-kanban', 'toggle-gantt', 'split-lines', 'sprint-show', 'sprint-end', 'daywheel-new', 'file']) {
    assert.ok(!run.includes(`case '${own}'`), `src/screen/commands.ts runs the space object command '${own}' itself: the kind runs it (SpaceObject.run)`);
  }
  assert.ok(!/\b(?:pictureMoreMenu|pictureMenu)\(/.test(view + parts), 'src/mapscreen.ts or src/screen/ builds a free picture\'s menu: FreeFiles builds it (moreMenu, menuAt)');

  // The drawing, the pointers, the editing and the Node drag never ask which kind a Node is (the note box's own input
  // rules, read from its box's noteLines, stay where they are).
  const KIND = /\b(?:isSprintBox|isDaywheelBox|daywheelBoxes|DaywheelBoxes|DAYWHEEL_BOX_KEY|formaDaywheel|inBoard|inSprintBox|drawPanel|localBoards|sprintBoxes|LocalBoards|SprintBoxes|gantts|Gantts|GANTT_KEY|formaGantt|KANBAN_KEY|SPRINT_BOX_KEY|formaKanban|formaSprintBox)\b|data-local-board|data-local-gantt|data-sprint-box|data-daywheel-box|\.dropCell\(/;
  for (const p of ['src/space/render.ts', 'src/space/gestures.ts', 'src/space/editing.ts', 'src/space/nodedrag.ts', 'src/space/objects/registry.ts', 'src/space/objects/object.ts']) {
    assert.ok(!KIND.test(code(p)), `${p} names a kind of space object (${code(p).match(KIND)?.[0]}): ask src/space/objects/registry.ts`);
  }
}

// F3: a free picture is measured at its corner and lands free; a picture child (a Node under a Node that is only a
// picture) is measured as a leaf in the tree, moves like any Node, and a card of another file never becomes a child.
{
  const doc = { entries: {}, sheets: [{ id: 's', rootTopic: { id: 'root', title: 'R', children: {
    attached: [{ id: 'n', title: 'N', children: { attached: [{ id: 'kid', title: '![[a.png|120x60]]', formaFile: {} }, { id: 'words', title: 'plain', formaFile: {} }] } }],
    detached: [
      { id: 'free', title: '![[b.png|80x40]]', position: { x: 1, y: 2 }, formaFile: {} },
      { id: 'card', title: '![[c.pdf]]', position: { x: 3, y: 4 }, formaFile: {} },
      { id: 'under', title: 'F', position: { x: 5, y: 6 }, children: { attached: [{ id: 'deep', title: '![[d.png|30x30]]', formaFile: {} }] } },
    ],
  } } }] } as unknown as XmindDoc;
  const files = new FreeFiles({ host: { doc }, pictures: { natural: () => null, url: () => null } } as unknown as FreeFileSurface);
  const p = files.panels()!;
  const at = (id: string): ReturnType<BranchPanels['measure']> => p.measure({ id } as RawTopic);
  assert.deepEqual([at('kid')?.w, at('kid')?.h, at('kid')?.leaf], [120, 60, true], 'a picture child is a leaf of its size');
  assert.equal(at('words'), undefined, 'a title that is not a picture is a plain Node');
  assert.deepEqual([at('free')?.w, at('free')?.leaf], [80, undefined], 'a free picture is not a leaf');
  assert.equal(at('deep')?.leaf, true, 'a picture under a floating Node too');
  assert.deepEqual(['kid', 'free', 'card', 'n'].map((id) => files.landsFree(id)), [false, true, true, false], 'only floating files land free');
  assert.deepEqual(['kid', 'free', 'card', 'n'].map((id) => files.canBeChild(id)), [false, true, false, false], 'only a floating picture becomes a child');
  assert.equal(files.has('kid'), true);
}

console.log('space objects ok');
