// What is done to highlights in the reader and taken back with Ctrl+Z, and what the list says of them. Run with `npm test`.
import assert from 'node:assert/strict';
import { openBook } from './epub';
import { makeBook, page } from './book.samples';
import { MarkActs, byChapter, madeOn, madeWords } from './markacts';
import { MarkFinder } from './markplace';
import { BookMarks, OwnMarks } from './ownmarks';

const book = openBook(makeBook({ files: { 'c1.xhtml': page('<p>The tide came in at night.</p><p>The keeper counted the waves.</p>'), 'c2.xhtml': page('<p>The lighthouse stood there.</p>') } }), false);
const finder = new MarkFinder(book.chapters, (i) => book.chapter(i));
const placeOf = (chapter: number, words: string) => {
  const found = finder.find({ href: book.chapters[chapter].path, spine: null, progression: null, text: words, before: '', after: '' })!;
  return finder.name(chapter, found.from, found.to)!;
};

function highlights(): BookMarks {
  const kept = new Map<string, string>();
  let now = Date.parse('2026-12-27T10:00:00Z'), id = 0;
  const own = new OwnMarks({
    kept: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } },
    id: () => 'pc', device: 'pc',
    read: async () => ({ marks: [], own: null, file: null }),
    file: async () => { throw new Error('not written here'); },
    gone: async () => false,
    now: () => (now += 1000),
    later: () => () => {},
    failed: () => {}, damaged: () => {},
  });
  return new BookMarks(own, () => 'a.epub', { md5: 'm', title: 'A', author: '' }, finder, () => `mark-000${++id}`);
}

const seen = (marks: BookMarks): string[] => marks.list().map((s) => `${s.mark.text} ${s.colour}${s.note ? ` "${s.note}"` : ''}`);

// Making one, changing it, deleting it, and back again step by step.
{
  const marks = highlights(), acts = new MarkActs(marks);
  const id = acts.mark(placeOf(0, 'The keeper counted the waves.'), 'green', '', null);
  acts.mark(placeOf(0, 'The tide came in'), 'pink', 'why?', null);
  assert.deepEqual(seen(marks), ['The tide came in pink "why?"', 'The keeper counted the waves. green'], 'in the order of the book');
  acts.change(acts.byId(id)!, { colour: 'blue' });
  acts.change(acts.byId(id)!, { note: 'mine' });
  acts.change(acts.byId(id)!, { note: 'mine' });
  acts.remove(acts.byId(id)!);
  assert.deepEqual(seen(marks), ['The tide came in pink "why?"']);
  assert.ok(acts.undo());
  assert.deepEqual(seen(marks)[1], 'The keeper counted the waves. blue "mine"', 'the deleted one is back as it was');
  acts.undo();
  assert.deepEqual(seen(marks)[1], 'The keeper counted the waves. blue', 'then its note goes (a change to the same is no step)');
  acts.undo();
  assert.deepEqual(seen(marks)[1], 'The keeper counted the waves. green');
  acts.undo();
  assert.deepEqual(seen(marks), ['The keeper counted the waves. green'], 'the second one made is taken away');
  acts.undo();
  assert.deepEqual(seen(marks), []);
  assert.equal(acts.undo(), false, 'nothing is left');
}

// Marking words that are marked already changes that highlight, and Ctrl+Z gives it its old colour and note.
{
  const marks = highlights(), acts = new MarkActs(marks);
  const id = acts.mark(placeOf(1, 'lighthouse'), 'yellow', 'old', null);
  assert.equal(acts.mark(placeOf(1, 'lighthouse'), 'orange', '', null), id);
  assert.deepEqual(seen(marks), ['lighthouse orange "old"'], 'one highlight, its note kept');
  acts.mark(placeOf(1, 'lighthouse'), 'orange', '', null);
  acts.undo();
  assert.deepEqual(seen(marks), ['lighthouse yellow "old"'], 'marking it the same again was no step');
  acts.mark(placeOf(1, 'lighthouse'), 'purple', 'new', null);
  acts.undo();
  assert.deepEqual(seen(marks), ['lighthouse yellow "old"']);
  assert.equal(acts.atPlace(marks.list()[0].place!)?.mark.id, id);
}

// What the list says.
{
  const at = (d: string): number => new Date(`${d}T12:00:00`).getTime(), now = at('2026-12-27');
  assert.deepEqual([madeOn(at('2026-12-27'), now), madeOn(at('2026-12-26'), now), madeOn(at('2026-12-24'), now), madeOn(at('2025-03-02'), now)], ['today', 'yesterday', 'Dec 24', 'Mar 2, 2025']);
  assert.equal(madeWords({ device: 'phone', made: at('2026-12-26') }, 'pc', now), 'phone · yesterday');
  assert.equal(madeWords({ device: 'pc', made: now }, 'pc', now), 'today', 'this computer is not named');

  const marks = highlights(), acts = new MarkActs(marks);
  acts.mark(placeOf(1, 'lighthouse'), 'yellow', '', null);
  acts.mark(placeOf(0, 'counted'), 'yellow', '', null);
  acts.mark(placeOf(0, 'tide'), 'yellow', '', null);
  marks.add({ href: book.chapters[0].path, spine: 1, progression: 0, text: 'words of another copy', before: '', after: '' }, { colour: 'blue', note: '', chapter: null });
  const groups = byChapter(marks.list(), (c) => ['One', 'Two'][c]);
  assert.deepEqual(groups.map((g) => [g.name, g.found, g.marks.map((s) => s.mark.text)]), [['One', true, ['tide', 'counted']], ['Two', true, ['lighthouse']], ['Not found in this book', false, ['words of another copy']]]);
}
