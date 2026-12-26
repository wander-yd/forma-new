// The steps of a Pitch (src/pitch/steps.ts, docs/design/pitch-mode.md sections 3 to 5): the example of the design with its
// numbers of steps, each rule, and random spaces: every thing comes exactly once, in order, large enough to read, and the
// map is never changed. The sizes are the real layout's, with words measured by their number of letters.

import assert from 'node:assert/strict';
import { type PitchInput, type PitchScreen, type PitchStep, deskScreen, phoneScreen, pitchInto, pitchSteps, samePlace, stepOf, stepUp } from './steps';
import { type Box, layoutTree } from '../layout';
import { type RawTopic, attached, childrenIn, detachedOf, indexTopics, isFolded, summariesOf, CHILD_LISTS } from '../xmind';
import { FLOATING_ID, floatKind } from '../floating';
import { type Area, frameSpecs, framesIn } from '../treeframes';
import { type FramesNow, foldedAway, heldBy, isFreeFrame, layFrames, savedArea } from '../frame';
import { NO_LOOK, hideView } from '../space/hide';
import { isInPlaceView } from '../board/display';
import { inReading } from '../spans';
import { font } from '../space/font';
import { hasFileKey } from '../filekey';

type Json = Record<string, unknown>;
const N = (title: string, ...kids: RawTopic[]): RawTopic => ({ id: title, title, ...(kids.length > 0 ? { children: { attached: kids } } : {}) });
const fold = (t: RawTopic): RawTopic => ({ ...t, branch: 'folded' });
const at = (t: RawTopic, x: number, y: number): RawTopic => ({ ...t, position: { x, y } });
const board = (t: RawTopic): RawTopic => ({ ...t, formaKanban: { open: true } });
const note = (id: string, lines: number): RawTopic => ({ id, title: id, formaNote: true, lines });
const frame = (id: string, a: Area, more: Json = {}): RawTopic => ({ id, title: id, position: { x: a.x, y: a.y }, formaFrame: { width: a.w, height: a.h, ...more } });
const space = (kids: RawTopic[], loose: RawTopic[] = []): RawTopic => ({ id: 'root', title: 'Two weeks in Japan', children: { attached: kids, detached: loose } });
const page = (loose: RawTopic[]): RawTopic => ({ ...space([], loose), formaPage: { created: '2026-12-26T10:00:00.000Z' } });
const names = (n: number, of = 'n'): RawTopic[] => Array.from({ length: n }, (_, i) => N(`${of}${i}`));

const width = (s: string, size: number): number => s.length * size * 0.52;
/** A board is 774 x 300 (its Node says otherwise: [size]); a picture 300 x 200. */
const layout = (root: RawTopic, view: RawTopic): Box[] => layoutTree(view, (text, depth) => { const f = font(depth); return { w: width(text, f.size) + 2 * f.padX, h: f.size * 1.4 + 2 * f.padY }; },
  (text) => ({ w: 260, h: Number(/\d+/.exec(text)?.[0] ?? 1) * 18 + 12, lines: [text] }),
  { right: null, measure: (t) => (hasFileKey(t) ? { w: 300, h: 200, leaf: true } : isInPlaceView(root, t) || ['view', 'sprint', 'daywheel'].includes(floatKind(t)) ? { w: 774, h: 300, ...(t.size as Json | undefined) } : undefined) },
  undefined, frameSpecs(view, (s) => width(s, 12)));
const lay = (root: RawTopic, view: RawTopic): { boxes: Box[]; now: FramesNow; laid: ReturnType<typeof framesIn> } => {
  const boxes = layout(root, view), laid = framesIn(frameSpecs(view, (s) => width(s, 12)), boxes, true), held = heldBy(view);
  const now = layFrames(detachedOf(view).flatMap((t, i) => (isFreeFrame(t) ? [{ id: t.id, at: savedArea(t, i), holds: held.get(t.id) }] : [])), boxes.filter((b) => b.floating && !b.parentId).map((b) => ({ id: b.id, own: b, at: laid.reach.get(b.id) ?? b })), null);
  return { boxes, now, laid };
};

/** What the screen gives, for the space [root]; and that each view can be laid out with all it is to show in it. */
function given(root: RawTopic, screen: PitchScreen, more: Partial<PitchInput> = {}): PitchInput {
  const { boxes, now, laid } = lay(root, root);
  return {
    root, screen,
    size: (view, ids) => {
      const want = new Set(ids), one = lay(root, view), found: Area[] = one.boxes.filter((b) => want.has(b.id)).map((b) => (b.folded && b.hiddenChildren > 0 ? { x: b.side > 0 ? b.x : b.x - 28, y: b.y, w: b.w + 28, h: b.h } : b));
      for (const [id, a] of one.now.drawn) if (want.has(id)) found.push(a);
      assert.equal(found.length, want.size, `the view has all of ${ids.join(' ')}`);
      for (const f of one.laid.frames) if (f.pieces.every((p) => p.ids.every((id) => want.has(id)))) found.push(...f.pieces);
      const x = Math.min(...found.map((a) => a.x)), y = Math.min(...found.map((a) => a.y));
      return { w: Math.max(...found.map((a) => a.x + a.w)) - x, h: Math.max(...found.map((a) => a.y + a.h)) - y };
    },
    area: (id) => now.drawn.get(id) ?? laid.reach.get(id) ?? boxes.find((b) => b.id === id),
    home: (id) => now.things.get(id)?.home,
    ...more,
  };
}
const DESK = deskScreen(1280, 720), PHONE = phoneScreen(390, 750), WALL: PitchScreen = { w: 1e6, h: 1e6, least: 13, bold: 13, most: 13 };
const steps = (root: RawTopic, more: Partial<PitchInput> = {}, screen = DESK): PitchStep[] => pitchSteps(given(root, screen, more));
/** A step in short: what it is about, and what comes in it. */
const short = (s: PitchStep): string => `${s.at}: ${s.items.map((i) => i.join(' ')).join(' | ')}`;
const about = (list: readonly PitchStep[]): string[] => list.map((s) => s.at);

// ---------------------------------------------------------------- the example of the design
{
  const japan = space([
    N('Before you go', N('Papers', N('Passport'), N('Insurance'), N('Train pass')), N('Money', N('Cash for small shops'), N('One card without fees')), N('Packing', N('Rain jacket'), N('Power plug'), N('Good shoes'))),
    N('Tokyo', N('Old town', N('Asakusa early'), N('Boat to Odaiba')), N('Museums', N('Ueno park'), N('Book teamLab ahead')), N('Food in Tokyo', N('Ramen in Shinjuku'), N('Fish market breakfast'))),
    N('Kyoto', N('Temples', N('Fushimi Inari at 7:00'), N('Kinkaku-ji'), N('Ryoan-ji garden')), N('Walks', N('Philosopher\'s Path'), N('Arashiyama bamboo'), N('Gion at night')), N('Food in Kyoto', N('Nishiki market'), N('Tofu lunch')), N('Day trip to Nara', N('Deer park'), N('Todai-ji'))),
    N('Osaka', N('Dotonbori', N('Street food evening')), N('Castle'), N('Day trip to Kobe')),
    N('What I would do again', N('Fewer cities, more days'), N('Send luggage ahead'), N('Start early, rest at noon')),
  ]);
  const desk = steps(japan);
  assert.deepEqual(about(desk), ['root', 'Before you go', 'Tokyo', 'Kyoto', 'Osaka', 'What I would do again']);
  assert.equal(desk.reduce((n, s) => n + s.items.length, 0), 21, 'one by one it takes 21 presses');
  assert.deepEqual(desk[0].stops.map((s) => [s.kind, s.count]), [['later', 11], ['later', 9], ['later', 14], ['later', 4], ['later', 3]]);
  assert.deepEqual([desk[3].path, desk[3].head, desk[3].stops], [['root', 'Kyoto'], ['Kyoto'], []]);
  const phone = steps(japan, { right: true }, PHONE);
  assert.equal(phone.length, 17);
  assert.deepEqual(about(phone).slice(9, 14), ['Kyoto', 'Temples', 'Walks', 'Food in Kyoto', 'Day trip to Nara']);
  assert.deepEqual(phone[10].path, ['root', 'Kyoto', 'Temples']);
  assert.ok(layout(japan, phone[0].view).every((b) => b.side === 1), 'a phone has every main branch on the right');
  assert.ok(phone.slice(1, 16).every((s) => s.scale * 13 >= 15 - 1e-9) && desk.every((s) => s.scale * 16 >= 18));
  // Up, a link, and the same place after something changed.
  assert.deepEqual([stepUp(phone, 10), stepUp(phone, 9), stepUp(phone, 0)], [9, 0, -1]);
  assert.deepEqual([stepOf(desk, 'Gion at night'), stepOf(phone, 'Gion at night'), stepOf(desk, 'Kyoto'), stepOf(desk, 'nowhere')], [3, 11, 3, -1]);
  assert.equal(samePlace(desk, phone[11]), 3, 'Walks has no step of its own on a computer: the one it is in');
  const less = space(attached(japan).map((t) => (t.id === 'Kyoto' ? N('Kyoto', ...attached(t).slice(2)) : t)));
  assert.equal(about(steps(less, { right: true }, PHONE))[samePlace(steps(less, { right: true }, PHONE), phone[11])], 'Kyoto', 'deleted: the Node above it');
  assert.equal(samePlace([], phone[3]), -1);
  // One branch: the path begins with it.
  const kyoto = steps(japan, { from: 'Kyoto', right: true }, PHONE);
  assert.deepEqual([about(kyoto), kyoto[2].path], [['Kyoto', 'Temples', 'Walks', 'Food in Kyoto', 'Day trip to Nara'], ['Kyoto', 'Walks']]);
  assert.deepEqual(steps(japan, { from: 'nowhere' }), []);
}

// ---------------------------------------------------------------- a mind map
// Main branches with nothing under them have been seen; a map with only those is one step.
assert.deepEqual(steps(space([N('a'), N('b', N('c')), N('d')])).map(short), ['root: a | b | d', 'b: c']);
assert.deepEqual(steps(space([N('a'), N('b')])).map(short), ['root: a | b']);
assert.deepEqual(steps(space([])).map(short), ['root: ']);

// Folded: how many are in it, no step; opened by a click with the way to it, or because it is what is pitched.
{
  const root = space([N('a', N('a1')), fold(N('b', N('b1', N('b2')), fold(N('b3', N('b4'))))), N('c', N('c1'), fold(N('c2', N('c3'))))]);
  const all = steps(root);
  assert.deepEqual(all.map(short), ['root: a | b | c', 'a: a1', 'c: c1 | c2']);
  assert.deepEqual([all[0].stops[1], all[2].stops], [{ id: 'b', kind: 'fold', count: 4 }, [{ id: 'c2', kind: 'fold', count: 1 }]]);
  const b = pitchInto(given(root, DESK), ['b']);
  assert.deepEqual([b.map(short), b[0].path, b[0].stops], [['b: b1 b2 | b3'], ['root', 'b'], [{ id: 'b3', kind: 'fold', count: 1 }]]);
  assert.deepEqual(pitchInto(given(root, DESK), ['b', 'b3']).map((s) => [short(s), s.path.join()]), [['b3: b4', 'root,b,b3']]);
  assert.deepEqual(steps(root, { from: 'b' }).map(short), ['b: b1 b2 | b3']);
  assert.deepEqual(steps(fold(root)).map(short), all.map(short), 'the space itself is pitched, whether its central Node is folded or not');
  assert.deepEqual(pitchInto(given(root, DESK), []), []);
}
// A door is a stop too; what hangs under it in this file is there as usual.
assert.deepEqual(steps(space([N('a', { ...N('to', N('x')), formaDoor: { file: 'RA.forma', id: 'r' } })]))[1].stops, [{ id: 'to', kind: 'door', count: null }]);

assert.deepEqual(steps(space([N('a', { ...N('to', N('x', N('y')), N('z', N('v'))), formaDoor: { file: 'RA.forma', id: 'r' } })]), {}, { ...DESK, h: 60 }).find((s) => s.at === 'a')!.stops,
  [{ id: 'to', kind: 'door', count: null }, { id: 'to', kind: 'later', count: 4 }], 'also while it is folded for the step before its own');

// Too much for one screen: parts with the Node above in each; and no steps that make nothing larger.
{
  const many = steps(space(names(100)), { from: 'root' });
  assert.ok(many.length > 1 && many.every((s) => s.at === 'root' && s.head[0] === 'root' && s.scale * 16 >= 18));
  assert.deepEqual(many.flatMap((s) => s.items.flat()), names(100).map((t) => t.id));
  assert.deepEqual(many.map((s) => s.turn), many.map((_, i) => i));
  const nearly = space([N('pppppp', N('kkkkkkkk', N('x'.repeat(15))), N('kk', N('y')))]);
  assert.deepEqual(about(steps(nearly, { from: 'pppppp' }, PHONE)), ['pppppp', 'kkkkkkkk', 'kk'], 'only a little too small is too small when the level below comes out larger');
  const wide = 'w'.repeat(400);
  const some = steps({ ...space(names(100)), extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '1' }] }] });
  assert.ok(layoutTree(some[0].view, () => ({ w: 60, h: 30 })).filter((b) => b.side === 1).length > 2, 'one branch right of the central Node and 99 left of it was said of all of them');
  // On a phone long titles side by side with the Node above are a little small: still one step, not one for each.
  assert.equal(steps(space([N('What I would do again', N('Fewer cities, more days in each'), N('Send luggage ahead'), N('Start early'))]), { from: 'What I would do again' }, PHONE).length, 1);
  assert.deepEqual(steps(space([N('b', N(wide), N('c'))]), { from: 'b' }).map(short), [`b: ${wide}`, 'b: c'], 'one that is too wide does not make the others small');
  assert.deepEqual(steps(space([N(wide, N('c'), N('d'))]), { from: wide }).map(short), [`${wide}: c | d`], 'too wide itself: parts would be no larger');
  const long = steps(space([N(wide, N('c', N('e')), N('d'))]), { from: wide }).map(short);
  assert.deepEqual(long, [`${wide}: c | d`, 'c: e'], 'but what is under it can be read by itself');
}

// Boards: only the Node on the branch, then a step of its own; also right under the central Node. Columns, then screens down.
{
  const root = space([N('a', N('a1'), board(N('k', N('task'))), N('a2')), board(N('m', N('x')))]);
  const all = steps(root);
  assert.deepEqual(all.map(short), ['root: a | m', 'a: a1 | k | a2', 'k: k', 'm: m']);
  assert.deepEqual([all[1].stops, all[2].path, all[2].part], [[{ id: 'k', kind: 'later', count: 1 }], ['root', 'a', 'k'], undefined]);
  const shown = (s: PitchStep, id: string): boolean => isInPlaceView(s.view, indexTopics(s.view).topics.get(id)!);
  assert.deepEqual([shown(all[0], 'm'), shown(all[1], 'k'), shown(all[2], 'k')], [false, false, true]);
  const big = space([{ ...board(N('k', N('task'))), size: { w: 1500, h: 900 } }]);
  const cut = steps(big, { from: 'k', columns: () => [0, 300, 600, 900, 1200] });
  assert.deepEqual([...new Set(cut.map((s) => `${s.part!.x}+${s.part!.w}`))], ['0+600', '600+600', '900+600'], 'the last screen is as full as the first');
  for (const s of cut) assert.ok(s.scale * 13 >= 18 - 1e-9);
  const down = cut.filter((s) => s.part!.x === 0).map((s) => s.part!);
  assert.ok(down.length > 1 && down[0].y === 0 && Math.abs(down[down.length - 1].y + down[down.length - 1].h - 900) < 1e-6);
  down.slice(1).forEach((w, i) => assert.ok(w.y < down[i].y + down[i].h - 20, 'a line cut at the edge is whole on the next screen'));
  assert.deepEqual(steps(space([{ ...board(N('k', N('task'))), size: { w: 3000, h: 300 } }]), { from: 'k' }).map((s) => s.part), [undefined], 'no columns to cut at, and no higher than the screen');
}

// Boundaries and summaries on a branch: a summary comes after what it is about, also of a file with only numbers; what one boundary is round comes together.
{
  const p: RawTopic = { ...N('p', N('a'), N('b'), N('c'), N('d', N('e'))), boundaries: [{ id: 'f', range: '(1,2)', title: 'Two' }], summaries: [{ id: 's', range: '(0,1)', topicId: 'sum' }] };
  p.children!.summary = [N('sum', N('s1'))];
  const root = space([p]);
  assert.deepEqual(steps(root).map(short), ['root: p', 'p: a | b | sum s1 | c | d e']);
  // (The bracket is about a and b, so c is in the boundary with b, and the summary's Node, standing between them, is not.)
  assert.deepEqual(steps(space([{ ...p, summaries: [{ id: 's', range: '(1,1)', topicId: 'sum' }] }])).map(short)[1], 'p: a | b sum s1 c | d e');
  assert.deepEqual(steps(root, { from: 'sum' }).map((s) => [short(s), s.path.join()]), [['sum: s1', 'sum']]);
  const two = steps(root, { from: 'f' });
  assert.deepEqual([two.map(short), two[0].head, two[0].path], [['f: b c'], [], ['f']]);
  // Cut in parts, what a boundary is round stays together, and a boundary round the Node itself is not there.
  const row: RawTopic = { ...N('r', ...names(24)), boundaries: [{ id: 'f', range: '(8,16)' }, { id: 'own', range: 'master' }] };
  const cut = steps(space([N('up', row)]), { from: 'r' });
  assert.ok(cut.some((s) => s.items.some((i) => i.join() === names(24).slice(8, 17).map((t) => t.id).join())), 'all nine in one step');
  assert.ok(cut.length > 1 && cut.every((s) => [...frameSpecs(s.view, () => 0).values()].flat().every((f) => f.ids[0] !== 'r')));
  assert.deepEqual(steps(space([N('up', row)]), { from: 'own' }, WALL).map((s) => [s.at, s.head.length, s.items.flat().length]), [['own', 0, 25]], 'pitched itself it is');
  // Hidden Nodes in front: the numbers in the file count them.
  const done = structuredClone(root);
  Object.assign(attached(attached(done)[0])[0], { formaTask: { status: 'done' } });
  const hid = hideView(done, done, { ...NO_LOOK, hideDone: true });
  assert.deepEqual(steps(done, { tree: hid.tree, gone: hid.behindFolds() }).map(short)[1], 'p: b sum s1 c | d e');
  // Small: first all of the boundary, then each in it.
  const large: RawTopic = { ...N('q', ...names(3, 'x').map((t) => N(t.id, ...names(9, t.id)))), boundaries: [{ id: 'g', range: '(0,1)' }] };
  const look = steps(space([large]), { from: 'g' });
  assert.deepEqual([about(look), look[0].glance, look[1].glance, look[1].path], [['g', 'x0', 'x1'], true, undefined, ['g', 'x0']]);
}
// What a fold hides that Hide Done would hide too is not in the count, nor in it when it is opened.
{
  const root = space([fold(N('a', { ...N('a1'), formaTask: { status: 'done' } }, { ...N('a2'), formaTask: { status: 'wip' } }))]);
  const hid = hideView(root, root, { ...NO_LOOK, hideDone: true }), look = { tree: hid.tree, gone: hid.behindFolds() };
  assert.deepEqual(steps(root, look)[0].stops, [{ id: 'a', kind: 'fold', count: 1 }]);
  assert.deepEqual(pitchInto(given(root, DESK, look), ['a']).map(short), ['a: a2']);
}

// ---------------------------------------------------------------- a page, and what floats
{
  const root = page([
    at(note('right 5', 5), 700, 105), at(note('left 5', 5), 160, 110), at(N('tree', N('t1'), N('t2')), 100, 400), at(note('low 5', 5), 700, 300),
    { ...at(N('sprint'), 0, 900), formaSprintBox: { id: 's' } }, { ...at(N('day'), 900, 900), formaDaywheel: {} },
    { ...at(N('![[a.png|300x200]]'), 300, 1200), formaFile: {} }, { ...at(N('view'), 0, 1500), formaView: { of: 'tree', as: 'kanban' } }, { ...at(N('lost'), 0, 1900), formaView: { of: 'nowhere', as: 'kanban' } },
  ]);
  const all = steps(root);
  assert.deepEqual(about(all), ['root', 'left 5', 'right 5', 'low 5', 'tree', '![[a.png|300x200]]', 'view'], 'rows from the top, each from the left (a few px higher does not make it first)');
  assert.deepEqual([all[1].path, short(all[4])], [['root', 'left 5'], 'tree: t1 | t2']);
  assert.deepEqual(about(steps(root, { from: 'sprint' })), ['sprint'], 'pitched itself it is shown');
  assert.deepEqual(about(steps(root, { from: FLOATING_ID })), about(all).slice(1));
  assert.deepEqual(steps(root, { from: FLOATING_ID })[0].path, [FLOATING_ID, 'left 5']);
  assert.deepEqual(about(steps(space([N('a', N('b'))], [at(N('f'), 0, 500)]))), ['root', 'a', 'f'], 'on a mind map what floats comes last');
}
// Beside something tall, what stands under one another stays so.
assert.deepEqual(about(steps(page([at(note('tall 40', 40), 200, 800), at(note('second 3', 3), 790, 700), at(note('first 3', 3), 800, 500)]), { from: FLOATING_ID })).filter((id) => id !== 'tall 40'), ['first 3', 'second 3']);
// A tall note fills the width, then goes down.
{
  const tall = steps(page([at(note('long 80', 80), 300, 900)]), { from: 'long 80' }, PHONE);
  assert.ok(tall.length > 1 && tall.every((s, i) => s.part!.w === 260 && s.turn === i && Math.abs(s.scale - 358 / 260) < 1e-9));
}
// Cut between its lines, when they are known: every line is whole on one screen, and none is left out.
{
  const lines = Array.from({ length: 80 }, (_, i) => 6 + i * 18), root = page([at(note('long 80', 80), 300, 900)]), high = 80 * 18 + 12;
  for (const breaks of [lines, lines.filter((_, i) => i % 3 === 0)]) {
    const parts = steps(root, { from: 'long 80', breaks: () => [...breaks].reverse() }, PHONE).map((s) => s.part!), room = PHONE.h * (260 / PHONE.w);
    assert.ok(parts.length > 1 && parts[0].y === 0 && parts.every((p) => p.h <= room + 1e-6 && p.h > room / 2));
    assert.ok(parts.slice(1).every((p) => breaks.includes(p.y)));
    parts.slice(1, -1).forEach((p, i) => assert.equal(p.y, parts[i].y + parts[i].h, 'the next one goes on where this one ends'));
    const end = parts[parts.length - 1], before = parts[parts.length - 2];
    assert.ok(Math.abs(end.y + end.h - high) < 1e-6 && end.y <= before.y + before.h && end.h > room - 18 * 3, 'the last one is full too');
  }
  // One thing higher than a screen in it: cut anywhere, with what is at the edge on both.
  const tall = steps(root, { from: 'long 80', breaks: () => lines.filter((y) => y < 300 || y > 1200) }, PHONE).map((s) => s.part!);
  tall.slice(1).forEach((p, i) => assert.ok(p.y <= tall[i].y + tall[i].h + 1e-6, 'nothing is left out'));
  assert.ok(Math.abs(tall[tall.length - 1].y + tall[tall.length - 1].h - high) < 1e-6);
  // The same with it at the top: the lines after it are cut between, as ever.
  const under = lines.filter((y) => y > 700), first = steps(root, { from: 'long 80', breaks: () => under }, PHONE).map((s) => s.part!), after = first.filter((p) => p.y > 700);
  assert.ok(first[0].y === 0 && after.length > 0 && after.slice(1).every((p) => under.includes(p.y)), JSON.stringify(first));
}
// Free frames: all in it together, or a look and then each; folded only its bar; a Sprint box in one stays out.
{
  const inside = [at(note('n 4', 4), 160, 100), at(N('t', N('t1'), fold(N('t2', N('t3')))), 330, 100), { ...at(N('s'), 100, 200), formaSprintBox: { id: 's' } }];
  const root = page([frame('f', { x: 10, y: 50, w: 600, h: 260 }), ...inside]);
  const all = steps(root);
  assert.deepEqual(all.map(short), ['root: ', 'f: f n 4 t t1 t2']);
  assert.deepEqual([all[1].stops, all[1].glance], [[{ id: 't2', kind: 'fold', count: 1 }], undefined]);
  const phone = steps(root, {}, PHONE);
  assert.deepEqual([about(phone), phone[1].glance, phone[2].path], [['root', 'f', 'n 4', 't'], true, ['root', 'f', 'n 4']]);
  assert.equal(stepOf(phone, 't1'), 3, 'where it can be read, not the look at all of it');
  const shut = page([frame('f', { x: 10, y: 50, w: 600, h: 260 }, { folded: ['n 4', 't', 's'] }), ...inside]);
  assert.deepEqual(steps(shut).map((s) => [short(s), s.stops[0]?.count]), [['root: ', undefined], ['f: f', 2]]);
  assert.deepEqual(pitchInto(given(shut, DESK), ['f']).map((s) => [short(s), s.path.join()]), [['f: f n 4 t t1 t2', 'root,f']]);
  assert.deepEqual(steps(shut, { from: 'f' }).map((s) => [short(s), s.path.join()]), [['f: f n 4 t t1 t2', 'f']]);
}

// ---------------------------------------------------------------- found in review
const failed: string[] = [];
const check = (what: string, f: () => void): void => { try { f(); } catch (e) { failed.push(`${what}: ${(e as Error).message.split('\n')[0]}`); } };
check('a floating board marked Reference is drawn as branches', () => {
  assert.deepEqual(steps(page([at({ ...board(N('ref', N('k1'), N('k2'))), formaTask: { kind: 'reference' } }, 300, 300)])).map(short), ['root: ', 'ref: k1 | k2']);
});
check('a very low window still gives steps, and ends', () => {
  const long = page([at(note('long 80', 80), 300, 900)]);
  for (const h of [0, 143, 144, 146, 160]) for (const screen of [deskScreen(1280, h), phoneScreen(20, h)]) {
    assert.ok(screen.w >= 100 && screen.h >= 100);
    const n = steps(long, {}, screen).length;
    assert.ok(n > 1 && n < 60, `${n} steps at ${h}`);
  }
});
check('a summary in a pitched boundary has the way from there', () => {
  const p: RawTopic = { ...N('p', ...names(3, 'x').map((t) => N(t.id, ...names(9, t.id)))), boundaries: [{ id: 'g', range: '(0,1)' }], summaries: [{ id: 's', range: '(0,1)', topicId: 'sum' }] };
  p.children!.summary = [N('sum', N('s1'))];
  const list = steps(space([p]), { from: 'g' });
  assert.deepEqual(list.map((s) => s.path.join('>')), ['g', 'g>x0', 'g>x1', 'g>sum']);
  assert.equal(stepUp(list, 3), 0);
});
check('on a phone every step grows right, whatever the file says', () => {
  const root = { ...space([N('a', N('a1')), N('b', N('b1'))]), extensions: [{ provider: 'org.xmind.ui.map.unbalanced', content: [{ name: 'right-number', content: '0' }] }] };
  for (const s of steps(root, { right: true }, PHONE)) assert.ok(layout(root, s.view).every((b) => b.side === 1), s.at);
});
check('a boundary round a board is no part of its screens', () => {
  const root = space([{ ...board(N('k', N('task'))), size: { w: 1500, h: 900 }, boundaries: [{ id: 'own', range: 'master', title: 'Mine' }] }]);
  const parts = steps(root, { from: 'k' }).map((s) => s.part!);
  assert.deepEqual([parts[0].w, Math.round(parts[parts.length - 1].y + parts[parts.length - 1].h)], [1500, 900]);
});
check('a board that is a door says so in its own step', () => {
  assert.deepEqual(steps(page([at({ ...board(N('k', N('task'))), formaDoor: { file: 'R.forma', id: 'r' } }, 500, 300)]))[1].stops, [{ id: 'k', kind: 'door', count: null }]);
});
assert.deepEqual(failed, []);

// ---------------------------------------------------------------- random spaces
let seed = 7;
const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
function randomSpace(): RawTopic {
  let n = 0;
  const word = (): string => `${'abcdefghij'[rnd(10)].repeat(1 + rnd(rnd(12) === 0 ? 150 : 24))}${n++}`;
  const tree = (deep: number): RawTopic => {
    const t = N(word(), ...Array.from({ length: deep > 0 ? rnd(rnd(8) === 0 ? 30 : 5) : 0 }, () => tree(deep - 1))), kids = attached(t);
    if (kids.length > 0 && rnd(8) === 0) t.branch = 'folded';
    if (rnd(14) === 0) Object.assign(board(t), t.formaKanban = { open: true }, rnd(2) ? { size: { w: 2000, h: 1400 } } : {});
    else if (kids.length === 0 && rnd(20) === 0) t.formaFile = {};
    if (kids.length === 0 && rnd(20) === 0) t.formaDoor = { file: 'x.forma', id: 'x' };
    const range = (): string => { const a = rnd(kids.length), b = rnd(kids.length); return `(${Math.min(a, b)},${Math.max(a, b)})`; };
    if (kids.length > 1 && rnd(4) === 0) t.boundaries = [{ id: word(), range: range(), title: 'B' }, ...(rnd(2) ? [{ id: word(), range: range() }] : [])];
    if (kids.length > 1 && rnd(4) === 0) { const s = tree(Math.min(1, deep - 1)); t.summaries = [{ id: word(), range: range(), topicId: s.id }]; t.children!.summary = [s]; }
    return t;
  };
  const loose: RawTopic[] = [];
  for (let i = rnd(9); i > 0; i--) {
    const kind = rnd(8), x = rnd(2400) - 800, y = rnd(2400);
    const t = kind < 3 ? tree(2) : kind < 5 ? note(`${word()} ${1 + rnd(70)}`, 1) : kind === 5 ? { ...N(word()), formaSprintBox: { id: 's' } } : kind === 6 ? { ...N(word()), formaFile: {} } : frame(word(), { x, y, w: 300 + rnd(1500), h: 200 + rnd(1200) });
    if (kind === 5) delete t.children;
    loose.push(rnd(12) === 0 && kind !== 7 ? t : at(t, x, y));
  }
  const root = space(Array.from({ length: rnd(8) }, () => tree(3)), loose);
  if (rnd(3) === 0) { root.formaPage = { created: '2026-12-26T10:00:00.000Z' }; root.children!.attached = []; }
  // Some frames are folded round what is in them.
  const { now } = lay(root, root);
  for (const f of loose.filter(isFreeFrame)) if (rnd(3) === 0) { const mine = [...now.things.values()].filter((t) => t.home === f.id).map((t) => t.id); (f.formaFrame as Json).folded = mine; }
  return root;
}

/** The Nodes and things of [root] that a Pitch shows, in the order they are read, as this test works it out; a board, a picture and a fold with nothing under them. */
function readingOf(root: RawTopic): { branches: string[]; loose: string[] } {
  const down = (t: RawTopic): string[] => [t.id, ...(isInPlaceView(root, t) || hasFileKey(t) || (isFolded(t) && t !== root) ? [] : inReading(t).flatMap(down))];
  const away = foldedAway(root);
  return { branches: down(root), loose: detachedOf(root).filter((t) => !away.has(t.id) && floatKind(t) !== 'sprint').flatMap(down) };
}

for (let round = 0; round < 160; round++) {
  const root = randomSpace(), before = JSON.stringify(root), phone = rnd(2) === 0, screen = round % 10 === 0 ? WALL : phone ? PHONE : DESK, input = given(root, screen, { right: phone });
  const list = pitchSteps(input), say = `space ${round}`;
  assert.equal(JSON.stringify(root), before, `${say}: the map is as it was`);
  const { branches, loose } = readingOf(root), index = indexTopics(root);

  // Everything exactly once: as an item of one step that is no mere look, or as what a first step of its own is about.
  const real = list.filter((s) => !s.glance && s.turn === 0 || (!s.glance && !s.part)), came = real.flatMap((s) => s.items.flat());
  const tops = new Set(real.filter((s) => s.head.length > 0 && !came.includes(s.at)).map((s) => s.at));
  const seen = [...came, ...tops, ...list.filter((s) => s.glance).map((s) => s.at)];
  // (A board on a branch comes twice: its Node there, and itself.)
  const boards = [...branches, ...loose].filter((id) => isInPlaceView(root, index.topics.get(id)!) && came.filter((x) => x === id).length === 2);
  for (const id of boards) { assert.equal(real.filter((s) => s.at === id && s.items.length === 1 && s.items[0][0] === id).length, 1, `${say}: ${id} has one step`); seen.splice(seen.indexOf(id), 1); }
  assert.deepEqual([...seen].sort(), [...branches, ...loose].sort(), `${say}: everything once, and nothing else`);

  // In order: the steps about Nodes of the branches first, each after the one above it, and its items as they are read.
  const place = new Map([...branches, ...loose].map((id, i) => [id, i]));
  const main = list.filter((s) => branches.includes(s.at));
  assert.deepEqual(list.slice(0, main.length), main, `${say}: the branches, then what floats`);
  const starts = main.filter((s) => s.turn === 0).map((s) => place.get(s.at)!);
  // (A board shown with its branch comes right after it.)
  if (boards.length === 0) assert.deepEqual(starts, [...starts].sort((a, b) => a - b), `${say}: in the order of the branches`);
  for (const s of list) {
    const items = s.items.flat();
    if (!isFreeFrame(index.topics.get(s.at)!)) assert.deepEqual(items, [...items].sort((a, b) => place.get(a)! - place.get(b)!), `${say}: ${s.at} as it is read`);
    // The way to it is right, and up is a step before it.
    assert.deepEqual([s.path[0], s.path[s.path.length - 1]], ['root', s.at]);
    const up = stepUp(list, list.indexOf(s));
    assert.ok(s.at === 'root' ? up === -1 : up >= 0 && up < list.indexOf(s), `${say}: up from ${s.at}`);
    assert.equal(samePlace(list, s), list.indexOf(s));
    // What it holds: a Node with a step of its own has one, a fold has none and opens.
    for (const stop of s.stops) {
      assert.ok([...s.head, ...items].includes(stop.id));
      if (stop.kind === 'later') assert.ok(list.findIndex((x) => x.at === stop.id) > list.indexOf(s), `${say}: ${stop.id} comes later`);
      if (stop.kind !== 'fold') continue;
      assert.ok(!list.some((x) => x.at === stop.id && x !== s && !x.glance) || index.parents.get(stop.id)!.list === 'detached', `${say}: ${stop.id} is skipped`);
      if (rnd(6) > 0) continue;
      const into = pitchInto(input, [stop.id]);
      assert.deepEqual([into[0].at, into[0].path.slice(0, s.path.length)], [stop.id, s.path], `${say}: into ${stop.id}`);
      assert.ok(!isFreeFrame(index.topics.get(stop.id)!) ? into.flatMap((x) => [...x.head, ...x.items.flat()]).length > 1 : into.length > 0);
      assert.equal(JSON.stringify(root), before);
    }
  }
  // A step that cannot be read cannot be made larger: it has one Node or thing only, or it is as wide as that.
  for (const s of list) {
    if (s.glance || s.part || s.scale * 13 >= screen.least - 1e-6 || isFreeFrame(index.topics.get(s.at)!)) continue;
    const { w } = input.size(s.view, [...s.head, ...s.items.flat()]);
    assert.ok(s.items.length <= 1 || (s.scale * 16 >= screen.bold - 1e-6 && s.items.every((i) => i.length === 1)) || s.scale * 1.1 >= screen.w / w - 1e-6 || summariesOf(index.topics.get(s.at)!).length > 0, `${say}: ${short(s)} is small`);
  }
  // On a wall nothing is too small: each branch is whole.
  if (screen === WALL) assert.ok(list.every((s) => !s.glance && !s.part && s.turn === 0));
  // The screens of one box have all of it.
  const cut = new Map<string, PitchStep[]>();
  for (const s of list) if (s.part) cut.set(s.at, [...(cut.get(s.at) ?? []), s]);
  for (const [id, parts] of cut) {
    const { w, h } = input.size(parts[0].view, [id]);
    assert.ok(parts[0].part!.y === 0 && parts[0].part!.w === w);
    parts.forEach((s, i) => assert.ok(i === 0 || s.part!.y <= parts[i - 1].part!.y + parts[i - 1].part!.h));
    assert.ok(Math.abs(parts[parts.length - 1].part!.y + parts[parts.length - 1].part!.h - h) < 1e-6);
  }
  // Any Node can be pitched by itself.
  const some = [...index.topics.keys()].filter((id) => ![...CHILD_LISTS].some((l) => childrenIn(index.topics.get(id)!, l).some((c) => c.formaSprintBox)))[rnd(index.topics.size)];
  if (some && !foldedAway(root).has(some)) assert.equal(pitchSteps({ ...input, from: some })[0]?.path[0], some, `${say}: from ${some}`);
}
console.log('pitch steps ok');
