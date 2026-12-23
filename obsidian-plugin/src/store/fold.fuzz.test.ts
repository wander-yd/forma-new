// Random .md files through unfold and fold, with a fixed seed (from the review of 2026-12-23), shown as a note box, a
// branch and a board. A file that was not touched comes back byte for byte, also the second time; after one Node's title
// is changed, every other word is still in the .md or the .forma. Run with `npm test`.
import assert from 'node:assert/strict';
import { clone } from '../core/ids';
import { type RawSheet, type RawTopic, attached } from '../xmind';
import { docOf } from '../dockey';
import { docTopics, expandDoc, foldSheets, relinkDocs } from './fold';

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

for (let round = 0; round < 3000; round++) {
  const view = pick(['note', 'branch', 'board']);
  const text = file();
  const why = (what: string): string => `round ${round} (${view}): ${what} ${JSON.stringify(text)}`;

  const folded = close(open(map(view), text, 1));
  assert.equal(folded.text, text, why('an untouched file changed'));
  const live = open(folded.sheet, text, 2);
  assert.equal(close(live).text, text, why('the file changed the second time'));
  if (view === 'note') continue;

  const nodes: RawTopic[] = [];
  const walk = (t: RawTopic): void => { nodes.push(t); attached(t).forEach(walk); };
  attached(docTopics([live])[0]).forEach(walk);
  if (nodes.length === 0) continue;
  const edited = pick(nodes);
  const old = words(edited.title ?? '');
  edited.title = 'ZZZ';
  const after = close(live);
  const kept = words(`${after.text}\n${JSON.stringify(after.sheet)}`);
  const lost = [...words(text)].filter((w) => !kept.has(w) && !old.has(w));
  assert.deepEqual(lost, [], why('words are gone after one title edit'));
  open(after.sheet, after.text, 3); // and it opens again
}
