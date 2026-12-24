// Undo in a map with a Node that shows an .md, when the step before showed it another way or the file changed since
// (docundo.ts, EM4). Moves between the map and such a file: mapstore.test.ts and spansfollow.test.ts. Run with `npm test`.
import assert from 'node:assert/strict';
import { docOf, openOf } from '../dockey';
import { noteOf, noteText } from '../note/model';
import { type RawSheet, type RawTopic, attached, findTopic } from '../xmind';
import { displayOf } from '../board/display';
import { keepDocs } from './docundo';
import { expandDoc, foldDoc } from './fold';
import { showAs } from './makedoc';
import { showDoc } from './mapdocs';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const TEXT = 'lead\n\n# One\n- a\n- b\n';
const NEWER = 'other lead\n\n# One\n- a\n- c\n';
const at = (s: RawSheet): RawTopic => findTopic(s.rootTopic, 'm')!;
const map = (view: 'note' | 'branch' | 'board', text = TEXT): RawSheet => {
  const s = { id: 's', rootTopic: { id: 'root', title: 'Map', children: { attached: [], detached: [{ id: 'm', title: 'Plan', position: { x: 5, y: 6 } }] } } } as unknown as RawSheet;
  const t = at(s);
  if (view === 'note') t.formaNote = true;
  showDoc(s, t, 'Plan.md', view === 'note' ? 'note' : 'branch', text);
  if (view === 'board') showAs(s, t, 'board');
  return s;
};
const titles = (t: RawTopic): string[] => attached(t).flatMap((x) => [x.title ?? '', ...titles(x)]);
const text = (s: RawSheet): string => { const c = copy(s); return foldDoc(c, at(c)).text; };
/** (Which text the file had when it was last folded: written at every save.) */
const unseen = (s: RawSheet): RawTopic => { const t = copy(at(s)); delete (t.formaDoc as { seen?: string }).seen; return t; };
/** The file was changed elsewhere since: another text, another number. */
const changed = (s: RawSheet, to = NEWER): RawSheet => { const out = copy(s); foldAway(out); expandDoc(out, at(out), to, 999); return out; };
function foldAway(s: RawSheet): void { foldDoc(s, at(s)); }

// Shown another way and taken back: what the step shows, with the file as it is.
for (const [before, after] of [['note', 'branch'], ['note', 'board'], ['branch', 'note'], ['branch', 'board'], ['board', 'branch'], ['board', 'note']] as const) {
  const start = map(before);
  const now = copy(start);
  assert.ok(showAs(now, at(now), after), `${before} to ${after}`);
  const back = copy(start);
  keepDocs([back], [now]);
  assert.deepEqual(unseen(back), unseen(start), `${before} to ${after} and back`);
  // The file changed since: its new words, shown as the step shows them.
  const newer = changed(now);
  const step = copy(start);
  keepDocs([step], [newer]);
  const t = at(step);
  assert.equal(docOf(t)?.view, before === 'note' ? 'note' : displayOf(t).open ? 'board' : 'branch');
  assert.equal(displayOf(t).open, before === 'board');
  assert.deepEqual(t.position, { x: 5, y: 6 });
  assert.equal(openOf(t)?.rev, 999);
  if (before === 'note') { assert.equal(noteText(t), NEWER.trimEnd()); assert.deepEqual(attached(t), []); }
  else assert.deepEqual([t.title, noteOf(t), titles(t)], ['Plan', 'other lead', ['One', 'a', 'c']]);
  assert.equal(text(step), NEWER);
}

// A name of its own is there again when a note box that was a Node is one again, also after an undo in between.
for (const file of [TEXT, NEWER]) {
  const board = map('board');
  at(board).title = 'My board';
  const box = copy(board);
  showAs(box, at(box), 'note');
  const again = copy(box);
  showAs(again, at(again), 'board');
  const back = copy(box);
  keepDocs([back], [file === TEXT ? again : changed(again, file)]);
  assert.ok(showAs(back, at(back), 'board'));
  assert.deepEqual([at(back).title, text(back)], ['My board', file]);
}

// The lines above the first heading are the Node's own note: they are the file's too.
{
  const back = map('branch'), now = changed(back);
  keepDocs([back], [now]);
  assert.equal(noteOf(at(back)), 'other lead');
  const none = map('branch');
  keepDocs([none], [changed(none, '# One\n')]);
  assert.equal(noteOf(at(none)), '');
}

// The file is not here now: the step shows its name the way it shows it, and nothing of the old words.
for (const [before, after] of [['note', 'branch'], ['branch', 'note']] as const) {
  const start = map(before), now = copy(start);
  showAs(now, at(now), after);
  foldAway(now);
  const back = copy(start);
  keepDocs([back], [now]);
  const t = at(back);
  assert.deepEqual([docOf(t)?.view, openOf(t), t.title, noteOf(t), attached(t)], [before, null, 'Plan', '', []]);
}
console.log('docundo.test.ts: ok');
