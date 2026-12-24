// Random .md files through unfold and fold, with a fixed seed (from the review of 2026-12-23), shown as a note box, a
// branch and a board. A file that was not touched comes back byte for byte, also the second time; after one Node's title
// is changed, every other word is still in the .md or the .forma. Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached } from '../xmind';
import { docOf } from '../dockey';
import { docTopics, expandDoc, foldSheets, relinkDocs, wordsOf } from './fold';
import { noteOf, setNote } from '../note/model';

let seed = 7;
const rnd = (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (n: number): number => Math.floor(rnd() * n);
const pick = <T>(list: readonly T[]): T => list[ri(list.length)];
let used = 0;
const word = (): string => `w${used++}`;
const INDENT = ['', '', '', '  ', '    ', '\t', '   ', '        '];
const LEAD = ['', '', '- ', '- ', '* ', '+ ', '1. ', '2) ', '- [ ] ', '- [x] ', '- [/] ', '# ', '## ', '### ', '###### ', '> ', '| ', '```', '---', '***', '    ', '- - ', '1. - ', '#', '[ ] ', '<!-- x -->', '![[p.png]]', '[[a|b]] ', '\\- ', '-', '- #tag ', '  \t'];

function line(): string {
  const k = rnd();
  if (k < 0.12) return '';
  if (k < 0.15) return pick(['   ', '\t']);
  return pick(INDENT) + pick(LEAD) + (rnd() < 0.9 ? word() + (rnd() < 0.2 ? ` ${word()}` : '') : '') + (rnd() < 0.05 ? '  ' : '') + (rnd() < 0.03 ? ' |' : '');
}

function file(): string {
  let s = Array.from({ length: ri(12) }, line).join('\n');
  if (rnd() < 0.2) s = `---\ntags: [a]\n---\n${s}`;
  if (rnd() < 0.5) s += '\n';
  if (rnd() < 0.1) s = s.replace(/\n/g, '\r\n');
  return s;
}

const map = (view: string): RawSheet => ({ id: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [{ id: 'd', title: 'd', formaDoc: { file: 'd.md', view }, ...(view === 'note' ? { formaNote: true } : {}), ...(view === 'board' ? { formaBoard: true } : {}) } as RawTopic] } } } as RawSheet);

function open(folded: RawSheet, text: string, rev: number): RawSheet {
  const s = clone(folded);
  const t = docTopics([s]).find((x) => docOf(x)!.file === 'd.md')!;
  expandDoc(s, t, text, rev);
  relinkDocs([s]);
  return s;
}

function close(live: RawSheet): { sheet: RawSheet; text: string } {
  const sheet = clone(live);
  return { sheet, text: foldSheets([sheet])[0].text };
}

const words = (s: string): Set<string> => new Set(s.match(/w\d+/g) ?? []);

// (A paragraph "[ ] x" that becomes a list item has a real box then.)
const BOX = /^\[[ xX/]\]\s*/;
/** The Nodes of the file with their ids, words and notes, each once. */
const tree = (s: RawSheet): unknown => {
  const of = (t: RawTopic): unknown => [t.id, (t.title ?? '').trim().replace(BOX, '') || 'Untitled', wordsOf(noteOf(t)), attached(t).map(of)];
  return of(docTopics([s])[0]);
};

for (let round = 0; round < 3000; round++) {
  const view = pick(['note', 'branch', 'board']);
  const text = file();
  const why = (what: string): string => `round ${round} (${view}): ${what} ${JSON.stringify(text)}`;

  const first = open(map(view), text, 1), seen = tree(first);
  const folded = close(first);
  assert.equal(folded.text, text, why('an untouched file changed'));
  const live = open(folded.sheet, text, 2);
  if (view !== 'note') assert.deepEqual(tree(live), seen, why('opened again it is another tree'));
  assert.equal(close(live).text, text, why('the file changed the second time'));
  if (view === 'note') continue;

  const nodes: RawTopic[] = [];
  const walk = (t: RawTopic): void => { nodes.push(t); attached(t).forEach(walk); };
  attached(docTopics([live])[0]).forEach(walk);
  if (nodes.length === 0) continue;
  const edited = pick(nodes);
  const old = words(edited.title ?? '');
  edited.title = 'ZZZ';
  const now = tree(live);
  const after = close(live);
  const kept = words(`${after.text}\n${JSON.stringify(after.sheet)}`);
  const lost = [...words(text)].filter((w) => !kept.has(w) && !old.has(w));
  assert.deepEqual(lost, [], why('words are gone after one title edit'));
  assert.deepEqual(tree(open(after.sheet, after.text, 3)), now, why('opened again after the edit it is another tree'));
}

// Nodes added, moved, taken out and given other notes, three saves: every Node has its note once, in the file or beside it.
for (let round = 0; round < 1500; round++) {
  const view = pick(['branch', 'board']);
  let text = file();
  const start = text, log: string[] = [];
  let s = open(map(view), text, 1);
  for (let save = 0; save < 3; save++) {
    const all: { t: RawTopic; up: RawTopic }[] = [];
    const walk = (up: RawTopic): void => attached(up).forEach((t) => { all.push({ t, up }); walk(t); });
    const top = docTopics([s])[0];
    walk(top);
    const { t, up } = all.length ? pick(all) : { t: top, up: top };
    const add = (to: RawTopic, x: RawTopic): void => { to.children = { ...to.children, attached: [...attached(to), x] }; };
    const what = pick(['child', 'note', 'move', 'delete', 'none']);
    log.push(`${what} ${t.id === top.id ? 'top' : t.title}`);
    if (what === 'child') add(t, { id: `new${save}`, title: word() });
    else if (what === 'note') setNote(t, pick([`${word()}`, `- ${word()}`, `# ${word()}\n${word()}`, `${word()}\n\n  ${word()}`, '']));
    else if (t !== top && (what === 'move' || what === 'delete')) {
      up.children!.attached = attached(up).filter((x) => x !== t);
      if (what === 'move') add(top, t);
    }
    const now = tree(s), done = close(s);
    s = open(done.sheet, done.text, save + 2);
    text = done.text;
    assert.deepEqual(tree(s), now, `round ${round} (${view}): ${log.join(', ')} ${JSON.stringify(start)} -> ${JSON.stringify(text)}`);
  }
}
