// What "Back to note" keeps (docs/design/kanban-notebox-roundtrip.md, PR 6a): a branch that folds into a note and
// is turned into a map again comes back with its statuses, Reference, manual status, order, priority, fold, ids
// and connections, also after the note's text was edited. What finds no line any more is never dropped: it
// stays with the Node until it is brought back as a card. Run with `npm test`.

import assert from 'node:assert/strict';
import { ViewHost } from '../viewhost';
import { RawSheet, RawTopic, XmindDoc, attached, findTopic } from '../xmind';
import { isNoteAt, noteOf, noteText, setNoteText, textToNote, splitBoard, turnIntoBoard, turnIntoMap, turnIntoNote, turnIntoTopic } from './index';
import { KEEP_KEY, keptOf, restoreKept, waitingCount } from './keep';
import { TASK_KEY, manualOf, rolledStatus, setManual, setReference, setStatus, statusOf, taskOf } from '../board/model';
import { writeCard } from '../board/cards';
import { setSprint, sprintOf } from '../sprint/model';
import { NOTE_SAMPLES } from '../note.samples';

const DAY = '2026-12-14';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

function sheetWith(floating: RawTopic[], main: RawTopic[] = []): RawSheet {
  const root: RawTopic = { id: 'root', title: 'Central' };
  floating.forEach((t, i) => { t.position ??= { x: 0, y: i * 400 }; });
  root.children = { attached: main, detached: floating };
  return { id: 'sheet', title: 'Sheet', rootTopic: root } as unknown as RawSheet;
}

/** The first Node under the sheet's root (floating ones too) with this title. */
function byTitle(sheet: RawSheet, title: string, nth = 0): RawTopic {
  const found: RawTopic[] = [];
  const walk = (t: RawTopic): void => {
    if (t.title === title) found.push(t);
    for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) (list as RawTopic[]).forEach(walk);
  };
  walk(sheet.rootTopic);
  assert.ok(found[nth], `a Node titled "${title}" (${nth})`);
  return found[nth];
}

/** A note made of [text], turned into a map. Returns the sheet and the note's id. */
function mapOf(text: string, perParagraph = false): { sheet: RawSheet; id: string } {
  const note = textToNote(text);
  const sheet = sheetWith([note]);
  assert.ok(turnIntoMap(sheet, note.id, perParagraph).length > 0, 'the note turns into a map');
  return { sheet, id: note.id };
}

const floating = (sheet: RawSheet): RawTopic[] => sheet.rootTopic.children!.detached as RawTopic[];
const fold = (sheet: RawSheet): string => turnIntoNote(sheet, floating(sheet).map((t) => t.id))[0];
const statuses = (t: RawTopic, out: Record<string, unknown> = {}): Record<string, unknown> => {
  if (t[TASK_KEY]) out[t.title ?? ''] = t[TASK_KEY];
  attached(t).forEach((c) => statuses(c, out));
  return out;
};

const RESEARCH = `# Research Project

Research background: why this matters.

Contact Dr J

## Literature Review
- Search papers
\t- Scopus
\t- PsycINFO
- Read papers

## Writing
- Draft`;

/** The research map with everything a board can put on it. */
function workedOn(): { sheet: RawSheet; id: string } {
  const made = mapOf(RESEARCH);
  const { sheet } = made;
  setStatus(byTitle(sheet, 'Scopus'), 'done', DAY);
  setStatus(byTitle(sheet, 'Contact Dr J'), 'wip', DAY);
  setReference(byTitle(sheet, 'Research background: why this matters.'), true);
  setManual(byTitle(sheet, 'Literature Review'), 'done');
  byTitle(sheet, 'Read papers')[TASK_KEY] = { rank: 'K' };
  byTitle(sheet, 'Draft').markers = [{ markerId: 'priority-1' }];
  byTitle(sheet, 'Search papers').branch = 'folded';
  byTitle(sheet, 'Writing').customWidth = 180;
  return made;
}

// ---------------------------------------------------------------- nothing changed: everything comes back

{
  const { sheet, id } = workedOn();
  const before = clone(findTopic(sheet.rootTopic, id)!);
  assert.equal(fold(sheet), id);
  const note = findTopic(sheet.rootTopic, id)!;
  assert.equal(noteText(note), RESEARCH, 'the text is the note as it was typed');
  assert.ok(isNoteAt(sheet.rootTopic, id), 'a note box again');
  assert.equal(note[TASK_KEY], undefined, 'a note box takes no status');
  assert.equal(attached(note).length, 0);
  assert.ok(turnIntoMap(sheet, id).length > 0);
  assert.deepEqual(findTopic(sheet.rootTopic, id), before, 'the same tree: ids, statuses, Reference, manual, rank, priority, fold, width');
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 0);
  // Any number of times.
  for (let i = 0; i < 3; i++) {
    fold(sheet);
    assert.equal(noteText(findTopic(sheet.rootTopic, id)!), RESEARCH);
    turnIntoMap(sheet, id);
  }
  assert.deepEqual(findTopic(sheet.rootTopic, id), before, 'and after three more round trips');
}
console.log('ok - kept: a branch folded into a note and opened again is the same tree');

// Every sample note: map → note → map gives the same tree, ids included (both ways of making the map).
for (const perParagraph of [false, true]) {
  for (const s of NOTE_SAMPLES) {
    const note = textToNote(s.text);
    const sheet = sheetWith([note]);
    if (turnIntoMap(sheet, note.id, perParagraph).length === 0) continue;
    const before = clone(floating(sheet));
    const text = noteText(note);
    void text;
    fold(sheet);
    const folded = noteText(findTopic(sheet.rootTopic, note.id)!);
    turnIntoMap(sheet, note.id, perParagraph);
    assert.deepEqual(floating(sheet), before, `${s.name}${perParagraph ? ' (each paragraph)' : ''}: the same tree again`);
    fold(sheet);
    assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), folded, `${s.name}: and the same text`);
  }
}
console.log('ok - kept: every sample note keeps its Node ids through map → note → map');

// ---------------------------------------------------------------- lines that look the same

{
  const { sheet, id } = mapOf('Tasks:\n- Email\n- Email\n- Call');
  setStatus(byTitle(sheet, 'Email', 1), 'done', DAY);
  fold(sheet);
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'Email', 0)), 'backlog');
  assert.equal(statusOf(byTitle(sheet, 'Email', 1)), 'done', 'the second of two equal lines keeps its own status');
}
console.log('ok - kept: equal lines keep their own statuses');

// ---------------------------------------------------------------- the note's text was edited

/** Folds the worked-on research map, lets [edit] change the note's text, and opens it again. */
function edited(edit: (text: string) => string): { sheet: RawSheet; id: string } {
  const made = workedOn();
  fold(made.sheet);
  const note = findTopic(made.sheet.rootTopic, made.id)!;
  setNoteText(note, edit(noteText(note)));
  assert.ok(turnIntoMap(made.sheet, made.id).length > 0);
  return made;
}

{
  // A line reworded where it stands keeps what it had.
  const { sheet, id } = edited((t) => t.replace('- Scopus', '- Scopus and Web of Science'));
  assert.equal(statusOf(byTitle(sheet, 'Scopus and Web of Science')), 'done');
  assert.equal(statusOf(byTitle(sheet, 'Contact Dr J')), 'wip');
  assert.equal(manualOf(byTitle(sheet, 'Literature Review')), 'done');
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 0);
}
{
  // Lines added: every other line keeps what it had, the new ones start with nothing.
  const { sheet } = edited((t) => t.replace('- Search papers', '- Plan the search\n- Search papers').replace('- Draft', '- Outline\n- Draft'));
  assert.equal(statusOf(byTitle(sheet, 'Scopus')), 'done');
  assert.deepEqual(taskOf(byTitle(sheet, 'Read papers')), { rank: 'K' });
  assert.deepEqual(byTitle(sheet, 'Draft').markers, [{ markerId: 'priority-1' }]);
  assert.equal(byTitle(sheet, 'Plan the search')[TASK_KEY], undefined);
  assert.equal(byTitle(sheet, 'Outline')[TASK_KEY], undefined);
  assert.equal(byTitle(sheet, 'Outline').markers, undefined);
}
{
  // Lines moved: what they had follows their text.
  const { sheet } = edited((t) => t.replace('Contact Dr J\n\n', '').replace('- Draft', '- Draft\n\nContact Dr J'));
  assert.equal(statusOf(byTitle(sheet, 'Contact Dr J')), 'wip');
  assert.equal(statusOf(byTitle(sheet, 'Scopus')), 'done');
}
{
  // A numbered list counted again after a line was removed: the numbers change, the statuses stay with their text.
  const { sheet, id } = mapOf('Plan\n1. Alpha\n2. Beta\n3. Gamma');
  setStatus(byTitle(sheet, 'Beta'), 'done', DAY);
  setStatus(byTitle(sheet, 'Gamma'), 'wip', DAY);
  fold(sheet);
  setNoteText(findTopic(sheet.rootTopic, id)!, 'Plan\n1. Beta\n2. Gamma');
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'Beta')), 'done');
  assert.equal(statusOf(byTitle(sheet, 'Gamma')), 'wip');
}
{
  // A line reworded while other lines are added, taken out or moved around it (review 2026-12-24, finding 3): it is still
  // found by its words. Each case: the text before, the text after, and where the label of each line is then.
  const cases: [string, string, Record<string, string[]>][] = [
    ['- Read papers\n- Book room', '- New one\n- Read papers today\n- Book room', { 'Read papers today': ['Read papers'], 'Book room': ['Book room'] }],
    ['- Read papers\n- Book room', '- Read papers today\n- New one\n- Another\n- Book room', { 'Read papers today': ['Read papers'], 'Book room': ['Book room'] }],
    ['- 写报告\n- 订房间', '- 买牛奶\n- 写年度报告\n- 订房间', { 写年度报告: ['写报告'], 订房间: ['订房间'] }],
    // Its neighbour taken out instead.
    ['- Gone line\n- Read papers\n- Book room', '- Read papers today\n- Book room', { 'Read papers today': ['Read papers'], 'Book room': ['Book room'] }],
    // A line deleted above the reworded one and another typed below it: the deleted one's label does not go on the new line.
    ['- Call Ann\n- Read papers\n- End', '- Read papers today\n- Something else\n- End', { 'Read papers today': ['Read papers'], End: ['End'] }],
    // Two that changed places and were both reworded.
    ['- Read old papers\n- Book big room\n- End', '- Book big room now\n- Read old papers now\n- End', { 'Book big room now': ['Book big room'], 'Read old papers now': ['Read old papers'], End: ['End'] }],
    // Moved past a line that stayed, and most of its words are the same.
    ['- Read the old papers\n- Alpha\n- Beta', '- Alpha\n- Beta\n- Read the old papers again', { 'Read the old papers again': ['Read the old papers'], Alpha: ['Alpha'], Beta: ['Beta'] }],
  ];
  for (const [before, after, want] of cases) {
    const { sheet, id } = mapOf(`Plan\n${before}`);
    for (const c of attached(floating(sheet)[0])) c.labels = [c.title];
    fold(sheet);
    setNoteText(findTopic(sheet.rootTopic, id)!, `Plan\n${after}`);
    turnIntoMap(sheet, id);
    const got = Object.fromEntries(attached(floating(sheet)[0]).flatMap((c) => (c.labels ? [[c.title, c.labels]] : [])));
    assert.deepEqual(got, want, after);
  }
  // Nothing tells which line it is (two have all its words, or none has any): it waits, and is on neither.
  for (const after of ['- Report draft\n- Report final\n- End', '- Alpha\n- Beta\n- End']) {
    const { sheet, id } = mapOf('Plan\n- Report\n- End');
    byTitle(sheet, 'Report').labels = ['x'];
    fold(sheet);
    setNoteText(findTopic(sheet.rootTopic, id)!, `Plan\n${after}`);
    turnIntoMap(sheet, id);
    assert.deepEqual([attached(floating(sheet)[0]).filter((c) => c.labels).length, waitingCount(findTopic(sheet.rootTopic, id)!)], [0, 1], after);
  }
}
{
  // A card that was deleted does not give its label to another one that only holds its words (code review of PR 515).
  const labels = (before: string, label: string, after: string): Record<string, unknown> => {
    const { sheet, id } = mapOf(`Plan\n${before}`);
    byTitle(sheet, label).labels = ['x'];
    fold(sheet);
    setNoteText(findTopic(sheet.rootTopic, id)!, `Plan\n${after}`);
    turnIntoMap(sheet, id);
    return Object.fromEntries(attached(floating(sheet)[0]).flatMap((c) => (c.labels ? [[c.title, c.labels]] : [])));
  };
  assert.deepEqual(labels('- Report\n- Report draft\n- End', 'Report', '- Report draft v2\n- End'), {});
  assert.deepEqual(labels('- Book\n- End', 'Book', '- Book flight to Tokyo\n- New one\n- End'), {});
  // Half of the words is enough between the same two lines, in Chinese too.
  assert.deepEqual(labels('- 买牛奶\n- End', '买牛奶', '- 新的\n- 买牛奶和面包\n- End'), { 买牛奶和面包: ['x'] });
  // Somewhere else now, only a line that still says all it said, three words at least, and has not much more.
  assert.deepEqual(labels('- Email Bob about budget\n- Alpha\n- Beta', 'Email Bob about budget', '- Alpha\n- Beta\n- Email Alice about budget'), {});
  assert.deepEqual(labels('- 打电话给妈妈\n- Alpha\n- Beta', '打电话给妈妈', '- Alpha\n- Beta\n- 打电话给爸爸'), {});
  assert.deepEqual(labels('- 打电话给妈妈\n- Alpha\n- Beta', '打电话给妈妈', '- Alpha\n- Beta\n- 晚上打电话给妈妈'), { 晚上打电话给妈妈: ['x'] });
  // What is found by its words does not leave the rest to be paired by place with a line that has nothing of it.
  assert.deepEqual(labels('- Start\n- Report\n- Read papers\n- End', 'Report', '- Start\n- Alpha\n- Read papers today\n- Beta\n- End'), {});
  // Nor does a card moved past one that is reworded where it stands keep that one from its own (third review).
  assert.deepEqual(labels('- Read the old papers\n- X\n- Draft\n- Z', 'Draft', '- X\n- Outline\n- Z\n- Read the old papers again'), { Outline: ['x'] });
  // A card with nothing kept has no words to compete with: beside it, half of a line is not enough.
  assert.deepEqual(labels('- Call Ann\n- Call Ann tomorrow morning\n- End', 'Call Ann', '- Call Ann tomorrow evening\n- End'), {});
  // Two words are too little somewhere else: it takes three (a Chinese character is one).
  assert.deepEqual(labels('- 报告\n- Alpha\n- Beta', '报告', '- Alpha\n- Beta\n- 写报告'), {});
  // Where one was taken out beside a card with nothing kept, that card could be the line: nothing is followed by its words.
  assert.deepEqual(labels('- Email Bob about budget\n- Email Alice about budget\n- End', 'Email Bob about budget', '- Email Alice about budget today\n- End'), {});
  // Two links with the same words are two links.
  assert.deepEqual(labels('- [Paper](https://arxiv.org/abs/2401.111)\n- End', '[Paper](https://arxiv.org/abs/2401.111)', '- [Paper](https://arxiv.org/abs/2405.999)\n- New one\n- End'), {});
  // A card moved away and reworded does not make equal numbers of what is left where it was.
  assert.deepEqual(labels('- Read the old papers\n- Call Ann\n- Keep\n- End', 'Call Ann', '- Buy milk\n- Keep\n- Read the old papers again\n- End'), {});
  // No line stayed as it was, not the first either: the whole text is the one stretch.
  {
    const made = mapOf('Plan\n- Read papers');
    byTitle(made.sheet, 'Read papers').labels = ['x'];
    fold(made.sheet);
    setNoteText(findTopic(made.sheet.rootTopic, made.id)!, 'Next plan\n- Call Ann\n- Read papers today');
    turnIntoMap(made.sheet, made.id);
    assert.deepEqual(byTitle(made.sheet, 'Read papers today').labels, ['x']);
  }
  // One that waits and is typed back is that one again, not the card with fewer words that is taken out meanwhile.
  const { sheet, id } = mapOf('Plan\n- Read papers today\n- Read papers\n- End');
  byTitle(sheet, 'Read papers today').labels = ['mine'];
  byTitle(sheet, 'Read papers').labels = ['other'];
  const retype = (text: string): void => { fold(sheet); setNoteText(findTopic(sheet.rootTopic, id)!, text); turnIntoMap(sheet, id); };
  retype('Plan\n- Read papers\n- End');
  retype('Plan\n- Read papers today\n- New one\n- End');
  assert.deepEqual(byTitle(sheet, 'Read papers today').labels, ['mine']);
}
{
  // At random: one line gets a word more while others are added, taken out and moved, the reworded one too. Its label stays
  // on it, every line that is still there keeps its own, and no new line gets the reworded one's.
  let seed = 7;
  const rnd = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 400; round++) {
    const names = Array.from({ length: 2 + rnd(5) }, (_, i) => `w${i}a w${i}b w${i}c`);
    const { sheet, id } = mapOf(['Plan', ...names.map((n) => `- ${n}`)].join('\n'));
    for (const c of attached(floating(sheet)[0])) c.labels = [c.title];
    fold(sheet);
    const word = names[rnd(names.length)], after = names.map((n) => (n === word ? `${n} more` : n));
    for (let k = rnd(5); k > 0; k--) {
      const what = rnd(3), at = rnd(after.length);
      if (what === 0) after.splice(rnd(after.length + 1), 0, `new${round}x${k}`);
      else if (what === 1) { if (after[at] !== `${word} more`) after.splice(at, 1); }
      else after.splice(rnd(after.length), 0, ...after.splice(at, 1));
    }
    const text = ['Plan', ...after.map((n) => `- ${n}`)].join('\n');
    setNoteText(findTopic(sheet.rootTopic, id)!, text);
    turnIntoMap(sheet, id);
    for (const c of attached(floating(sheet)[0])) {
      if (c.title === `${word} more`) assert.deepEqual(c.labels, [word], `round ${round}: ${text}`);
      else if (names.includes(c.title!)) assert.deepEqual(c.labels, [c.title], `round ${round}: ${text}`);
      else assert.ok(!(c.labels as string[] | undefined)?.includes(word), `round ${round}: ${text}`);
    }
  }
}
console.log('ok - kept: reworded, added, moved and renumbered lines keep their statuses');

{
  // A line that is gone: its status is not dropped. It waits on the Node, and comes back as a card.
  const { sheet, id } = edited((t) => t.replace('\t- Scopus\n', '').replace('\n\nContact Dr J', ''));
  const scope = (): RawTopic => findTopic(sheet.rootTopic, id)!;
  assert.equal(statusOf(byTitle(sheet, 'PsycINFO')), 'backlog', 'the line next to it does not take its status');
  assert.equal(manualOf(byTitle(sheet, 'Literature Review')), 'done');
  assert.equal(waitingCount(scope()), 2, 'two statuses have no line now');
  // They survive another round trip...
  fold(sheet);
  assert.equal(waitingCount(scope()), 2);
  turnIntoMap(sheet, id);
  assert.equal(waitingCount(scope()), 2);
  // ...and come back as cards of this Node, with the text and status they had.
  const made = restoreKept(sheet, id);
  assert.equal(made.length, 2);
  const cards = made.map((x) => findTopic(sheet.rootTopic, x)!);
  assert.deepEqual(cards.map((c) => c.title).sort(), ['Contact Dr J', 'Scopus']);
  assert.equal(statusOf(cards.find((c) => c.title === 'Scopus')!), 'done');
  assert.equal(statusOf(cards.find((c) => c.title === 'Contact Dr J')!), 'wip');
  assert.ok(attached(scope()).includes(cards[0]), 'as tasks of the Node itself');
  assert.equal(waitingCount(scope()), 0);
  assert.equal(scope()[KEEP_KEY], undefined, 'nothing is left behind');
  assert.deepEqual(restoreKept(sheet, id), []);
}
{
  // A line that is gone and then typed again finds what it had.
  const { sheet, id } = edited((t) => t.replace('\t- Scopus\n', ''));
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 1);
  fold(sheet);
  const note = findTopic(sheet.rootTopic, id)!;
  setNoteText(note, noteText(note).replace('- Read papers', '- Read papers\n- Scopus'));
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'Scopus')), 'done');
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 0);
}
{
  // Restore keeps what the Node still holds for its other lines (review of PR 78).
  const sheet = sheetWith([], [{ id: 'p', title: 'Project', children: { attached: [
    { id: 'a', title: 'Alpha', [TASK_KEY]: { status: 'done', done: DAY } }, { id: 'b', title: 'Beta', [TASK_KEY]: { status: 'wip' } },
  ] } }]);
  turnIntoNote(sheet, 'p');
  const p = (): RawTopic => findTopic(sheet.rootTopic, 'p')!;
  const shown = keptOf(p())!.shown;
  assert.equal(shown, 'wip');
  // Keep a line waiting while the Node stays folded with lines of its own: restoring must not forget them.
  const k = keptOf(p())!;
  p()[KEEP_KEY] = { ...k, orphans: [{ n: -1, h: 'x', id: 'gone', title: 'Gone', task: { status: 'wip' } }] } as never;
  assert.equal(restoreKept(sheet, 'p').length, 1);
  assert.equal(keptOf(p())?.shown, 'wip', 'the status it showed when folded is still known');
  assert.deepEqual(keptOf(p())?.lines, k.lines, 'and its lines');
}
{
  // A Node folded on its own, inside a branch that is folded too, whose line is then deleted: Restore brings back
  // what it had, its manual status and fold included (review of PR 78).
  const sheet = sheetWith([], [{ id: 'p', title: 'Project', children: { attached: [
    { id: 'x', title: 'X', branch: 'folded', markers: [{ markerId: 'priority-2' }], [TASK_KEY]: { manual: 'done', rank: 'Q' }, children: { attached: [{ id: 'y', title: 'Y' }] } },
    { id: 'z', title: 'Z' },
  ] } }]);
  turnIntoNote(sheet, 'x');
  turnIntoNote(sheet, 'p');
  const p = findTopic(sheet.rootTopic, 'p')!;
  assert.equal(noteText(p), 'Project\n1. X\n\tY\n2. Z', 'X folded: its child is a line of its note');
  setNoteText(p, 'Project\n1. Z');
  turnIntoMap(sheet, 'p');
  const back = restoreKept(sheet, 'p').map((i) => findTopic(sheet.rootTopic, i)!);
  const x = back.find((t) => t.id === 'x')!;
  assert.ok(x, 'X comes back under its own id');
  assert.equal(taskOf(x).manual, 'done', 'with its manual status');
  assert.equal(taskOf(x).rank, 'Q', 'its rank');
  assert.deepEqual(x.markers, [{ markerId: 'priority-2' }], 'its priority');
  assert.equal(x.branch, 'folded', 'and its fold');
}
console.log('ok - kept: a status whose line is gone waits, and comes back as a card');

// ---------------------------------------------------------------- a branch that never was a note

{
  const leaf = (title: string, task?: Record<string, unknown>): RawTopic => ({ id: `id-${title}`, title, ...(task ? { [TASK_KEY]: task } : {}) });
  const branch = (): RawTopic => ({
    id: 'p', title: 'Project', [TASK_KEY]: { manual: 'wip' },
    children: { attached: [
      leaf('Alpha', { status: 'done', done: DAY }),
      { id: 'b', title: 'Beta', children: { attached: [leaf('Beta one', { status: 'wip' }), leaf('Beta two', { kind: 'reference' })] } },
      leaf('Gamma', { rank: 'M' }),
    ] },
  });
  // On the main map (it keeps its parent)...
  const sheet = sheetWith([], [branch()]);
  const before = statuses(findTopic(sheet.rootTopic, 'p')!);
  assert.deepEqual(turnIntoNote(sheet, 'p'), ['p']);
  const folded = findTopic(sheet.rootTopic, 'p')!;
  assert.equal(attached(folded).length, 0);
  assert.equal(statusOf(folded), 'wip', 'folded, it shows the status the branch showed');
  assert.equal(manualOf(folded), null);
  assert.ok(turnIntoMap(sheet, 'p').length > 0);
  const again = findTopic(sheet.rootTopic, 'p')!;
  assert.deepEqual(statuses(again), before, 'statuses, Reference, manual status and rank are back');
  assert.deepEqual(attached(again).map((c) => c.id), ['id-Alpha', 'b', 'id-Gamma'], 'under the ids they had');
  assert.equal(findTopic(sheet.rootTopic, 'id-Beta one')!.title, 'Beta one');

  // ...and floating, where it becomes a note box.
  const loose = sheetWith([branch()]);
  turnIntoNote(loose, 'p');
  assert.ok(isNoteAt(loose.rootTopic, 'p'));
  assert.equal(findTopic(loose.rootTopic, 'p')![TASK_KEY], undefined);
  turnIntoMap(loose, 'p');
  assert.deepEqual(statuses(findTopic(loose.rootTopic, 'p')!), before);

  // Children that are single lines give plain lines: "each paragraph" reads them back.
  const flat = sheetWith([{ id: 'f', title: 'List', children: { attached: [leaf('One', { status: 'done', done: DAY }), leaf('Two'), leaf('Three', { status: 'wip' })] } }]);
  turnIntoNote(flat, 'f');
  assert.equal(noteText(findTopic(flat.rootTopic, 'f')!), 'List\nOne\nTwo\nThree');
  assert.ok(turnIntoMap(flat, 'f', true).length > 0);
  assert.deepEqual(statuses(findTopic(flat.rootTopic, 'f')!), { One: { status: 'done', done: DAY }, Three: { status: 'wip' } });
  assert.deepEqual(attached(findTopic(flat.rootTopic, 'f')!).map((c) => c.id), ['id-One', 'id-Two', 'id-Three']);
}
console.log('ok - kept: a branch that never was a note keeps its statuses too');

// ---------------------------------------------------------------- the root that is no line of the note

{
  const { sheet, id } = mapOf('- a\n- b\n- c');
  assert.equal(findTopic(sheet.rootTopic, id)!.title, 'Central Node');
  setStatus(byTitle(sheet, 'b'), 'done', DAY);
  setManual(findTopic(sheet.rootTopic, id)!, 'wip');
  fold(sheet);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), '- a\n- b\n- c');
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'b')), 'done');
  assert.equal(manualOf(findTopic(sheet.rootTopic, id)!), 'wip', 'the made root has no line, and still keeps its manual status');
}
console.log('ok - kept: a made root keeps what it had');

// ---------------------------------------------------------------- a card title with several lines

{
  const { sheet, id } = mapOf('Plan\n- one\n- two');
  const one = byTitle(sheet, 'one');
  writeCard(sheet.rootTopic, one.id, 'one A\none B');
  one.title = 'one A\none B';
  one.notes = { plain: { content: 'its note' } };
  fold(sheet);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Plan\n- one A\n\tone B\n\tits note\n- two', 'the line break is kept');
  turnIntoMap(sheet, id);
  const back = findTopic(sheet.rootTopic, one.id)!;
  assert.equal(back.title, 'one A\none B', 'and the title has its two lines again');
  assert.equal(noteOf(back), 'its note');
  fold(sheet);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), 'Plan\n- one A\n\tone B\n\tits note\n- two');
}
{
  // The title's second line deleted from the note: the note's own lines stay in the note (review of PR 78).
  const { sheet, id } = mapOf('Plan\n- one\n- two');
  const one = byTitle(sheet, 'one');
  one.title = 'one A\none B';
  one.notes = { plain: { content: 'its note' } };
  fold(sheet);
  const note = findTopic(sheet.rootTopic, id)!;
  setNoteText(note, noteText(note).replace('\tone B\n', ''));
  turnIntoMap(sheet, id);
  assert.equal(findTopic(sheet.rootTopic, one.id)!.title, 'one A', 'a title line that is gone is not made up from the note');
  assert.equal(noteOf(findTopic(sheet.rootTopic, one.id)!), 'its note');
  // ...and with no note lines left at all.
  fold(sheet);
  setNoteText(note, noteText(note).replace('\tits note\n', ''));
  turnIntoMap(sheet, id);
  assert.equal(findTopic(sheet.rootTopic, one.id)!.title, 'one A');
}
{
  // A plain branch whose own title has several lines stays one branch (review of PR 78).
  const sheet = sheetWith([], [{ id: 'p', title: 'Proj line1\nline2', children: { attached: [
    { id: 'a', title: 'A', [TASK_KEY]: { status: 'done', done: DAY } }, { id: 'b', title: 'B', children: { attached: [{ id: 'c', title: 'C' }] } },
  ] } }]);
  turnIntoNote(sheet, 'p');
  assert.ok(turnIntoMap(sheet, 'p').length > 0);
  const p = findTopic(sheet.rootTopic, 'p')!;
  assert.equal(p.title, 'Proj line1\nline2', 'its title has both lines');
  assert.deepEqual(attached(p).map((c) => c.id), ['a', 'b'], 'and its children are still its own');
  assert.equal(sheet.rootTopic.children!.attached!.length, 1, 'no second branch appears');
  assert.equal(statusOf(findTopic(sheet.rootTopic, 'a')!), 'done');
}
console.log('ok - kept: a card title with several lines keeps them');

// ---------------------------------------------------------------- connections

{
  const { sheet, id } = mapOf(RESEARCH);
  const a = byTitle(sheet, 'Scopus').id, b = byTitle(sheet, 'Draft').id;
  sheet.rootTopic.children!.attached = [{ id: 'out', title: 'Outside' }];
  sheet.relationships = [
    { id: 'r1', end1Id: a, end2Id: b },
    { id: 'r2', end1Id: 'out', end2Id: a },
    { id: 'r3', end1Id: 'out', end2Id: 'root' },
  ];
  fold(sheet);
  assert.deepEqual((sheet.relationships as { id: string }[]).map((r) => r.id), ['r1', 'r2', 'r3'], 'they stay, drawn to the note (connectors.ts placesOf)');
  turnIntoMap(sheet, id);
  assert.deepEqual((sheet.relationships as { id: string }[]).map((r) => r.id).sort(), ['r1', 'r2', 'r3'], 'and are at their Nodes again');
  assert.deepEqual((sheet.relationships as { id: string; end1Id: string; end2Id: string }[]).find((r) => r.id === 'r1'), { id: 'r1', end1Id: a, end2Id: b });
}
console.log('ok - kept: connections come back with their Nodes');

// ---------------------------------------------------------------- a copy of a note that holds kept data

{
  const { sheet, id } = workedOn();
  fold(sheet);
  const copy = clone(findTopic(sheet.rootTopic, id)!);
  copy.id = 'copy';
  copy.position = { x: 900, y: 0 };
  floating(sheet).push(copy);
  turnIntoMap(sheet, id);
  turnIntoMap(sheet, 'copy');
  const seen = new Set<string>();
  const walk = (t: RawTopic): void => {
    assert.ok(!seen.has(t.id), `id ${t.id} is used once`);
    seen.add(t.id);
    for (const list of Object.values(t.children ?? {})) if (Array.isArray(list)) (list as RawTopic[]).forEach(walk);
  };
  walk(sheet.rootTopic);
  const scopus = [byTitle(sheet, 'Scopus', 0), byTitle(sheet, 'Scopus', 1)];
  assert.deepEqual(scopus.map(statusOf), ['done', 'done'], 'both copies have their statuses');
}
console.log('ok - kept: a copied note opens with ids of its own');

// ---------------------------------------------------------------- one node and back

{
  const { sheet, id } = workedOn();
  const before = clone(findTopic(sheet.rootTopic, id)!);
  fold(sheet);
  turnIntoTopic(sheet, id);
  assert.deepEqual(turnIntoNote(sheet, id), [id]);
  assert.equal(noteText(findTopic(sheet.rootTopic, id)!), RESEARCH);
  turnIntoMap(sheet, id);
  assert.deepEqual(findTopic(sheet.rootTopic, id), before, 'Turn into one node and Back to note do not touch what the note keeps');
}
console.log('ok - kept: Turn into one node leaves the kept data alone');

// ---------------------------------------------------------------- one node: the whole text is the title

for (const [name, text] of [
  ['lines below the first', 'Head line\n\n1. adas\n2. dwas'],
  ['one line', 'Just one line'],
  ['a note that starts with a table', '| A | B |\n| --- | --- |\n| C | D |\nafter'],
  ['a code block at the start', '```js\nlet a;\n```\nafter'],
  ['a fence never closed', '```\nline 1\nline 2'],
]) {
  const box = textToNote(text);
  const sheet = sheetWith([box]);
  turnIntoTopic(sheet, box.id);
  const node = findTopic(sheet.rootTopic, box.id)!;
  assert.equal(node.title, text, `one node, ${name}: title`);
  assert.equal(noteOf(node), '', `one node, ${name}: no note`);
  assert.ok(!isNoteAt(sheet.rootTopic, box.id), `one node, ${name}: a Node, not a note box`);
  assert.deepEqual(turnIntoNote(sheet, box.id), [box.id]);
  assert.equal(noteText(findTopic(sheet.rootTopic, box.id)!), text, `one node, ${name}: Back to note gives the same text`);
}
console.log('ok - kept: Turn into one node keeps the whole text in the title');

// ---------------------------------------------------------------- a folded branch inside a branch that folds

{
  const { sheet, id } = workedOn();
  const lane = byTitle(sheet, 'Literature Review');
  turnIntoNote(sheet, lane.id);
  assert.equal(attached(findTopic(sheet.rootTopic, lane.id)!).length, 0, 'the lane alone is a note now');
  fold(sheet);
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'Scopus')), 'done', 'what the inner note kept is on its lines again');
  assert.equal(manualOf(byTitle(sheet, 'Literature Review')), 'done');
  assert.equal(byTitle(sheet, 'Search papers').branch, 'folded');
  assert.deepEqual(taskOf(byTitle(sheet, 'Read papers')), { rank: 'K' });
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 0);
}
console.log('ok - kept: a folded branch inside a folded branch keeps its statuses');

// ---------------------------------------------------------------- damaged or outdated kept data

for (const bad of [null, 7, 'x', [], {}, { v: 1, lines: 'x' }, { v: 1, lines: [null, 3, { n: 'a' }, { n: 1, h: 2, id: 5 }], orphans: {}, links: 4 }, { v: 99, lines: [{ n: 1, h: 'a', id: 'q', task: { status: 'done' } }] }]) {
  const note = textToNote('Plan\n- one\n- two');
  note[KEEP_KEY] = bad as never;
  const sheet = sheetWith([note]);
  assert.ok(turnIntoMap(sheet, note.id).length > 0, `opens with ${JSON.stringify(bad)}`);
  assert.deepEqual(statuses(findTopic(sheet.rootTopic, note.id)!), {});
  assert.equal(waitingCount(findTopic(sheet.rootTopic, note.id)!), 0);
  fold(sheet);
  assert.equal(noteText(findTopic(sheet.rootTopic, note.id)!), 'Plan\n- one\n- two');
}
{
  // A Forma that does not know the field turned the note into a map: the kept lines are of no use any more.
  const { sheet, id } = workedOn();
  fold(sheet);
  const stale = clone(keptOf(findTopic(sheet.rootTopic, id)!));
  turnIntoMap(sheet, id);
  setStatus(byTitle(sheet, 'Scopus'), 'backlog', DAY);
  findTopic(sheet.rootTopic, id)![KEEP_KEY] = stale as never;
  fold(sheet);
  turnIntoMap(sheet, id);
  assert.equal(statusOf(byTitle(sheet, 'Scopus')), 'backlog', 'the tree wins over kept lines left behind');
  assert.equal(waitingCount(findTopic(sheet.rootTopic, id)!), 0);
}
{
  // A long note whose lines were all reordered opens quickly, with no huge table (review of PR 78).
  const lines = Array.from({ length: 6000 }, (_, i) => `- item ${i}`);
  const { sheet, id } = mapOf(`Long\n${lines.join('\n')}`);
  setStatus(byTitle(sheet, 'item 10'), 'done', DAY);
  fold(sheet);
  const note = findTopic(sheet.rootTopic, id)!;
  setNoteText(note, `Long\n${[...lines].reverse().join('\n')}`);
  const started = Date.now();
  turnIntoMap(sheet, id);
  assert.ok(Date.now() - started < 3000, `opened in ${Date.now() - started} ms`);
  assert.equal(statusOf(byTitle(sheet, 'item 10')), 'done', 'a moved line still finds its status');
}
console.log('ok - kept: damaged or outdated kept data never breaks a note');

// ---------------------------------------------------------------- through the view host: one undo step each

{
  const host = new ViewHost({
    cancelReveal: () => {}, render: () => {}, save: () => {}, edit: () => {}, insertInEditor: () => true,
    plainNote: (text) => ({ w: 40, h: 20, lines: text.split('\n') }), notice: () => {},
  });
  const kid = (id: string, task?: Record<string, unknown>): RawTopic => ({ id, title: id, ...(task ? { [TASK_KEY]: task } : {}) });
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 'sheet', rootTopic: { id: 'root', children: { attached: [
    { id: 'p', title: 'p', [TASK_KEY]: { manual: 'done' }, children: { attached: [kid('x'), kid('y', { status: 'wip' })] } },
    { id: 'q', title: 'q', [TASK_KEY]: { manual: 'done' }, children: { attached: [kid('u'), kid('v')] } },
  ] } } }] };
  host.open(doc);
  const sheet = (): RawSheet => host.doc!.sheets[0];
  const topic = (id: string): RawTopic => findTopic(sheet().rootTopic, id)!;
  const start = clone(sheet());

  host.change(() => turnIntoNote(sheet(), 'p')[0] ?? null);
  assert.equal(attached(topic('p')).length, 0);
  assert.equal(rolledStatus(topic('p')), 'done', 'folded, the Node shows the status it had by hand');
  host.change(() => turnIntoMap(sheet(), 'p', true)[0] ?? null); // single-line children give plain lines
  // It was never a note, so now it also remembers its lines (formaSrc); everything else is as it was.
  const noLines = (t: RawTopic): RawTopic => JSON.parse(JSON.stringify(t, (k, v) => (k === 'formaSrc' ? undefined : v)));
  assert.deepEqual(noLines(topic('p')), findTopic(start.rootTopic, 'p'), 'opened again: the manual status and the tasks are as they were');

  // A status set while it was folded is what it shows afterwards.
  host.change(() => turnIntoNote(sheet(), 'q')[0] ?? null);
  host.change(() => (setStatus(topic('q'), 'wip', DAY) ? 'q' : null));
  host.change(() => turnIntoMap(sheet(), 'q', true)[0] ?? null);
  assert.equal(rolledStatus(topic('q')), 'wip');
  assert.equal(manualOf(topic('q')), 'wip', 'as its manual status, now that it has tasks again');

  for (let i = 0; i < 5; i++) host.send({ do: 'undo' });
  assert.deepEqual(sheet(), start, 'five undo steps bring back the file as it was');
  assert.equal(host.canUndo, false);
}
// ---- A Sprint pin on a note box survives Turn into mind map and Back to note (Sprint S1)
{
  const note = textToNote('Plan\n- one\n- two');
  const sheet = sheetWith([note]);
  setSprint(note, 'sp');
  assert.ok(turnIntoMap(sheet, note.id).length > 0);
  assert.equal(sprintOf(findTopic(sheet.rootTopic, note.id)!), 'sp', 'the pin goes to the map it became');
  fold(sheet);
  assert.equal(sprintOf(findTopic(sheet.rootTopic, note.id)!), 'sp', 'and stays on the note box when it folds back');
  // A pin put on the note box while it is a note box comes back on the map, and goes again with the note.
  setSprint(findTopic(sheet.rootTopic, note.id)!, 'other');
  turnIntoMap(sheet, note.id);
  assert.equal(sprintOf(findTopic(sheet.rootTopic, note.id)!), 'other');
  setSprint(findTopic(sheet.rootTopic, note.id)!, null);
  fold(sheet);
  assert.equal(sprintOf(findTopic(sheet.rootTopic, note.id)!), null, 'a pin taken off stays off');
  turnIntoMap(sheet, note.id);
  assert.equal(sprintOf(findTopic(sheet.rootTopic, note.id)!), null, 'an old pin does not come back from what the note kept');
}

console.log('ok - kept: folding and opening are one undo step each, and keep a manual status');

// ---------------------------------------------------------------- a Node whose title has a list stays one Node
{
  const shape = (t: RawTopic): unknown => [t.title, noteOf(t), attached(t).map(shape)];
  const TITLES = [
    'Groceries\n- milk\n- eggs', 'Plan\n1. one\n2. two', 'Shop\n\n- milk\n\n- eggs', 'List\n- a\n\t- b\n- c',
    'Words\n\nA second paragraph.', '- milk\n- eggs', '1. one\n2. two', '# Big\n- a',
  ];
  const branch = (node: RawTopic, more: RawTopic[] = []): RawTopic => ({ id: 'p', title: 'Parent', children: { attached: [node, ...more] } });
  for (const title of TITLES) {
    for (const [where, top] of [
      ['a child', branch({ id: 'm', title }, [{ id: 's', title: 'Sib' }])],
      ['a grandchild, with children of its own', branch({ id: 'q', title: 'Mid', children: { attached: [
        { id: 'm', title, children: { attached: [{ id: 'k', title: 'kid', children: { attached: [{ id: 'l', title: 'leaf' }] } }] } },
      ] } })],
    ] as [string, RawTopic][]) {
      const say = `${JSON.stringify(title)} as ${where}`;
      const sheet = sheetWith([clone(top)]);
      const want = shape(top);
      for (let round = 0; round < 2; round++) {
        turnIntoNote(sheet, 'p');
        const text = noteText(findTopic(sheet.rootTopic, 'p')!);
        assert.ok(turnIntoMap(sheet, 'p').length > 0, say);
        assert.deepEqual(shape(findTopic(sheet.rootTopic, 'p')!), want, `${say}: the same Nodes come back`);
        assert.equal(floating(sheet).length, 1, say);
        turnIntoNote(sheet, 'p');
        assert.equal(noteText(findTopic(sheet.rootTopic, 'p')!), text, `${say}: the same text again`);
        turnIntoMap(sheet, 'p');
      }
    }
  }
  // Turn into Kanban on that note keeps it one card too.
  const sheet = sheetWith([branch({ id: 'm', title: 'Groceries\n- milk\n- eggs' })]);
  turnIntoNote(sheet, 'p');
  assert.ok(turnIntoBoard(sheet, 'p').length > 0);
  assert.deepEqual(attached(findTopic(sheet.rootTopic, 'p')!).map(shape), [['Groceries\n- milk\n- eggs', '', []]], 'one card');

  // A list typed in the note is still a list, also beside such a Node, and one whose lines were changed is too.
  const edited = (change: (text: string) => string): unknown => {
    const s = sheetWith([branch({ id: 'm', title: 'Groceries\n- milk\n- eggs' })]);
    turnIntoNote(s, 'p');
    const p = findTopic(s.rootTopic, 'p')!;
    setNoteText(p, change(noteText(p)));
    turnIntoMap(s, 'p');
    return attached(findTopic(s.rootTopic, 'p')!).map(shape);
  };
  assert.deepEqual(edited((t) => `${t}\n2. Fruit\n\t- apple`), [
    ['Groceries\n- milk\n- eggs', '', []], ['Fruit', '', [['apple', '', []]]],
  ]);
  assert.deepEqual(edited((t) => t.replace('milk', 'oat milk')), [['Groceries', '', [['oat milk', '', []], ['eggs', '', []]]]]);
  // Indenting a line or putting a blank one in is a change too: it is never undone by what was kept.
  assert.deepEqual(edited((t) => t.replace('- eggs', '\t- eggs')), [['Groceries', '', [['milk', '', [['eggs', '', []]]]]]]);
  assert.deepEqual(edited((t) => t.replace('\t- eggs', '\n\t- eggs')), [['Groceries', '', [['milk', '', []], ['eggs', '', []]]]]);

  // With everything else deleted from the note, it is still that one Node.
  const alone = sheetWith([], [{ id: 'm', title: 'Groceries\n- milk', children: { attached: [{ id: 'k', title: 'kid' }] } }]);
  turnIntoNote(alone, 'm');
  setNoteText(findTopic(alone.rootTopic, 'm')!, 'Groceries\n- milk');
  turnIntoMap(alone, 'm');
  assert.deepEqual(shape(findTopic(alone.rootTopic, 'm')!), ['Groceries\n- milk', '', []]);

  // Split by line promises a card for every line, also for the lines of one card's title.
  const board = sheetWith([textToNote('# To do\nbread')]);
  const id = floating(board)[0].id;
  turnIntoBoard(board, id);
  byTitle(board, 'bread').title = 'milk\neggs';
  assert.ok(splitBoard(board, id, true).length > 0);
  byTitle(board, 'milk');
  byTitle(board, 'eggs');
}
console.log('ok - kept: a Node whose title has a list comes back as one Node');
