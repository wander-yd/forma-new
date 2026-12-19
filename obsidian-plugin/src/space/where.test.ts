// Where this tab is looking (src/space/where.ts, X5 of docs/research/2026-12-19-review.md): one branch or all, the
// floating objects together, the files above through doors. The screen used to keep this itself (mapscreen.ts); these
// checks pin what it did, so moving it changed nothing. Run with `npm test`.

import assert from 'node:assert/strict';
import type { RawTopic } from '../xmind';
import type { Pan } from './viewport';
import { FLOATING_ID } from '../floating';
import { Where, WhereDeps } from './where';

const t = (id: string, kids: RawTopic[] = [], over: Partial<RawTopic> = {}): RawTopic => ({ id, title: id, ...(kids.length ? { children: { attached: kids } } : {}), ...over });
const build = (): RawTopic => {
  const r = t('root', [t('work', [t('a', [t('a1')]), t('b')]), t('home', [t('h1')])]);
  r.children!.detached = [t('note', [], { position: { x: 0, y: 300 } }), t('fl', [t('fl1')], { position: { x: 400, y: 0 } })];
  return r;
};

/** A screen that records what the look asked of it. */
function screen(root: RawTopic | null = build(), above: string[] = []) {
  const log: string[] = [];
  const s = {
    root, selected: [] as string[], fitted: true, pan: { tx: 1, ty: 2, scale: 1 } as Pan, panels: new Set<string>(), tabsOff: false,
    log, above,
  };
  const deps: WhereDeps = {
    root: () => s.root,
    view: { get fitted() { return s.fitted; }, get pan() { return s.pan; }, unfit: () => { log.push('unfit'); } },
    settle: () => { log.push('settle'); },
    render: () => { log.push('render'); },
    selected: () => s.selected,
    select: (ids) => { s.selected = ids; },
    told: (id) => { log.push(`told ${id}`); },
    titleSoon: () => { log.push('title'); },
    revealSoon: () => { log.push('reveal'); },
    above: () => s.above.map((label) => ({ label })),
    fileUp: () => { log.push('file up'); },
    panel: (id) => s.panels.has(id),
    label: (title) => title.toUpperCase(),
    pageName: () => '',
    tabsOff: () => s.tabsOff,
  };
  return { s, where: new Where(deps) };
}

// ------------------------------------------------ choosing a look
{
  const { s, where } = screen();
  assert.equal(where.id, null, 'all branches to start with');
  where.go('work');
  assert.equal(where.id, 'work');
  assert.deepEqual(s.selected, ['work'], 'the branch looked at is selected');
  assert.deepEqual(s.log, ['settle', 'unfit', 'title', 'render', 'told work', 'reveal'], 'typing ends, the view moves to it, the tab is told');
  assert.deepEqual(where.back, { tx: 1, ty: 2, scale: 1 }, 'where all branches were seen is kept');
  s.log.length = 0;
  where.go('work');
  assert.deepEqual(s.log, [], 'the same look again does nothing');
  where.go('root');
  assert.equal(where.id, 'work', 'the central Node is no look');
  where.go('nope');
  assert.equal(where.id, 'work', 'a Node not in the file is no look');
  where.go('a');
  assert.deepEqual(where.back, { tx: 1, ty: 2, scale: 1 }, 'going deeper keeps where all branches were seen');
}
{
  const { s, where } = screen();
  s.selected = ['a1', 'note', 'fl1'];
  where.go(FLOATING_ID);
  assert.equal(where.id, FLOATING_ID);
  assert.deepEqual(s.selected, ['note', 'fl1'], 'all the floating objects: the selection keeps what is still shown');
}
{
  const { s, where } = screen(null);
  where.go('work');
  assert.equal(where.id, null, 'no file: nothing to look at');
  assert.deepEqual(s.log, []);
}
{
  const { s, where } = screen();
  s.fitted = false;
  where.go('work');
  assert.equal(where.back, null, 'a view not placed yet is not kept');
}

// ------------------------------------------------ floating objects made after the choice are drawn with it
{
  const { s, where } = screen();
  where.go('work');
  assert.equal(where.kept(s.root!), undefined, 'nothing made since');
  (s.root!.children!.detached as RawTopic[]).push(t('new', [], { position: { x: 9, y: 9 } }));
  assert.deepEqual([...where.kept(s.root!)!], ['new']);
  assert.deepEqual((where.shown(s.root!).children!.detached as RawTopic[]).map((x) => x.id), ['new'], 'the drawn tree has the new note beside the branch');
  assert.equal(where.inSight('new'), true, 'so a jump to it does not end the look');
  where.go(null);
  assert.equal(where.kept(s.root!), undefined, 'no look: nothing kept');
  assert.equal(where.shown(s.root!), s.root, 'all branches: the file\'s own tree');
}

// ------------------------------------------------ what the drawing reads
{
  const { s, where } = screen();
  assert.equal(where.mainBranches(s.root!), null);
  assert.equal(where.floatingTops(s.root!), null);
  where.go('a');
  assert.deepEqual(where.mainBranches(s.root!)!.map((x) => x.id), ['work', 'home'], 'a look: the file\'s main branches, for their colours');
  assert.deepEqual(where.floatingTops(s.root!)!.map((x) => x.id), ['note', 'fl']);
}

// ------------------------------------------------ before a draw: a look the file no longer allows ends
{
  const { s, where } = screen();
  where.go('a');
  s.log.length = 0;
  where.check();
  assert.equal(where.id, 'a', 'still there: kept');
  s.root!.children!.attached![0].children!.attached!.splice(0, 1); // 'a' deleted
  where.check();
  assert.equal(where.id, null);
  assert.deepEqual(s.log, ['unfit', 'title', 'told null'], 'the tab is told, the next draw puts the view back');
}
{
  // A tab restored before its file was shown takes the floating objects there are at its first draw.
  const { s, where } = screen();
  where.restore('work', false);
  assert.equal(where.id, 'work');
  assert.deepEqual(s.log, [], 'not shown yet: no draw');
  where.check();
  assert.equal(where.kept(s.root!), undefined, 'the notes there at the first draw are not "made after"');
}
{
  const { s, where } = screen();
  where.restore('work', true);
  assert.deepEqual(s.log, ['unfit', 'render'], 'shown already: drawn at once');
  assert.equal(where.back, null, 'a restored tab has no place of all branches to go back to');
  s.log.length = 0;
  where.restore('work', true);
  assert.deepEqual(s.log, [], 'the same again does nothing');
}

// ------------------------------------------------ a jump to a hidden Node ends the look
{
  const { s, where } = screen();
  where.go('work');
  s.log.length = 0;
  assert.equal(where.leaveFor('a1'), false, 'in sight: the look stays');
  assert.equal(where.leaveFor('h1'), true);
  assert.equal(where.id, null);
  assert.deepEqual(s.log, ['unfit', 'title', 'told null']);
  assert.equal(where.leaveFor('h1'), false, 'all shown: nothing to leave');
}

// ------------------------------------------------ ↑ and Alt+↑: one level up, then the file above
{
  const { s, where } = screen();
  where.go('a1');
  where.up();
  assert.equal(where.id, 'a');
  where.up(); where.up();
  assert.equal(where.id, null, 'a main branch goes to the whole file');
  s.log.length = 0;
  where.up();
  assert.deepEqual(s.log, ['file up'], 'the whole file: up through the door');
  where.go('fl1');
  where.up(); where.up();
  assert.equal(where.id, FLOATING_ID, 'a floating object goes to Floating');
}

// ------------------------------------------------ Ctrl+;
{
  const { s, where } = screen();
  s.selected = ['work'];
  where.toggle();
  assert.equal(where.id, 'work');
  where.toggle();
  assert.equal(where.id, null, 'again: back to all');
  s.selected = ['b'];
  where.toggle();
  assert.equal(where.id, null, 'a Node with no children has no branch to show');
  s.selected = ['note'];
  where.toggle();
  assert.equal(where.id, 'note', 'a floating note can be looked at alone');
  where.toggle();
  s.selected = ['work']; s.panels.add('work');
  where.toggle();
  assert.equal(where.id, null, 'a Node drawn as a board is one piece');
}

// ------------------------------------------------ the tabs and the path
{
  const { s, where } = screen(build(), ['Academic']);
  const root = s.root!;
  assert.deepEqual(where.tabs(root)!.map((x) => x.label), ['', 'WORK', 'HOME', 'Floating']);
  s.tabsOff = true;
  assert.equal(where.tabs(root), null, 'tabs turned off and all shown: none');
  assert.deepEqual(where.path(root).map((x) => x.label), ['Academic', 'ROOT'], 'the file above through a door, then this file');
  where.go('a');
  assert.deepEqual(where.tabs(root)!.map((x) => x.active), [false, true, false, false], 'a look shows the tabs anyway: the way back');
  assert.deepEqual(where.path(root).map((x) => x.label), ['Academic', 'ROOT', 'WORK', 'A']);
  assert.deepEqual(where.steps(root).map((x) => x.label), ['ROOT', 'WORK', 'A'], 'the steps of this file alone (what a › lists)');
  assert.equal(where.tabWord('Home'), 'Home', 'a branch look: the tab names the branch in view (the screen reads it)');
}
{
  const { s, where } = screen();
  assert.deepEqual(where.path(s.root!), [], 'all shown, no door above: no path');
  assert.equal(where.tabWord('Work'), 'Work');
  where.go(FLOATING_ID);
  assert.equal(where.tabWord('Work'), 'Floating', 'all floating: the tab says Floating');
}

// ------------------------------------------------ a file is loaded or the draw is done
{
  const { s, where } = screen();
  where.go('work');
  where.drawn();
  assert.notEqual(where.back, null, 'a look keeps where all were seen');
  where.go(null);
  where.drawn();
  assert.equal(where.back, null, 'back at all branches: the place was used by this draw');
  where.go('work');
  where.forget();
  assert.equal(where.back, null, 'another file: nothing of the last one');
  (s.root!.children!.detached as RawTopic[]).push(t('later'));
  where.check();
  assert.equal(where.kept(s.root!), undefined, 'the floating objects are taken again at the next draw');
}
console.log('ok - where this tab is (X5)');
