// The links when files move (moves/links.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { type Changed, type LinkFormat, Paths, type Relink, concerned, linkWords, relinkSheets, relinkText, sheetWords } from './links';
import { type Move, movedBy, reversed } from './plan';

const move = (from: string, to: string, dir = false): Move => ({ from, to, dir });
const setup = (files: string[], moves: Move[], format: LinkFormat = 'shortest'): Relink =>
  ({ before: new Paths(files), after: new Paths(files.map((f) => movedBy(f, moves))), moves, format });

// ---- what a link's words mean
{
  const p = new Paths(['Plan.md', 'Trips/Plan.md', 'Trips/Rome.forma', 'Trips/Deep/Rome.md', 'pics/a (1).png', 'v1.2.md', 'Ä.md']);
  for (const [name, from, to] of [
    ['Plan', 'x.md', 'Plan.md'], ['Plan', 'Trips/x.md', 'Trips/Plan.md'], ['plan.MD', 'x.md', 'Plan.md'], ['Trips/Plan', 'x.md', 'Trips/Plan.md'],
    ['Rome', 'x.md', 'Trips/Deep/Rome.md'], ['Rome.forma', 'x.md', 'Trips/Rome.forma'], ['Deep/Rome', 'x.md', 'Trips/Deep/Rome.md'],
    ['../Plan', 'Trips/x.md', 'Plan.md'], ['./Plan', 'Trips/x.md', 'Trips/Plan.md'], ['/Plan', 'Trips/x.md', 'Plan.md'], ['v1.2', 'x.md', 'v1.2.md'],
    ['a (1).png', 'x.md', 'pics/a (1).png'], ['A\u0308', 'x.md', 'Ä.md'], ['No', 'x.md', null], ['', 'x.md', null], ['ips/Plan', 'x.md', null],
  ] as const) assert.equal(p.find(name, from), to, `${name} from ${from}`);
}

// ---- a property in '...' with a name that has an apostrophe: the file is one whose links follow
{
  const r = setup(["It's.md", 'n.md'], [move("It's.md", 'Its.md')]), text = "---\nup: '[[It''s]]'\n---\nx";
  assert.deepEqual([...linkWords(text)], ["It's"]);
  assert.equal(concerned({ words: [...linkWords(text)], docs: [] }, 'n.md', r), 'links');
  assert.equal(relinkText(text, 'n.md', 'n.md', r), "---\nup: '[[Its]]'\n---\nx");
}

// ---- only what would lead elsewhere is changed
{
  const files = ['a/Plan.md', 'b/Other.md', 'Home.md'];
  const r = setup(files, [move('a/Plan.md', 'b/Plan.md')]);
  const say = (t: string): string => relinkText(t, 'Home.md', 'Home.md', r);
  assert.equal(say('[[Plan]] [[Plan|the plan]] [[Plan#Day 1]]'), '[[Plan]] [[Plan|the plan]] [[Plan#Day 1]]', 'one file of that name: found wherever it is');
  assert.equal(say('[[a/Plan#^k3|x]] ![[a/Plan]] [x](a/Plan.md#Day%201) [y](<a/Plan.md>)'), '[[Plan#^k3|x]] ![[Plan]] [x](Plan.md#Day%201) [y](<Plan.md>)');
  assert.equal(say('[z](https://a/Plan.md) [[Nothing]] [[#^k3]] [q](#a)'), '[z](https://a/Plan.md) [[Nothing]] [[#^k3]] [q](#a)');
  assert.equal(say('| [[a/Plan\\|x]] |'), '| [[Plan\\|x]] |', 'the bar in a table stays escaped');
}

// ---- code is shown as it was written
{
  const r = setup(['a/Plan.md', 'Home.md'], [move('a/Plan.md', 'b/Plan.md')]);
  const code = '`[[a/Plan]]` and\n```\n[[a/Plan]]\n```\n  ~~~ts\n[x](a/Plan.md)\n  ~~~\n';
  assert.equal(relinkText(`${code}[[a/Plan]]\n\`\`\`\n[[a/Plan]]`, 'Home.md', 'Home.md', r), `${code}[[Plan]]\n\`\`\`\n[[a/Plan]]`);
}

// ---- several of one name: the path is written
{
  const r = setup(['a/Plan.md', 'c/Plan.md', 'Home.md'], [move('a/Plan.md', 'b/Plan.md')]);
  assert.equal(relinkText('[[a/Plan]] [[c/Plan]] [[Plan]]', 'Home.md', 'Home.md', r), '[[b/Plan]] [[c/Plan]] [[Plan]]');
  // One that comes gives a bare name another meaning: the link that has it goes on to where it led.
  const s = setup(['Plan.md', 'x/Home.md', 'y/Plan.md'], [move('y/Plan.md', 'x/Plan.md')]);
  assert.equal(relinkText('[[Plan]]', 'x/Home.md', 'x/Home.md', s), '[[/Plan]]', 'the one beside it would be found first');
}

// ---- a renamed file, and Obsidian's settings
{
  const files = ['a/Old.md', 'a/b/Home.md', 'Map.forma'];
  const text = '[[Old]] [x](Old.md) [[Map.forma#^n1]] [[Map]]';
  const moves = [move('a/Old.md', "a/Bob's (new) 50%.md"), move('Map.forma', 'Trips.forma')];
  assert.equal(relinkText(text, 'a/b/Home.md', 'a/b/Home.md', setup(files, moves)), "[[Bob's (new) 50%]] [x](Bob's%20%28new%29%2050%25.md) [[Trips.forma#^n1]] [[Trips.forma]]");
  assert.equal(relinkText(text, 'a/b/Home.md', 'a/b/Home.md', setup(files, moves, 'relative')), "[[../Bob's (new) 50%]] [x](../Bob's%20%28new%29%2050%25.md) [[../../Trips.forma#^n1]] [[../../Trips.forma]]");
  assert.equal(relinkText('[[Old]]', 'a/b/Home.md', 'a/b/Home.md', setup(files, moves, 'absolute')), "[[a/Bob's (new) 50%]]");
}

// ---- properties: a link in '...' keeps the text readable as YAML
{
  const r = setup(['Old.md', 'Home.md'], [move('Old.md', "Bob's.md")]);
  assert.equal(relinkText("---\nup: '[[Old]]'\nto: \"[[Old]]\"\n---\n'[[Old]]'", 'Home.md', 'Home.md', r), "---\nup: '[[Bob''s]]'\nto: \"[[Bob's]]\"\n---\n'[[Bob's]]'");
}

// ---- the moved file's own ./ and ../
{
  const files = ['a/Plan.md', 'a/pic.png', 'a/Side.md', 'Top.md'];
  const r = setup(files, [move('a/Plan.md', 'b/c/Plan.md'), move('a/Side.md', 'b/c/Side.md')]);
  assert.equal(relinkText('![](./pic.png) [t](../Top.md) [[./Side]] [[pic.png]]', 'a/Plan.md', 'b/c/Plan.md', r), '![](../../a/pic.png) [t](../../Top.md) [[./Side]] [[pic.png]]');
  // A folder that moves: what is in it still finds each other, and is not written.
  const f = setup(files, [move('a', 'z/a', true)]);
  assert.equal(concerned({ words: ['./pic.png', 'a/pic.png'.slice(2), 'Side'], docs: [] }, 'a/Plan.md', f), null);
  assert.equal(relinkText('[t](../Top.md) [[a/Side]]', 'a/Plan.md', 'z/a/Plan.md', f), '[t](../../Top.md) [[a/Side]]', 'the end of a path finds it still');
}

// ---- taken back: the same words again, also where others would do
{
  const files = ['a/Plan.md', 'Home.md'], moves = [move('a/Plan.md', 'b/Plan.md')];
  const text = '[[a/Plan]] [p](a/Plan.md) [[Plan]]', changed: Changed = [];
  const moved = relinkText(text, 'Home.md', 'Home.md', setup(files, moves), changed);
  assert.equal(moved, '[[Plan]] [p](Plan.md) [[Plan]]');
  assert.deepEqual(changed, [['a/Plan', 'Plan'], ['a/Plan.md', 'Plan.md']]);
  const now = files.map((f) => movedBy(f, moves));
  assert.equal(relinkText(`${moved} typed since`, 'Home.md', 'Home.md', setup(now, reversed(moves)), [], changed), '[[a/Plan]] [p](a/Plan.md) [[a/Plan]] typed since');
}

// ---- a Forma file: every text, also what is kept folded, and the .md files it shows
{
  const moves = [move('a/Plan.md', 'b/Plan.md')];
  const r = setup(['a/Plan.md', 'Map.forma'], moves);
  const sheets = [{ rootTopic: { title: '[[a/Plan]]', notes: { plain: { content: 'see ![[a/Plan]]' } }, children: { attached: [
    { title: 'x', formaDoc: { file: 'a/Plan.md', view: 'note', title: '[[a/Plan]]', draft: { text: '[[a/Plan]]' } } },
    { title: 'y', formaKeep: { v: 1, lines: [{ n: 0, h: 'k', id: 'q', nt: '[[a/Plan]]', more: { formaDoc: { file: 'a/Plan.md', view: 'note' } } }] } },
  ] } } }];
  const docs = new Set<string>();
  assert.deepEqual([...sheetWords(sheets, docs)], ['a/Plan']);
  assert.deepEqual([...docs], ['a/Plan.md']);
  assert.equal(relinkSheets(sheets, 'Map.forma', 'Map.forma', r), true);
  const text = JSON.stringify(sheets);
  assert.equal(text.split('a/Plan').length - 1, 1, 'only the draft, which is a text of the .md');
  assert.equal(relinkSheets(sheets, 'Map.forma', 'Map.forma', r), false, 'and nothing more the next time');
  // Unfolded: the text belongs to the .md, which is written itself.
  const open = [{ rootTopic: { title: '[[a/Plan]]', notes: { plain: { content: '[[a/Plan]]' } }, formaDoc: { file: 'b/Plan.md', view: 'note' }, formaDocOpen: { rev: 1 } } }];
  assert.equal(relinkSheets(open, 'Map.forma', 'Map.forma', r), false);
}

// ---- which files are written at all
{
  const r = setup(['a/Plan.md', 'Home.md'], [move('a/Plan.md', 'b/Plan.md')]);
  assert.equal(concerned({ words: [...linkWords('[[Plan]] [a](https://x.y)')], docs: [] }, 'Home.md', r), null);
  assert.equal(concerned({ words: [...linkWords('[x](a/Plan.md)')], docs: [] }, 'Home.md', r), 'links');
  assert.equal(concerned({ words: [], docs: ['a/Plan.md'] }, 'Map.forma', r), 'docs');
}

console.log('moves/links: ok');
