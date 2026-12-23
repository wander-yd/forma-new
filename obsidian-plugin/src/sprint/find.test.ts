// Typing in a Sprint box or its Add cards column (docs/design/search.md, "Inside a Sprint box"): which cards stay. No view in any of it.
// Run with `npm test`.

import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, findTopic } from '../xmind';
import { setPriority } from '../board/priority';
import { setSprint } from './model';
import { NO_FILTER, type SprintColumns, candidates, sprintBoxRows, sprintColumns } from './cards';
import { findCards, findColumns, findRows, findTerms } from './find';

const T = (id: string, title: string, extra: Partial<RawTopic> = {}, kids: RawTopic[] = []): RawTopic =>
  ({ id, title, ...extra, ...(kids.length ? { children: { attached: kids } } : {}) });
const topic = (s: RawSheet, id: string): RawTopic => findTopic(s.rootTopic, id)!;

const make = (): RawSheet => {
  const s: RawSheet = {
    id: 's',
    formaSprints: [{ id: 'now', name: 'Sprint 3', start: '2026-12-14', end: '2026-12-20' }],
    rootTopic: T('root', 'Central', {}, [
      T('home', 'Home', {}, [
        T('move', 'Move house', {}, [
          T('van', 'Book van', { formaTask: { status: 'done' } }),
          T('pack', 'Pack', {}, [T('boxes', 'Get boxes', { labels: ['shop'] })]),
          T('deposit', 'Get deposit back'),
        ]),
        T('plan', 'Plan garden', { labels: ['outdoor'], notes: { plain: { content: 'seeds from the market' } } }),
      ]),
      T('study', 'Study', {}, [T('read', '读论文', { formaTask: { status: 'wip' } }), T('mail', 'Email Dr J')]),
    ]),
  };
  for (const id of ['move', 'plan', 'read']) setSprint(topic(s, id), 'now');
  setPriority(topic(s, 'plan'), 1);
  return s;
};

const all = (c: SprintColumns): string[] => [...c.backlog, ...c.wip, ...c.done].map((x) => x.topic.id).sort();
const found = (query: string, s = make()): string[] => all(findColumns(sprintColumns(s, 'now'), findTerms(query)));

// ---- words: anywhere in the title, the path, the note or a tag, any case, every word
assert.deepEqual(found(''), ['move', 'plan', 'read'], 'nothing typed: every card');
assert.deepEqual(found('   '), ['move', 'plan', 'read']);
assert.deepEqual(found('GARD'), ['plan'], 'any case, inside a word');
assert.deepEqual(found('论文'), ['read'], 'Chinese is found inside a title');
assert.deepEqual(found('home'), ['move', 'plan'], 'the words above the card');
assert.deepEqual(found('market'), ['plan'], 'the note');
assert.deepEqual(found('outdoor'), ['plan'], 'a tag');
assert.deepEqual(found('home garden'), ['plan'], 'every word');
assert.deepEqual(found('home 论文'), [], 'every word, not any');
assert.deepEqual(found('zzz'), []);

// ---- tags, priority, status, as the search box reads them
assert.deepEqual(found('#out'), ['plan']);
assert.deepEqual(found('＃out'), ['plan'], 'full width');
assert.deepEqual(found('@out'), [], '"@" is plain text');
assert.deepEqual(found('#home'), [], 'a tag is not a word of the path');
assert.deepEqual(found('-#outdoor'), ['move', 'read']);
assert.deepEqual(found('#'), ['move', 'plan', 'read'], 'a sign alone asks for nothing yet');
assert.deepEqual(found('!1'), ['plan']);
assert.deepEqual(found('!'), ['move', 'plan', 'read']);
assert.deepEqual(found('-!1'), ['move', 'read']);
assert.deepEqual(found('wip'), ['move', 'read'], 'a status word finds the cards of that status (Move house is WIP by its tasks)');
assert.deepEqual(found('-wip'), ['plan'], 'and with "-" hides them');
assert.deepEqual(found('-done'), ['move', 'plan', 'read']);
assert.deepEqual(found('-'), ['move', 'plan', 'read'], 'a "-" alone asks for nothing yet');
assert.deepEqual(found('!important'), [], 'not a priority: plain words');

// ---- a task under a card: the card stays and shows the tasks that have the words
{
  const [move] = findCards(sprintColumns(make(), 'now').wip, findTerms('boxes'));
  assert.equal(move.topic.id, 'move');
  assert.deepEqual(move.subs.map((s) => [s.id, s.subs.map((x) => x.id)]), [['pack', ['boxes']]], 'only the way to what was found');
  assert.deepEqual([...move.opened!], ['pack']);
}
{
  const [move] = findCards(sprintColumns(make(), 'now').wip, findTerms('deposit'));
  assert.deepEqual(move.subs.map((s) => s.id), ['deposit']);
  assert.deepEqual([...move.opened!], []);
}
assert.deepEqual(found('#shop'), ['move'], "a task's tag");
assert.deepEqual(found('house van'), ['move'], 'one word on the card, one on a task under it');
{
  const [move] = findCards(sprintColumns(make(), 'now').wip, findTerms('move'));
  assert.equal(move.opened, undefined, 'found by its own words: its list is as it was');
  assert.equal(move.subs.length, 3);
}

// ---- rows: a row with no card left goes; a lane found by its name keeps all of its tasks
{
  const s = make();
  const rows = sprintBoxRows(s, 'now', ['move'], false);
  assert.deepEqual(findRows(rows, findTerms('garden')).map((r) => r.key), ['~cards']);
  const lane = findRows(rows, findTerms('house'));
  assert.deepEqual(lane.map((r) => r.key), ['lane:move']);
  assert.equal(all(lane[0].columns).length, 3);
  assert.deepEqual(all(findRows(rows, findTerms('deposit'))[0].columns), ['deposit']);
  assert.deepEqual(findRows(rows, findTerms('zzz')), []);
  assert.equal(findRows(rows, findTerms('')).length, rows.length);
  // A word that hides cards hides them in a lane too.
  topic(s, 'van').labels = ['x'];
  const tagged = sprintBoxRows(s, 'now', ['move'], false);
  const left = (q: string): string[] => { const r = findRows(tagged, findTerms(q)).find((x) => x.key === 'lane:move'); return r ? all(r.columns) : []; };
  assert.deepEqual(left('-#x'), ['deposit', 'pack'], 'not the tagged task');
  assert.deepEqual(left('-done'), ['deposit', 'pack'], 'not the done one');
  assert.deepEqual(left('#x'), ['van']);
}

// ---- a task just added shows with the ones the words kept
{
  const [move] = findCards(sprintColumns(make(), 'now').wip, findTerms('boxes'), new Set(['deposit']));
  assert.deepEqual(move.subs.map((s) => s.id), ['pack', 'deposit']);
}

// ---- the cards to add are found the same way; nothing is written
{
  const s = make();
  const before = JSON.stringify(s);
  assert.deepEqual(findCards(candidates(s, 'now', NO_FILTER), findTerms('dr')).map((c) => c.topic.id), ['mail']);
  findColumns(sprintColumns(s, 'now'), findTerms('boxes'));
  assert.equal(JSON.stringify(s), before);
}
