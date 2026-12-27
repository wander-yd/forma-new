// The highlights that devices tell each other of (books/marks.ts, docs/design/read-highlights.md §4): what a file may say,
// which version counts, and that all devices end with the same. Everything is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type Mark, type MarkPlace, type ShownMark, type Writer, atSamePlace, changed, isOwnMarks, letters, newMark, ownMarksName, parseMark, parseMarks, readMarks, shownMarks, takeIn, withMarks } from './marks';

const A = 'a'.repeat(32), B = 'b'.repeat(32), NOW = Date.parse('2026-12-26T12:00:00Z');
const me: Writer = { file: ownMarksName('me-123456'), device: 'PC' }, phone: Writer = { file: 'marks-phone.json', device: 'Pixel' };
const book = { md5: A, title: '書', author: '' };
const place = (text: string, more: Partial<MarkPlace> = {}): MarkPlace => ({ href: 'OPS/c1.xhtml', spine: 1, progression: 0.5, text, before: 'before ', after: ' after', ...more });
/** Without a book: words are at the place that is the words. */
const find = (m: MarkPlace): { key: string; place: string } => ({ key: letters(m.text), place: letters(m.text) });
const none = (): null => null;
const make = (id: string, text: string, by = phone, at = NOW, more: Partial<{ colour: 'yellow' | 'green'; note: string }> = {}): Mark =>
  newMark(`id-${id}-000`, place(text), { colour: 'yellow', note: '', chapter: 'One', ...more }, at, [], by);
const latest = (...marks: Mark[]): Mark[] => { const all = new Map<string, Mark>(); takeIn(all, marks); return [...all.values()]; };
/** Changes [marks], of which the first is what shows. */
const edit = (marks: Mark[], ...rest: Parameters<typeof changed> extends [unknown, ...infer R] ? R : never): Mark[] => changed({ marks, colour: marks[0].colour, note: marks[0].note }, ...rest);
const show = (marks: Mark[]): ShownMark<string>[] => shownMarks(latest(...marks), find);
type Json = Record<string, unknown> & { books: { md5: string; marks: Record<string, unknown>[] }[] };
const json = (text: string): Json => JSON.parse(text) as Json;

void (async () => {
  // ---------------------------------------------------------------- the example that the design shows, which the Reading app goes by
  const example = readFileSync('../docs/design/read-highlights/marks-example.json', 'utf8');
  const said = parseMarks(example, 'marks-phone.json', '0123456789abcdef0123456789abcdef')!;
  assert.deepEqual(said.map((m) => [m.colour, m.note, m.deleted, m.device, m.spine, new Date(m.changed).toISOString()]), [
    ['yellow', '', false, 'Example phone', 4, '2026-12-26T18:00:00.000Z'], ['green', 'A made-up thought.\nIts second line.', false, 'Example Kindle', 4, '2026-12-26T18:05:30.250Z'], ['yellow', '', true, 'Example phone', 6, '2026-12-26T18:10:00.000Z'],
  ]);
  assert.equal(shownMarks(said, none).length, 2);
  // …and what Forma writes has the same fields.
  const fields = (m: Record<string, unknown>): string[] => Object.keys(m).sort(), theirs = json(example).books[0].marks, own = make('own', 'x', me);
  assert.deepEqual(fields(own.raw), fields(theirs[0]));
  assert.deepEqual(fields(edit([said[1]], { deleted: true }, NOW, [], me)[0].raw), [...fields(theirs[2]), 'device', 'made'].sort(), 'the words stay, what the person wrote does not');

  // ---------------------------------------------------------------- one entry
  const raw = { id: 'abcdefgh', text: 'words', changed: '2026-12-25T10:00:00Z' };
  assert.deepEqual(parseMark(raw, 'f', 'Pixel'), { id: 'abcdefgh', changed: NOW - 26 * 3600_000, made: NOW - 26 * 3600_000, deleted: false, text: 'words', before: '', after: '', href: null, spine: null, progression: null, colour: 'yellow', note: '', chapter: null, device: 'Pixel', file: 'f', raw }, 'no more than these is needed');
  for (const bad of [null, 7, 'x', [], {}, { ...raw, id: '../../x-y' }, { ...raw, id: 'short' }, { ...raw, id: 5 }, { ...raw, text: '' }, { ...raw, text: ' \n' }, { ...raw, text: undefined }, { ...raw, changed: 'yesterday' }, { ...raw, changed: 5 }]) assert.equal(parseMark(bad, 'f', null), null, JSON.stringify(bad));
  const one = (more: object): Mark => parseMark({ ...raw, ...more }, 'f', 'Pixel')!;
  assert.deepEqual([one({ colour: 'red' }).colour, one({ spine: 1.5 }).spine, one({ progression: 7 }).progression, one({ note: ' \n' }).note, one({ note: ' a\n' }).note, one({ device: 'Kindle' }).device, one({ device: null }).device], ['yellow', null, 1, '', ' a\n', 'Kindle', null]);
  assert.equal(one({ deleted: true, text: undefined }).deleted, true, 'a deletion without its words counts too');
  assert.equal(one({ changed: '2026-12-25T18:00:00.123456+08:00' }).changed, NOW - 26 * 3600_000 + 123, 'other ways to write a time');
  { // a time beyond all others can still be changed
    const far = one({ changed: '+200000-01-01T00:00:00Z' });
    const [once] = edit([far], { colour: 'green' }, NOW, [], me), [twice] = edit([once], { deleted: true }, NOW, [], me);
    assert.ok(once.changed > far.changed && twice.changed > once.changed);
    assert.deepEqual([show([far, once])[0].colour, show([far, once, twice])], ['green', []]);
  }

  // ---------------------------------------------------------------- a file, and the folder
  const file = (marks: unknown[], more: object = {}, md5 = A): string => JSON.stringify({ format: 'reading-app-marks', version: 1, device: 'Pixel', books: [{ md5, marks }], ...more });
  assert.deepEqual(parseMarks(file([raw, null, {}, 'x']), 'f', A)?.map((m) => m.id), ['abcdefgh'], 'what is wrong is left out, the others stay');
  assert.deepEqual([parseMarks(file([raw], {}, A.toUpperCase()), 'f', A)?.length, parseMarks(file([raw]), 'f', B)], [1, []]);
  for (const bad of ['', '{"format":"reading-app-ma', 'null', '[]', '7', file([raw], { version: 2 }), file([raw], { format: 'reading-app-progress' }), file([raw], { books: {} })]) assert.equal(parseMarks(bad, 'f', A), null, bad.slice(0, 60));
  const disk: Record<string, string> = {
    'marks-phone.json': file([raw]), 'marks-half.json': '{"form', 'marks-phone.sync-conflict-20261226-1-ABC.json': file([{ ...raw, id: 'only-in-the-copy' }]), 'marks-locked.json': file([]), 'marks-huge.json': 'x',
    '.syncthing.marks-new.json.tmp': file([{ ...raw, id: 'not-yet-here' }]), 'progress-phone.json': '{}', 'forma-marks-x.tmp': file([{ ...raw, id: 'half-written' }]),
  };
  const got = await readMarks({ exists: async () => true, names: async () => Object.keys(disk), size: async (p) => (p.includes('huge') ? 1e9 : 1), read: async (p) => { if (p.includes('locked')) throw new Error('in use'); return disk[p.slice(2)]; } }, 'r', A);
  assert.deepEqual([got.marks.map((m) => m.id).sort(), got.unread], [['abcdefgh', 'only-in-the-copy'], ['marks-half.json', 'marks-huge.json', 'marks-locked.json']]);
  assert.deepEqual([isOwnMarks(ownMarksName('abc'), 'abc'), isOwnMarks('marks-forma-abc.sync-conflict-1.json', 'abc'), isOwnMarks('marks-forma-abd.json', 'abc')], [true, true, false]);

  // ---------------------------------------------------------------- which version counts
  const p1 = make('p1', 'first'), [green] = edit([p1], { colour: 'green' }, NOW + 5, [], me);
  assert.deepEqual([latest(p1, green), latest(green, p1)], [[green], [green]], 'the later one, in any order');
  assert.deepEqual([green.device, green.made, green.colour, green.text], ['Pixel', NOW, 'green', 'first'], 'the whole of it, and where it was made');
  const bare = parseMark({ id: 'only-what-is-needed', text: 'w', changed: '2026-01-01T00:00:00Z' }, 'marks-phone.json', 'Pixel')!;
  assert.equal(edit([bare], { colour: 'pink' }, NOW, [], me)[0].made, bare.made, 'when it was made stays, also where the file did not say');
  const twin = { ...green, file: 'marks-a.json' };
  assert.deepEqual([latest(twin, green), latest(green, twin)], [[green], [green]], 'at the same time: the file that sorts last');
  assert.ok(edit([p1], { note: 'n' }, NOW - 9e9, [], me)[0].changed > p1.changed, 'a clock that is behind');
  const strange = parseMark({ ...p1.raw, stars: 5, colour: 'red' }, 'f', 'Pixel')!;
  assert.deepEqual([edit([strange], { note: 'n' }, NOW, [], me)[0].raw.stars, edit([strange], { note: 'n' }, NOW, [], me)[0].raw.colour], [5, 'red'], 'what is not known here stays');

  // deleted, and put back
  const [gone] = edit([p1], { deleted: true }, NOW + 9, [], me);
  assert.deepEqual([show([p1, gone]), show([gone, p1])], [[], []]);
  assert.deepEqual([gone.text, 'note' in gone.raw, 'colour' in gone.raw], ['first', false, false]);
  const [back] = edit([p1], {}, NOW + 9, [gone], me);
  assert.deepEqual(show([p1, gone, back]).map((s) => s.colour), ['yellow'], 'Ctrl+Z');
  assert.equal(show([p1, gone, ...edit([p1], { colour: 'green' }, NOW + 20, [], phone)]).length, 1, 'changed elsewhere after it was deleted here: it stays');

  // ---------------------------------------------------------------- the same words marked twice
  const k1 = make('k1', 'same words', phone, NOW - 100), k2 = make('k2', 'same  words', { file: 'marks-tablet.json', device: 'Tablet' }, NOW - 50, { colour: 'green' });
  const both = show([k1, k2, p1]);
  assert.deepEqual(both.map((s) => [s.place, s.colour, s.marks.length, s.device, s.made]), [['samewords', 'green', 2, 'Pixel', NOW - 100], ['first', 'yellow', 1, 'Pixel', NOW]], 'shown once: as it was changed last, and made first');
  const off = changed(both[0], { deleted: true }, NOW, [], me);
  assert.deepEqual([off.length, new Set(off.map((m) => m.changed)).size, show([k1, k2, ...off])], [2, 1, []], 'deleted under each of its ids');
  assert.deepEqual(show([k1, k2, ...changed(both[0], { note: 'n' }, NOW, [], me)]).map((s) => [s.note, s.marks.length]), [['n', 2]]);
  { // what shows stays, but for what is changed, in whatever order the files are read
    const old = make('o1', 'w', phone, NOW - 100, { note: 'old' }), late = make('o2', 'w', phone, NOW - 50, { colour: 'green', note: 'new' });
    for (const [a, b] of [[old, late], [late, old]]) {
      const [s] = show([a, b]), after = (to: Parameters<typeof changed>[1]): (string | undefined)[] => { const n = changed(s, to, NOW, [], me); return [show(n), show([...n].reverse())].flatMap(([x]) => [x.colour, x.note, x.mark.id]); };
      assert.deepEqual(after({ colour: 'pink' }), ['pink', 'new', late.id, 'pink', 'new', late.id]);
      assert.deepEqual(after({ note: 'x' }), ['green', 'x', late.id, 'green', 'x', late.id]);
    }
  }
  assert.deepEqual(shownMarks(latest(k1, k2, p1), none).length, 2, 'also when they are not found in the book');
  assert.equal(shownMarks(latest(k1, make('k3', 'same words', phone, NOW - 40), parseMark({ ...k2.raw, before: 'elsewhere' }, 'f', null)!), none).length, 2, 'the same words at another place are another one');

  const noHref = (id: string, spine: number): Mark => parseMark({ id: `mark-${id}-x`, text: 'No.', spine, changed: '2026-01-01T00:00:00Z' }, 'f', null)!;
  assert.deepEqual([shownMarks([noHref('a', 1), noHref('b', 2)], none).length, shownMarks([noHref('a', 1), noHref('b', 1)], none).length], [2, 1], 'nor in another chapter, by whatever that is named');

  // a third one turns up after that was deleted
  const [only] = edit([k1], { deleted: true }, NOW, [], me);
  assert.deepEqual(show([k1, only, k2]), [], 'nobody changed it since: deleted too');
  assert.equal(show([k1, only, make('k4', 'same words', phone, NOW - 50, { note: 'mine' })])[0].note, 'mine', 'but words of the person are shown');
  assert.equal(show([k1, only, make('k5', 'same words', phone, NOW + 50)]).length, 1, 'and so is what was marked later');
  const again = newMark('id-again-0', place('same words'), { colour: 'yellow', note: '', chapter: null }, NOW - 9e6, atSamePlace([k2, only, p1], place('same words'), find), me);
  assert.equal(show([k1, only, again]).length, 1, 'marked again here, with a clock that is behind');
  assert.deepEqual(show([make('n1', 'w', phone, NOW, { note: 'old' }), make('n2', 'w', me, NOW + 1)]).map((s) => s.note), ['old'], 'what was written shows, though the other is later');

  // ---------------------------------------------------------------- this device's file
  const text = withMarks(null, book, [p1, green], 'PC')!.text;
  assert.deepEqual(json(text), { format: 'reading-app-marks', version: 1, device: 'PC', books: [{ md5: A, title: '書', author: null, marks: [green.raw] }] });
  assert.deepEqual(parseMarks(text, me.file, A), [green], 'read back, it is the same');
  assert.equal(withMarks(text, book, [p1, green], 'PC'), null, 'nothing new: nothing is written');
  const more = json(withMarks(JSON.stringify({ ...json(text), extra: 1, books: [{ md5: B, marks: [1], stars: 2 }, ...json(text).books, null] }), book, [k1, gone], 'PC2')!.text);
  assert.deepEqual([more.extra, more.device, more.books.map((b) => b && [b.md5[0], b.marks.length])], [1, 'PC2', [['b', 1], ['a', 2], null]], 'the rest stays, each in its place');
  assert.deepEqual(more.books[1].marks, [gone.raw, k1.raw]);
  const odd = JSON.stringify({ ...json(text), books: [{ md5: A, marks: [null, 'x', { id: 'later-kind', kind: 'bookmark' }] }] });
  assert.equal(json(withMarks(odd, book, [p1], 'PC')!.text).books[0].marks.length, 4, 'and what is not known here');
  for (const bad of ['', '{"form', '\0\0', 'null', '[]']) assert.deepEqual([withMarks(bad, book, [p1], 'PC')?.aside, json(withMarks(bad, book, [p1], 'PC')!.text).books.length], [true, 1], JSON.stringify(bad));
  assert.throws(() => withMarks(file([], { version: 2 }), book, [p1], 'PC'), /newer/);
  const cut = newMark('id-cut-000', place('😀'.slice(0, 1) + 'x'), { colour: 'yellow', note: '', chapter: null }, NOW, [], me);
  assert.ok(!/\\ud83d/i.test(withMarks(null, book, [cut], null)!.text), 'no half of a character');

  // ---------------------------------------------------------------- three devices that change things at random, with clocks that are wrong
  let seed = 11;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = <T>(a: T[]): T => a[Math.floor(rnd() * a.length)];
  let resurrected = 0, total = 0;
  for (let run = 0; run < 300; run++) {
    const names = ['a', 'b', 'c'], files: Record<string, string | null> = { a: null, b: null, c: null };
    const sees: Record<string, Record<string, string | null>> = Object.fromEntries(names.map((d) => [d, { a: null, b: null, c: null }]));
    const skew: Record<string, number> = { a: 0, b: (rnd() - 0.5) * 2e4, c: (rnd() - 0.5) * 2e4 };
    const by = (d: string): Writer => ({ file: `marks-${d}.json`, device: d });
    const all = (d: string): Mark[] => latest(...[...names.slice(names.indexOf(d)), ...names.slice(0, names.indexOf(d))].flatMap((o) => { const t = o === d ? files[d] : sees[d][o]; return t === null ? [] : parseMarks(t, `marks-${o}.json`, A)!; }));
    const written = new Set<string>(), dropped = new Set<string>();
    let n = 0;
    for (let step = 0; step < 50; step++) {
      const d = pick(names), clock = NOW + step * 1000 + skew[d], shown = shownMarks(all(d), find), x = rnd();
      const save = (marks: Mark[]): void => { files[d] = withMarks(files[d], book, marks, d)?.text ?? files[d]; };
      if (x < 0.3) {
        const words = `words ${Math.floor(rnd() * 6)}`, there = atSamePlace(all(d), place(words), find);
        if (shownMarks(there, find).length === 0) save([newMark(`${d}-${run}-${n++}-000`, place(words), { colour: 'yellow', note: '', chapter: null }, clock, there, by(d))]);
      } else if (shown.length > 0 && x < 0.55) {
        const s = pick(shown), to = rnd() < 0.3 ? { deleted: true } : rnd() < 0.5 ? { colour: 'green' as const } : { note: `note ${step}` };
        if (to.note) written.add(to.note);
        for (const old of [s.note]) if (old !== '' && (to.note || to.deleted)) dropped.add(old);
        save(changed(s, to, clock, atSamePlace(all(d), s.mark, find), by(d)));
        assert.deepEqual(shownMarks(all(d), find).filter((t) => t.place === s.place).map((t) => [t.colour, t.note]), to.deleted ? [] : [[to.colour ?? s.colour, to.note ?? s.note]], 'what a person does shows at once, and nothing else changes');
      } else { const o = pick(names); if (o !== d) sees[d][o] = files[o]; }
    }
    for (const d of names) for (const o of names) sees[d][o] = files[o];
    const end = names.map((d) => JSON.stringify(shownMarks(all(d), find).map((s) => [s.place, s.colour, s.note, s.mark.id, s.device]).sort()));
    assert.equal(new Set(end).size, 1, 'all show the same in the end');
    for (const s of shownMarks(all('a'), find)) if (s.note !== '') { total++; if (dropped.has(s.note)) resurrected++; }
  }
  assert.ok(total > 100 && resurrected < total / 4, `${resurrected} of ${total}`);
  console.log('books: marks ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
