// Editing the Display filters (src/space/lookedit.ts, docs/design/top-bar-display.md section 6, HD3). Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import { setStatus } from '../board/model';
import { setPriority } from '../board/priority';
import { setTags } from '../tags';
import { NO_LOOK, hideView, lookCount, lookOn } from './hide';
import { LOOK_KEY, lookState, readLook } from './display';
import { chosen, clearFilter, filterSummary, priorityTitle, tagChoices, togglePriority, toggleStatus, toggleTag } from './lookedit';

// A tap turns a choice on, a second tap off; a filter with nothing chosen has no key at all (the saved state stays small).
{
  let o = toggleStatus(NO_LOOK, 'wip');
  assert.deepEqual(o, { hideDone: false, filter: { statuses: ['wip'] } });
  o = toggleStatus(o, 'done');
  assert.deepEqual(o.filter.statuses, ['wip', 'done']);
  o = toggleStatus(toggleStatus(o, 'wip'), 'done');
  assert.deepEqual(o, NO_LOOK, 'all off again: nothing on');
  assert.equal(lookOn(o), false);
  assert.equal(lookState(o), null, 'and nothing is kept for the tab');
}
assert.deepEqual(togglePriority(NO_LOOK, 1).filter, { priorities: [1] });
assert.deepEqual(togglePriority(togglePriority(NO_LOOK, 1), 0).filter, { priorities: [1, 0] }, 'none is a choice too');
assert.deepEqual(toggleTag(NO_LOOK, 'urgent').filter, { tags: ['urgent'] });
assert.deepEqual(toggleTag(toggleTag(NO_LOOK, 'Urgent'), 'urgent'), NO_LOOK, 'a tag in another case is the same tag');
assert.equal(toggleTag(NO_LOOK, '123'), NO_LOOK, 'what is no tag changes nothing');
// Another option is not touched, and the options are not changed in place.
{
  const base = { hideDone: true, filter: { tags: ['a'] } };
  const o = toggleStatus(base, 'backlog');
  assert.deepEqual(o, { hideDone: true, filter: { tags: ['a'], statuses: ['backlog'] } });
  assert.deepEqual(base, { hideDone: true, filter: { tags: ['a'] } }, 'the old options stay as they were');
  assert.equal(lookCount(o), 3);
  assert.deepEqual(clearFilter(o, 'tag'), { hideDone: true, filter: { statuses: ['backlog'] } });
  assert.deepEqual(clearFilter(clearFilter(o, 'tag'), 'status'), { hideDone: true, filter: {} });
}
// What is saved reads back.
{
  const o = toggleTag(togglePriority(toggleStatus(NO_LOOK, 'wip'), 2), 'home');
  assert.deepEqual(readLook({ [LOOK_KEY]: lookState(o) }), o);
}

// The words on a filter's row.
{
  assert.equal(filterSummary(NO_LOOK, 'status'), 'All');
  const o = toggleStatus(toggleStatus(NO_LOOK, 'done'), 'wip');
  assert.equal(filterSummary(o, 'status'), 'WIP, Done', 'in the panel\'s order, not the order tapped');
  assert.equal(filterSummary(togglePriority(NO_LOOK, 0), 'priority'), 'None');
  assert.equal(filterSummary(togglePriority(togglePriority(togglePriority(NO_LOOK, 3), 1), 2), 'priority'), '!1, !2 +1');
  assert.equal(filterSummary(toggleTag(NO_LOOK, 'home'), 'tag'), '#home');
  assert.equal(priorityTitle(0), 'None');
  assert.equal(priorityTitle(2), '!2');
  assert.equal(chosen(o, 'status', 'wip'), true);
  assert.equal(chosen(o, 'status', 'backlog'), false);
  assert.equal(chosen(toggleTag(NO_LOOK, 'Home'), 'tag', 'home'), true);
  assert.equal(chosen(togglePriority(NO_LOOK, 0), 'priority', 0), true, 'none is not mistaken for "nothing chosen"');
}

// The tags offered: most used first; a chosen tag the file no longer has is still there (to turn off).
{
  const uses = [{ key: 'a', name: 'A', count: 1 }, { key: 'b', name: 'b', count: 3 }, { key: 'c', name: 'c', count: 3 }];
  assert.deepEqual(tagChoices(uses, NO_LOOK).map((u) => u.name), ['b', 'c', 'A']);
  const gone = toggleTag(NO_LOOK, 'Old');
  assert.deepEqual(tagChoices(uses, gone).map((u) => [u.name, u.count]), [['b', 3], ['c', 3], ['A', 1], ['Old', 0]]);
  assert.deepEqual(tagChoices(uses, toggleTag(NO_LOOK, 'B')).map((u) => u.name), ['b', 'c', 'A'], 'a chosen tag the file has is not listed twice');
}

// The panel's options hide what does not fit and close up (the Modules page with Priority !1): the way to what fits stays, greyed.
{
  const node = (id: string, kids: RawTopic[] = []): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}) });
  const p1 = node('p1'); setPriority(p1, 1);
  const p2 = node('p2'); setPriority(p2, 2);
  const wip = node('wip'); setStatus(wip, 'wip', '2026-12-20');
  const tagged = node('tagged'); setTags(tagged, ['home']);
  const root = node('root', [node('kan', [p1, p2]), wip, tagged, node('plain')]);
  const shown = (o: ReturnType<typeof toggleTag>): string[] => {
    const r = hideView(root, root, o);
    const ids: string[] = [];
    const walk = (t: RawTopic): void => { ids.push(t.id); for (const c of t.children?.attached ?? []) walk(c); };
    walk(r.tree);
    return ids.sort();
  };
  const byPriority = togglePriority(NO_LOOK, 1);
  assert.deepEqual(shown(byPriority), ['kan', 'p1', 'root'], 'priority !1: the Node and the way to it');
  assert.deepEqual([...hideView(root, root, byPriority).grey], ['kan'], 'the way to it is greyed');
  assert.deepEqual(shown(toggleStatus(NO_LOOK, 'wip')), ['root', 'wip']);
  assert.deepEqual(shown(toggleTag(NO_LOOK, 'HOME')), ['root', 'tagged']);
  assert.deepEqual(shown(togglePriority(byPriority, 2)), ['kan', 'p1', 'p2', 'root'], 'two priorities: either fits');
  assert.deepEqual(shown(toggleTag(byPriority, 'home')), ['root'], 'a priority and a tag: a Node needs both');
  assert.deepEqual(shown(togglePriority(NO_LOOK, 0)), ['kan', 'plain', 'root', 'tagged', 'wip'], 'no priority: the Nodes with none (kan too)');
}
