// Quick keys on hover (I1): which key means what, which Nodes it acts on, what they become. Run with `npm test`.
import assert from 'node:assert/strict';
import { RawTopic } from './xmind';
import { TASK_KEY } from './board/model';
import { setPriority } from './board/priority';
import { HoverChange, KeyLike, hoverChange, hoverKeyOf, targetIds } from './hoverkeys';

const key = (code: string, more: Partial<KeyLike> = {}): KeyLike => ({ code, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...more });

// ------------------------------------------------ the keys

assert.deepEqual(hoverKeyOf(key('Digit1')), { do: 'priority', priority: 1 });
assert.deepEqual(hoverKeyOf(key('Digit3')), { do: 'priority', priority: 3 });
assert.deepEqual(hoverKeyOf(key('Numpad2')), { do: 'priority', priority: 2 }, 'the number pad too');
assert.deepEqual(hoverKeyOf(key('Digit0')), { do: 'priority', priority: 0 }, '0 clears');
assert.deepEqual(hoverKeyOf(key('KeyB')), { do: 'status', status: 'backlog' });
assert.deepEqual(hoverKeyOf(key('KeyW')), { do: 'status', status: 'wip' });
assert.deepEqual(hoverKeyOf(key('KeyD')), { do: 'status', status: 'toggle-done' });
assert.deepEqual(hoverKeyOf(key('KeyT')), { do: 'tags' });
assert.equal(hoverKeyOf(key('Digit4')), null, 'no priority 4');
assert.equal(hoverKeyOf(key('KeyX')), null, 'other letters stay free');
assert.equal(hoverKeyOf(key('Tab')), null);
// A layout-free key: the place on the keyboard counts, not the letter it types (a Chinese keyboard is on).
assert.deepEqual(hoverKeyOf({ ...key('KeyD'), ...({ key: '在' } as object) }), { do: 'status', status: 'toggle-done' });
// Never with a modifier (Ctrl+1 is the to-do key in a note, Ctrl+D etc. are Obsidian's), a held key or a word being composed.
for (const m of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey'] as const) assert.equal(hoverKeyOf(key('Digit1', { [m]: true })), null, `${m} held`);
assert.equal(hoverKeyOf(key('KeyD', { repeat: true })), null, 'a held key acts once');
assert.equal(hoverKeyOf(key('KeyD', { isComposing: true })), null, 'composing');
assert.equal(hoverKeyOf(key('KeyD', { keyCode: 229 })), null, 'composing (old browsers)');

// ------------------------------------------------ the target

assert.deepEqual(targetIds('a', []), ['a'], 'the one under the mouse');
assert.deepEqual(targetIds('a', ['b']), ['a'], 'a one outside the selection acts alone');
assert.deepEqual(targetIds('a', ['b', 'a']), ['b', 'a'], 'a one in the selection takes the whole selection');
assert.deepEqual(targetIds(null, ['b', 'c']), ['b', 'c'], 'nothing under the mouse: the selection');
assert.deepEqual(targetIds(null, []), []);

// ------------------------------------------------ what changes

const leaf = (id: string, extra: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...extra });
const note: RawTopic = { id: 'note', title: 'a note', notes: { plain: { content: 'words' } } };
const root: RawTopic = {
  id: 'root', title: 'Central',
  children: { attached: [leaf('a'), leaf('b'), leaf('done', { [TASK_KEY]: { status: 'done' } }), leaf('p2', { markers: [{ markerId: 'priority-2' }] })], detached: [note] },
};
const ids = (c: HoverChange | null): string[] | null => (c ? c.ids : null);

// Priority: set, toggle off when all have it, 0 clears.
assert.deepEqual(hoverChange(root, { do: 'priority', priority: 1 }, ['a']), { do: 'priority', priority: 1, ids: ['a'] });
assert.deepEqual(hoverChange(root, { do: 'priority', priority: 2 }, ['p2']), { do: 'priority', priority: 0, ids: ['p2'] }, 'the same key again removes it');
assert.deepEqual(hoverChange(root, { do: 'priority', priority: 2 }, ['a', 'p2']), { do: 'priority', priority: 2, ids: ['a', 'p2'] }, 'a mix: all get it');
assert.deepEqual(hoverChange(root, { do: 'priority', priority: 0 }, ['p2']), { do: 'priority', priority: 0, ids: ['p2'] });
assert.equal(hoverChange(root, { do: 'priority', priority: 1 }, ['root']), null, 'the central Node takes no priority');
assert.equal(hoverChange(root, { do: 'priority', priority: 1 }, ['note']), null, 'a note box takes no priority');
assert.deepEqual(ids(hoverChange(root, { do: 'priority', priority: 1 }, ['root', 'a', 'note'])), ['a'], 'only those that can');

// Status: B and W set; D toggles with Backlog.
assert.deepEqual(hoverChange(root, { do: 'status', status: 'wip' }, ['a']), { do: 'status', status: 'wip', ids: ['a'] });
assert.deepEqual(hoverChange(root, { do: 'status', status: 'backlog' }, ['done']), { do: 'status', status: 'backlog', ids: ['done'] });
assert.deepEqual(hoverChange(root, { do: 'status', status: 'toggle-done' }, ['a']), { do: 'status', status: 'done', ids: ['a'] });
assert.deepEqual(hoverChange(root, { do: 'status', status: 'toggle-done' }, ['done']), { do: 'status', status: 'backlog', ids: ['done'] }, 'D on Done goes to Backlog');
assert.deepEqual(hoverChange(root, { do: 'status', status: 'toggle-done' }, ['a', 'done']), { do: 'status', status: 'done', ids: ['a', 'done'] }, 'a mix: all Done');
assert.equal(hoverChange(root, { do: 'status', status: 'wip' }, ['root']), null, 'the central Node takes no status');
assert.equal(hoverChange(root, { do: 'status', status: 'wip' }, ['note']), null, 'a note box takes no status');
assert.equal(hoverChange(root, { do: 'status', status: 'wip' }, []), null, 'nothing to act on');
assert.equal(hoverChange(root, { do: 'status', status: 'wip' }, ['gone']), null, 'an id that is not there');

// Tags: any Node, the central Node and a note box.
assert.deepEqual(hoverChange(root, { do: 'tags' }, ['a', 'note', 'root']), { do: 'tags', ids: ['a', 'note', 'root'] });
assert.equal(hoverChange(root, { do: 'tags' }, []), null);

// setPriority is what the screen runs: 2 then 2 again ends at none.
{
  const t = leaf('x');
  setPriority(t, 2);
  const c = hoverChange({ ...root, children: { attached: [t] } }, { do: 'priority', priority: 2 }, ['x']);
  assert.equal(c?.do === 'priority' ? c.priority : -1, 0);
}
console.log('hoverkeys: ok');
