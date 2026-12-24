// Two devices change the same map at random, with Nodes that become .md files, come back, are shown another way and are
// dragged in and out (EM4), and given times, tags and statuses, then the two maps are merged: every word, time and tag is
// in the merged map, in a file it shows, or in the copy that is kept. Two devices that only changed cards, and not the
// same ones, never clash, and where nothing is said no Node is there twice. An .md that both changed is merged by its lines (linemerge.fuzz.test.ts).
// Run with `npm test`; N=<rounds> for more.
import assert from 'node:assert/strict';
import { type RawSheet, type RawTopic, type XmindDoc, attached, detachedOf, findTopic } from '../xmind';
import { clone } from '../core/ids';
import { docOf, openOf } from '../dockey';
import { letGoOfDoc, settleDocs } from '../docsettle';
import { deleteTopics, moveTopic } from '../edit';
import { docTopics, expandDoc, foldSheets, placesOf, under } from './fold';
import { isLeafTask, setStatus } from '../board/model';
import { addDays } from '../core/days';
import { setWhen, whenOf } from '../when';
import { mergeLines } from './linemerge';
import { canMakeDoc, makeDoc, showAs, takeDoc } from './makedoc';
import { type Side, mergeMaps } from './merge';

let seed = 1;
const below = (n: number): number => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const pick = <T>(list: T[]): T => list[below(list.length)];
const rules = { resolve: () => null, textFor: (p: string) => p };
const plain = (t: string, w?: number): { w: number; h: number; lines: string[] } => ({ w: w ?? 50, h: 20, lines: t.split('\n') });

/** Each Node is one word (w1q) that is nowhere else, and so is each tag (tag2q); each time is a day that is nowhere else. */
let count = 0;
const word = (): string => `w${++count}q`;
const words = (x: unknown): Set<string> => new Set(JSON.stringify(x).match(/\b(?:w|tag)\d+q\b|"start":"[\d-]+"/g) ?? []);
const day = (): string => addDays('2027-01-01', ++count);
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
const cards = new Set<string>(); // the Nodes a device changed, when that is all it did
let only = true;
let calm = false; // a round in which nothing else is done
function edit(s: RawSheet, who: string): void {
  const before = clone(s), nodes = all(s).filter((t) => t !== s.rootTopic);
  const t = (below(2) && findTopic(s.rootTopic, last)) || pick(nodes);
  if (!t) return;
  last = t.id;
  const doc = docOf(t), note = doc?.view === 'note' || t.formaNote === true, name = t.title;
  const say = (what: string, same = false): void => { log.push(`${who}: ${what}`); if (same) cards.add(t.id); else only = false; };
  switch (calm ? pick([0, 9, 10, 11, 12, 13]) : below(14)) {
    case 9: case 10: {
      const was = whenOf(t), start = day();
      if (was && 'start' in was) gone.add(`"start":"${was.start}"`);
      setWhen(t, { start, end: start });
      say(`${name} on ${start}`, true);
      break;
    }
    case 11: case 12: { const tag = `tag${++count}q`; t.labels = [...((t.labels as string[] | undefined) ?? []), tag]; say(`${name} has the tag ${tag}`, true); break; }
    case 13: if (!note && isLeafTask(t)) { const to = pick(['backlog', 'wip', 'done'] as const); setStatus(t, to, day()); say(`${name} is ${to}`, true); } break;
    case 0: if (!note) { words(name ?? '').forEach((x) => gone.add(x)); t.title = word(); say(`${name} is now ${t.title}`, true); } break;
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

let rounds = 0, quiet = 0;
for (let i = 1; i <= Number(process.env.N ?? 1500); i++) {
  seed = i * 7919; count = 0; log = []; last = '';
  const start: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: {
    attached: [node(node(), node(node())), node(node())],
    detached: [{ ...node(node(), node()), position: { x: 1, y: 1 } }, { ...node(), position: { x: 5, y: 5 } }],
  } } };
  calm = false;
  // (Every other round the two devices have a file with cards to change from the start.)
  if (i % 2) {
    const before = clone(start), { id } = pick([...attached(start.rootTopic), detachedOf(start.rootTopic)[0]]);
    takeDoc(start, makeDoc(start, id, `${id}.md`, 'M.forma', 'M.forma', rules, () => 1)!.sheet, id);
    settleDocs(before, start, 'M.forma', plain, rules);
    log.push(`before: ${id} is a file`);
  }
  for (let k = below(3); k > 0; k--) edit(start, 'before');
  gone.clear();
  calm = i % 4 === 1;
  const base = save(start, {});
  const did: { cards: Set<string>; only: boolean }[] = [];
  const device = (who: Side): Disk => {
    const m = open(base);
    cards.clear();
    only = true;
    if (calm) last = ''; // (each its own cards)
    for (let k = 1 + below(3); k > 0; k--) edit(m, who);
    did.push({ cards: new Set(cards), only });
    return save(m, base.files);
  };
  const mine = device('mine'), theirs = device('theirs');
  const apart = did.every((d) => d.only) && ![...did[0].cards].some((id) => did[1].cards.has(id));
  const places = placesOf([open(base)]), inFiles = did.map((d) => new Set([...d.cards].map((id) => places.get(id)).filter((f) => f)));
  if (apart && [...inFiles[0]].some((f) => inFiles[1].has(f))) quiet++;
  const changed = (d: Disk): string[] => Object.keys(d.files).filter((f) => d.files[f] !== base.files[f]);
  const byMine = changed(mine), byTheirs = changed(theirs);
  rounds++;
  const doc = (d: Disk): XmindDoc => ({ entries: {}, sheets: [clone(d.sheet)] });
  const inMine = words(open(mine)), inTheirs = words(open(theirs));
  for (const later of ['mine', 'theirs'] as Side[]) {
    const r = mergeMaps(doc(base), doc(mine), doc(theirs), later);
    const files = { ...base.files }, copies: string[] = []; // (an .md whose same line both changed: the text that lost is in a copy)
    for (const f of new Set([...byMine, ...byTheirs])) {
      if (!byMine.includes(f) || !byTheirs.includes(f)) { files[f] = (byMine.includes(f) ? mine : theirs).files[f]; continue; }
      const l = mergeLines(base.files[f] ?? null, mine.files[f], theirs.files[f], later);
      files[f] = l.text;
      if (l.lost) copies.push((l.lost === 'mine' ? mine : theirs).files[f]);
    }
    const say = `round ${i}, ${later} is later: ${log.join('; ')}`;
    const now = open({ sheet: r.doc.sheets[0], files }), merged = words(now);
    // Nothing is said, so nothing is there twice.
    const titles = all(now).flatMap((t) => String(t.title ?? '').match(/\bw\d+q\b/g) ?? []);
    if (r.clashes.length + copies.length === 0) assert.deepEqual(titles.filter((x, k) => titles.indexOf(x) !== k), [], `twice, ${say}`);
    const kept = new Set([...merged, ...words(copies), ...(r.keep.includes('mine') ? inMine : []), ...(r.keep.includes('theirs') ? inTheirs : [])]);
    assert.deepEqual([...inMine, ...inTheirs].filter((x) => !kept.has(x) && !gone.has(x)), [], `lost, ${say}`);
    if (apart) assert.deepEqual([r.clashes, r.keep, [...inMine, ...inTheirs].filter((x) => !merged.has(x) && !gone.has(x))], [[], [], []], `other cards only, ${say}`);
    // The Nodes that both still have are in the merged map itself, unless each made or changed files of its own (then the copy may have them).
    if (byMine.length === 0 || byTheirs.length === 0) assert.deepEqual([...inMine].filter((x) => x.startsWith('w') && inTheirs.has(x) && !merged.has(x) && !gone.has(x)), [], `not in the map, ${say}`);
  }
}
assert.ok(rounds > 500 && quiet > 25, `${rounds} rounds, ${quiet} of them with other cards of the same file only`);
console.log('merging maps with .md files at random ok');
