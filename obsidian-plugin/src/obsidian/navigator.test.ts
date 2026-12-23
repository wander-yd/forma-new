// Forma's items in Notebook Navigator's own menus (page-tree.md PT7), with a stand-in for its Menus API. Run with `npm test`.

import assert from 'node:assert/strict';
import { NavigatorLink, parseApiVersion, type NavigatorApi, type NavItem } from './navigator';
import type { PageFile, TreeWrite } from '../pagetree';

type Ctx = { addItem: (cb: (i: NavItem) => unknown) => unknown; file?: { path: string; extension: string }; folder?: { path: string }; selection?: { mode: string } };
interface Row { title: string; icon?: string; disabled?: boolean; click: () => void }

/** A Navigator: remembers the callbacks, builds a menu by calling them the way it does. */
function fakeNavigator(version: string | undefined = '2.0.0') {
  const fileCbs = new Set<(c: Ctx) => void>();
  const folderCbs = new Set<(c: Ctx) => void>();
  const api: NavigatorApi = {
    ...(version === undefined ? {} : { getVersion: () => version }),
    menus: {
      registerFileMenu: (cb) => { fileCbs.add(cb as never); return () => { fileCbs.delete(cb as never); }; },
      registerFolderMenu: (cb) => { folderCbs.add(cb as never); return () => { folderCbs.delete(cb as never); }; },
    },
  };
  const build = (cbs: Set<(c: Ctx) => void>, ctx: Omit<Ctx, 'addItem'>): Row[] => {
    const rows: Row[] = [];
    const addItem = (cb: (i: NavItem) => unknown): void => {
      const r: Row = { title: '', click: () => {} };
      const item: NavItem = {
        setTitle: (t) => { r.title = t; return item; }, setIcon: (i) => { r.icon = i; return item; },
        setDisabled: (d) => { r.disabled = d; return item; }, onClick: (f) => { r.click = f; return item; },
      };
      cb(item); rows.push(r);
    };
    for (const cb of cbs) cb({ ...ctx, addItem });
    return rows;
  };
  return {
    api, fileCbs, folderCbs,
    fileMenu: (path: string, mode = 'single') => build(fileCbs, { file: { path, extension: path.slice(path.lastIndexOf('.') + 1) }, selection: { mode } }),
    folderMenu: (path: string) => build(folderCbs, { folder: { path } }),
  };
}

const page = (path: string, id: string, tree: PageFile['tree'] = null): PageFile => ({ path, id, kind: 'page', created: '2026-01-01T00:00:00Z', tree });
const FILES = [page('P/A.forma', 'a', { rank: 'a' }), page('P/B.forma', 'b', { rank: 'b' }), page('P/C.forma', 'c', { rank: 'c' })];

function setup(nav: ReturnType<typeof fakeNavigator> | undefined, files: PageFile[] = FILES) {
  const state = { nav, wrote: [] as TreeWrite[][], made: [] as [string, boolean][], told: [] as string[], ok: true };
  const link = new NavigatorLink({
    api: () => state.nav?.api,
    files: async () => files,
    write: async (w) => { state.wrote.push(w); return state.ok; },
    newMap: (folder, centre) => { state.made.push([folder.path, centre]); },
    notice: (m) => { state.told.push(m); },
  });
  return { state, link };
}
const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

(async () => {
// parseApiVersion
assert.deepEqual(parseApiVersion('1.2.0'), [1, 2]);
assert.deepEqual(parseApiVersion('2.0.0-beta'), [2, 0]);
assert.equal(parseApiVersion('x'), null);

// Navigator not installed or off: nothing happens, nothing throws, every later check is quiet.
{
  const { link } = setup(undefined);
  link.check(); link.check(); link.stop();
}

// Installed: Forma's items are in a .forma file's menu and in a folder's menu.
{
  const nav = fakeNavigator();
  const { state, link } = setup(nav);
  link.check();
  assert.equal(nav.fileCbs.size, 1); assert.equal(nav.folderCbs.size, 1);
  link.check(); // a second look registers nothing twice
  assert.equal(nav.fileCbs.size, 1);

  assert.deepEqual(nav.fileMenu('P/B.forma').map((r) => r.title), ['Make Subpage', 'Promote Subpage', 'Move Up', 'Move Down']);
  assert.deepEqual(nav.fileMenu('Notes/a.md'), [], 'not a Forma file: nothing added');
  assert.deepEqual(nav.fileMenu('P/B.forma', 'multiple'), [], 'several files: nothing added');
  assert.deepEqual(nav.fileMenu('P/B (conflict 2026-01-01 1030).forma'), [], 'a conflict copy is not a page');
  assert.deepEqual(nav.fileMenu('P/Old.xmind'), [], 'an .xmind has no place to keep');

  // Move Down on B swaps with C (the same writes the page list makes).
  nav.fileMenu('P/B.forma')[3].click();
  await flush();
  assert.equal(state.wrote.length, 1);
  assert.ok(state.wrote[0].length > 0);

  // Make Subpage on the first page cannot be done: told, nothing written.
  nav.fileMenu('P/A.forma')[0].click();
  await flush();
  assert.equal(state.wrote.length, 1);
  assert.equal(state.told.length, 1);

  assert.deepEqual(nav.folderMenu('P').map((r) => r.title), ['New Forma space', 'New mind map']);
  nav.folderMenu('P')[0].click(); nav.folderMenu('P')[1].click();
  assert.deepEqual(state.made, [['P', false], ['P', true]]);

  link.stop();
  assert.equal(nav.fileCbs.size, 0); assert.equal(nav.folderCbs.size, 0, 'stop takes the items out');
}

// Navigator loaded after Forma: the first look finds nothing, a later one registers.
{
  const { state, link } = setup(undefined);
  link.check();
  const nav = fakeNavigator();
  state.nav = nav;
  link.check();
  assert.equal(nav.fileCbs.size, 1);
  // Navigator turned off and on again (a new api object): the items move to it, the old ones are dropped.
  const again = fakeNavigator();
  state.nav = again;
  link.check();
  assert.equal(nav.fileCbs.size, 0); assert.equal(again.fileCbs.size, 1);
  // turned off: the old registration is let go without an error
  state.nav = undefined;
  link.check();
  assert.equal(again.fileCbs.size, 0);
}

// An old Navigator (no Menus API, or one before 1.2.0): nothing registered, no error.
{
  const none = setup({ api: {} } as never);
  none.link.check();
  const old = fakeNavigator('1.1.0');
  const { link } = setup(old);
  link.check();
  assert.equal(old.fileCbs.size, 0);
  // no version given but the API is there: used
  const unversioned = fakeNavigator(undefined);
  setup(unversioned).link.check();
  assert.equal(unversioned.fileCbs.size, 1);
}

// A Navigator that throws while registering or while Forma builds its items does not break Forma.
{
  const bad: NavigatorApi = { getVersion: () => '2.0.0', menus: { registerFileMenu: () => { throw new Error('boom'); }, registerFolderMenu: () => () => {} } };
  const { state, link } = setup(undefined);
  state.nav = { api: bad } as never;
  link.check(); link.stop();
  const nav = fakeNavigator();
  const t = setup(nav, FILES);
  t.link.check();
  for (const cb of nav.fileCbs) cb({ addItem: () => { throw new Error('menu gone'); }, file: { path: 'P/B.forma', extension: 'forma' }, selection: { mode: 'single' } });
}

// A Navigator whose Menus API comes a little later (same api object): looked at again until it takes the items.
{
  const late: NavigatorApi = {};
  const { state, link } = setup(undefined);
  state.nav = { api: late } as never;
  link.check();
  const nav = fakeNavigator();
  late.menus = nav.api.menus;
  link.check();
  assert.equal(nav.fileCbs.size, 1);
}

// Two quick clicks are done one after the other.
{
  const nav = fakeNavigator();
  const order: string[] = [];
  const link = new NavigatorLink({
    api: () => nav.api, files: async () => { order.push('read'); return FILES; },
    write: async () => { order.push('write-start'); await flush(); order.push('write-end'); return true; },
    newMap: () => {}, notice: () => {},
  });
  link.check();
  nav.fileMenu('P/B.forma')[3].click(); nav.fileMenu('P/B.forma')[2].click();
  // Both writes take their turns: waited for, not timed (a slow machine took longer than a fixed wait).
  for (let i = 0; i < 200 && order.length < 6; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(order, ['read', 'write-start', 'write-end', 'read', 'write-start', 'write-end']);
}

// A write that fails is not told twice (the page marks already said why).
{
  const nav = fakeNavigator();
  const { state, link } = setup(nav);
  state.ok = false;
  link.check();
  nav.fileMenu('P/B.forma')[3].click();
  await flush();
  assert.equal(state.told.length, 0);
}
console.log('navigator menus: ok');
})().catch((e) => { console.error(e); process.exitCode = 1; });
