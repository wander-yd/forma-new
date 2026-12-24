// Two devices change the same map at random, with Nodes that become .md files, come back, are shown another way and are
// dragged in and out (EM4), then the two maps are merged: every word is in the merged map, in a file it shows, or in the
// copy that is kept. A round whose .md both changed is left out: that file is merged by its lines (linemerge.fuzz.test.ts).
// Run with `npm test`; N=<rounds> for more.
import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, type XmindDoc, attached, detachedOf, findTopic } from '../xmind';
import { clone } from '../core/ids';
import { docOf, openOf } from '../dockey';
import { letGoOfDoc, settleDocs } from '../docsettle';
import { deleteTopics, moveTopic } from '../edit';
import { docTopics, expandDoc, foldSheets, under } from './fold';
import { canMakeDoc, makeDoc, showAs, takeDoc } from './makedoc';
import { type Side, mergeMaps } from './merge';

let seed = 1;
const below = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = <T>(list: T[]): T => list[below(list.length)];
const rules = { resolve: () => null, textFor: (p: string) => p };
const plain = (t: string, w?: number): { w: number; h: number; lines: string[] } => ({ w: w ?? 50, h: 20, lines: t.split('\n') });

/** Each Node is one word that is nowhere else. */
let count = 0;
const word = (): string => `w${++count}q`;
const words = (x: unknown): Set<string> => new Set(JSON.stringify(x).match(/w\d+q/g) ?? []);
const node = (...kids: RawTopic[]): RawTopic => { const title = word(); return { id: `i${title}`, title, ...(kids.length ? { children: { attached: kids } } : {}) }; };
const all = (s: RawSheet): RawTopic[] => { const out: RawTopic[] = []; const visit = (t: RawTopic): void => { out.push(t); under(t).forEach(visit); }; visit(s.rootTopic); return out; };

/** A map as saved, and the .md files. */
interface Disk { sheet: RawSheet; files: Record<string, string> }
function open(d: Disk): RawSheet {
  const s = clone(d.sheet);
  for (;;) {
    const t = docTopics([s]).find((x) => !openOf(x) && d.files[docOf(x)!.file] !== undefined);
    if (!t) return s;
    expandDoc(s, t, d.files[docOf(t)!.file], 1);
  }
}
function save(s: RawSheet, files: Record<string, string>): Disk {
  const sheet = clone(s), out = { ...files };
  for (const f of foldSheets([sheet])) out[f.file] = f.text;
  return { sheet, files: out };
}

let log: string[] = [], last = '';
const gone = new Set<string>(); // what someone deleted or typed over
function edit(s: RawSheet, who: string): void {
  const before = clone(s), nodes = all(s).filter((t) => t !== s.rootTopic);
  const t = (below(2) && findTopic(s.rootTopic, last)) || pick(nodes);
  if (!t) return;
  last = t.id;
  const doc = docOf(t), note = doc?.view === 'note' || t.formaNote === true, name = t.title;
  const say = (what: string): void => { log.push(`${who}: ${what}`); };
  switch (below(9)) {
    case 0: if (!note) { words(name ?? '').forEach((x) => gone.add(x)); t.title = word(); say(`${name} is now ${t.title}`); } break;
    case 1: if (!note) { const kid = node(); t.children = { ...t.children, attached: [...attached(t), kid] }; say(`${kid.title} under ${name}`); } break;
    case 2: if (below(2)) { words(t).forEach((x) => gone.add(x)); deleteTopics(s.rootTopic, [t.id]); say(`${name} deleted`); } break;
    case 3: case 4: {
      const to = pick(all(s));
      if (note || docOf(to)?.view === 'note' || to.formaNote || !moveTopic(s.rootTopic, t.id, to.id, below(attached(to).length + 1))) break;
      delete t.position;
      say(`${name} into ${to.title}`);
      break;
    }
    case 5: case 6: {
      const made = !note && canMakeDoc(s.rootTopic, t.id) ? makeDoc(s, t.id, `${t.id}.md`, 'M.forma', 'M.forma', rules, () => 1) : null;
      if (made) { takeDoc(s, made.sheet, t.id); say(`${name} is a file`); }
      break;
    }
    case 7: if (doc) { letGoOfDoc(t); say(`${name} brought back`); } break;
    default: {
      const view = note ? 'branch' : 'note';
      if (!doc || (!note && (!detachedOf(s.rootTopic).includes(t) || docTopics([{ id: '', rootTopic: t }]).length > 1))) break;
      if (showAs(s, t, view)) say(`${name} shown as ${view}`);
    }
  }
  settleDocs(before, s, 'M.forma', plain, rules);
}

let rounds = 0;
for (let i = 1; i <= Number(process.env.N ?? 1200); i++) {
  seed = i * 7919; count = 0; log = []; last = '';
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: {
    attached: [node(node(), node(node())), node(node())],
    detached: [{ ...node(node(), node()), position: { x: 1, y: 1 } }, { ...node(), position: { x: 5, y: 5 } }],
  } } };
  for (let k = below(3); k > 0; k--) edit(start, 'before');
  gone.clear();
  const base = save(start, {});
  const device = (who: Side): Disk => { const s = open(base); for (let k = 1 + below(3); k > 0; k--) edit(s, who); return save(s, base.files); };
  const mine = device('mine'), theirs = device('theirs');
  const changed = (d: Disk): string[] => Object.keys(d.files).filter((f) => d.files[f] !== base.files[f]);
  const byMine = changed(mine), byTheirs = changed(theirs);
  if (byMine.some((f) => byTheirs.includes(f))) continue;
  rounds++;
  const files = { ...base.files };
  for (const [d, list] of [[mine, byMine], [theirs, byTheirs]] as const) for (const f of list) files[f] = d.files[f];
  const doc = (d: Disk): XmindDoc => ({ entries: {}, sheets: [clone(d.sheet)] });
  const inMine = words(open(mine)), inTheirs = words(open(theirs));
  for (const later of ['mine', 'theirs'] as Side[]) {
    const r = mergeMaps(doc(base), doc(mine), doc(theirs), later);
    const say = `round ${i}, ${later} is later: ${log.join('; ')}`;
    const merged = words(open({ sheet: r.doc.sheets[0], files }));
    const kept = new Set([...merged, ...(r.keep.includes('mine') ? inMine : []), ...(r.keep.includes('theirs') ? inTheirs : [])]);
    assert.deepEqual([...inMine, ...inTheirs].filter((x) => !kept.has(x) && !gone.has(x)), [], `lost, ${say}`);
    // What both still have is in the merged map itself, unless each made or changed files of its own (then the copy may have it).
    if (byMine.length === 0 || byTheirs.length === 0) assert.deepEqual([...inMine].filter((x) => inTheirs.has(x) && !merged.has(x) && !gone.has(x)), [], `not in the map, ${say}`);
  }
}
assert.ok(rounds > 500);
console.log('merging maps with .md files at random ok');
