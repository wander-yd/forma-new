// The command list and the settings list (src/commands.ts, src/prefs.ts, src/obsidian/commands.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { formaCommands } from './commands';
import type { CommandHost, MapTarget } from './commands';
import { registerCommands } from './obsidian/commands';
import type { ObsidianCommand } from './obsidian/commands';
import { parsePrefs } from './prefs';
import { setMasterMap } from './sprint/master';

async function main(): Promise<void> {
const log: string[] = [];
const target = (over: Partial<MapTarget> = {}): MapTarget => ({
  file: { path: 'a.forma', extension: 'forma' }, hasFile: true, canShowSprint: false, canShare: true, share: () => log.push('share'), canPitch: true, pitch: () => log.push('pitch'), isPage: false, canTurnIntoPage: false, canTurnBack: false, turnIntoPage: () => log.push('into-page'), turnBack: () => log.push('turn-back'),
  askSprint: (b) => log.push(`ask:${b}`), showSprint: () => log.push('show'), pasteSeparateNotes: () => { log.push('paste'); },
  noteSizeReport: () => 'report', speedReport: () => 'speed', moveTo: () => log.push('move'), openTags: () => log.push('tags'), addNote: () => log.push('addnote'), addBoundary: () => log.push('boundary'), addSummary: () => log.push('summary'), connectTo: () => log.push('connectto'), connectSelected: () => log.push('connect'), openWhen: () => log.push('when'), searchSpace: () => log.push('search'), showKeys: () => log.push('keys'), recentre: () => log.push('recentre'), fitAll: () => log.push('fitall'), fitSelection: () => log.push('fitsel'), nameFileAfterRoot: () => log.push('name'), nameTab: () => log.push('nametab'), toggleTopBar: () => log.push('topbar'), toggleBranchTabs: () => log.push('tabs'), toggleMinimap: () => log.push('minimap'), toggleHideDone: () => log.push('hidedone'), ...over,
});
let active: MapTarget | null = null;
let sidebar = true;
const host: CommandHost = {
  activeMap: () => active,
  newMap: async () => { log.push('new'); }, newCentreMap: async () => { log.push('new-centre'); }, convertMap: async (p) => { log.push(`convert:${p}`); },
  dumpClipboard: async () => { log.push('dump'); }, copyText: async (t) => { log.push(`copy:${t}`); },
  notify: (m) => log.push(`note:${m}`), quickCapture: () => log.push('capture'), quickSwitch: () => log.push('switch'), putBackMissing: (p) => log.push(`putback:${p}`), openDaywheel: async () => { log.push('wheel'); }, openTasks: async () => { log.push('tasks'); }, tryDrawing: async () => { log.push('draw'); }, rebuildSearchCopies: () => log.push('rebuild'),
  canOpenOutline: () => sidebar, openOutline: async () => { log.push('outline'); },
};
const cmds = formaCommands(host);
const by = (id: string) => cmds.find((c) => c.id === id)!;

// ids are unique and kept (users bind hotkeys to them)
assert.deepEqual(cmds.map((c) => c.id), ['convert-to-forma', 'new-sprint', 'show-sprint', 'new-mind-map', 'new-centre-map', 'save-clipboard-formats', 'paste-separate-notes', 'debug-note-sizes', 'debug-speed', 'add-note', 'move-to', 'tags', 'boundary', 'summary', 'connect-to', 'connect', 'when', 'search-space', 'show-keys', 'pitch', 'share', 'quick-switch', 'recentre', 'back-to-top', 'turn-into-page', 'turn-back-into-map', 'fit-all', 'fit-selection', 'name-file-after-root', 'name-tab', 'toggle-top-bar', 'toggle-branch-tabs', 'toggle-hide-done', 'toggle-minimap', 'put-back-attachments', 'quick-capture', 'open-day-planner', 'open-tasks', 'try-drawing', 'rebuild-search-copies', 'open-outline']);
assert.deepEqual(cmds.filter((c) => !c.available).map((c) => c.id), ['new-mind-map', 'new-centre-map', 'save-clipboard-formats', 'quick-switch', 'quick-capture', 'open-day-planner', 'open-tasks', 'try-drawing', 'rebuild-search-copies']);

// Quick switch works from anywhere (no map needed) and is the one command with a key of its own.
by('quick-switch').run();
assert.deepEqual(log.splice(0), ['switch']);
const registered: ObsidianCommand[] = [];
registerCommands((c) => registered.push(c), cmds);
assert.deepEqual(registered.filter((c) => c.hotkeys).map((c) => [c.id, c.hotkeys]), [['quick-switch', [{ modifiers: ['Mod', 'Shift'], key: 'o' }]]]);

// no map in focus: every map command is off
for (const id of ['convert-to-forma', 'new-sprint', 'show-sprint', 'paste-separate-notes', 'debug-note-sizes', 'add-note', 'move-to', 'tags', 'boundary', 'summary', 'connect-to', 'connect', 'when', 'search-space', 'recentre', 'back-to-top', 'turn-into-page', 'turn-back-into-map', 'fit-all', 'fit-selection', 'name-file-after-root', 'name-tab', 'toggle-top-bar', 'toggle-branch-tabs', 'toggle-hide-done', 'toggle-minimap', 'put-back-attachments']) assert.equal(by(id).available!(), false, id);

// convert applies to .xmind only
active = target();
assert.equal(by('convert-to-forma').available!(), false);
active = target({ file: { path: 'b.xmind', extension: 'xmind' } });
assert.equal(by('convert-to-forma').available!(), true);
by('convert-to-forma').run();
assert.deepEqual(log.splice(0), ['convert:b.xmind']);

// New Sprint: on the master map, or while none is picked
active = target();
setMasterMap(() => '');
assert.equal(by('new-sprint').available!(), true);
setMasterMap(() => 'other.forma');
assert.equal(by('new-sprint').available!(), false);
setMasterMap(() => 'a.forma');
assert.equal(by('new-sprint').available!(), true);
by('new-sprint').run();
assert.deepEqual(log.splice(0), ['ask:false']);
active = target({ hasFile: false, file: null });
assert.equal(by('new-sprint').available!(), false);

// Name file after central Node: a .forma file only (FN13)
active = target({ file: { path: 'a.xmind', extension: 'xmind' } });
assert.equal(by('name-file-after-root').available!(), false);
active = target({ file: { path: 'a.forma', extension: 'forma' } });
assert.equal(by('name-file-after-root').available!(), true);
by('name-file-after-root').run();
assert.deepEqual(log.splice(0), ['name']);
// A page's file name is always its title (PG2): the command has nothing to do there.
active = target({ file: { path: 'a.forma', extension: 'forma' }, isPage: true });
assert.equal(by('name-file-after-root').available!(), false, 'not on a page');

// Name this tab…: any map (the name is the tab's own, not the file's)
active = target({ file: { path: 'a.xmind', extension: 'xmind' } });
assert.equal(by('name-tab').available!(), true);
assert.equal(by('name-tab').name, 'Name this tab…');
by('name-tab').run();
assert.deepEqual(log.splice(0), ['nametab']);

// Share…: where the space can be shared
active = target({ canShare: false });
assert.equal(by('share').available!(), false);
active = target();
by('share').run();
assert.deepEqual(log.splice(0), ['share']);

// Show Sprint
active = target();
assert.equal(by('show-sprint').available!(), false);
active = target({ canShowSprint: true });
assert.equal(by('show-sprint').available!(), true);

// The outline: from anywhere, but only where there is a sidebar (not on a phone)
assert.equal(by('open-outline').name, 'Open Forma outline');
assert.equal(by('open-outline').available!(), true);
by('open-outline').run();
assert.deepEqual(log.splice(0), ['outline']);
sidebar = false;
assert.equal(by('open-outline').available!(), false);
sidebar = true;

// Recentre on a mind map, Back to top on a page (docs/design/page-space.md): one move, two names. A hotkey set on
// Recentre still works on a page (it goes to the top there).
active = target();
assert.equal(by('recentre').available!(), true);
assert.equal(by('back-to-top').available!(), false);
active = target({ isPage: true });
assert.equal(by('recentre').available!(), true, 'a Recentre hotkey keeps working on a page');
assert.equal(by('back-to-top').available!(), true);
by('back-to-top').run(); by('recentre').run();
assert.deepEqual(log.splice(0), ['recentre', 'recentre']);
// Turn into page / Turn back into mind map (src/centre.ts): each only where it applies.
active = target({ canTurnIntoPage: true });
assert.equal(by('turn-into-page').name, 'Turn into page');
assert.equal(by('turn-into-page').available!(), true);
assert.equal(by('turn-back-into-map').available!(), false);
by('turn-into-page').run();
active = target({ isPage: true, canTurnBack: true });
assert.equal(by('turn-into-page').available!(), false, 'a page is not turned into a page');
assert.equal(by('turn-back-into-map').name, 'Turn back into mind map');
assert.equal(by('turn-back-into-map').available!(), true);
by('turn-back-into-map').run();
active = target({ isPage: true });
assert.equal(by('turn-back-into-map').available!(), false, 'a page that was never a map has no way back');
assert.deepEqual(log.splice(0), ['into-page', 'turn-back']);
assert.equal(by('new-centre-map').name, 'New mind map');
assert.equal(by('new-mind-map').name, 'New Forma space');
active = target();

// the rest
by('move-to').run(); by('tags').run(); by('when').run(); by('search-space').run(); by('recentre').run(); by('fit-all').run(); by('fit-selection').run(); by('toggle-top-bar').run(); by('toggle-branch-tabs').run(); by('toggle-hide-done').run(); by('toggle-minimap').run(); by('paste-separate-notes').run(); by('new-mind-map').run(); by('new-centre-map').run(); by('quick-capture').run(); by('open-day-planner').run(); by('open-tasks').run(); by('try-drawing').run(); by('rebuild-search-copies').run();
assert.deepEqual(log.splice(0), ['move', 'tags', 'when', 'search', 'recentre', 'fitall', 'fitsel', 'topbar', 'tabs', 'hidedone', 'minimap', 'paste', 'new', 'new-centre', 'capture', 'wheel', 'tasks', 'draw', 'rebuild']);
by('debug-note-sizes').run();
await Promise.resolve(); await Promise.resolve();
assert.deepEqual(log.splice(0), ['copy:report', 'note:Forma: note size report copied. Paste it into the chat.']);
by('debug-speed').run();
await Promise.resolve(); await Promise.resolve();
assert.deepEqual(log.splice(0), ['copy:speed', 'note:Forma: speed report copied. Paste it into the chat.']);
assert.equal(by('debug-speed').name, 'Debug: copy speed report');
active = null;
assert.equal(by('debug-speed').available!(), false);
active = target();
const failing: CommandHost = { ...host, dumpClipboard: async () => { throw new Error('denied'); } };
formaCommands(failing).find((c) => c.id === 'save-clipboard-formats')!.run();
await Promise.resolve(); await Promise.resolve();
assert.deepEqual(log.splice(0), ['note:Forma: could not read the clipboard: denied']);

// Obsidian registration: callback when always on, checkCallback otherwise
const added: ObsidianCommand[] = [];
registerCommands((c) => added.push(c), cmds);
assert.equal(added.length, cmds.length);
const reg = (id: string) => added.find((c) => c.id === id)!;
assert.ok(reg('new-mind-map').callback && !reg('new-mind-map').checkCallback);
assert.ok(reg('new-centre-map').callback && !reg('new-centre-map').checkCallback);
active = null;
assert.equal(reg('move-to').checkCallback!(true), false);
assert.equal(reg('move-to').checkCallback!(false), false);
active = target();
assert.equal(reg('move-to').checkCallback!(true), true);
assert.deepEqual(log.splice(0), [], 'checking only asks');
assert.equal(reg('move-to').checkCallback!(false), true);
assert.deepEqual(log.splice(0), ['move']);

// settings list: defaults, wrong kinds, stored values
const def = parsePrefs(undefined);
assert.deepEqual(parsePrefs({}), def);
assert.deepEqual(parsePrefs({ plannerMode: 'x', plannerSplit: 3, plannerRules: 5, captureMap: 1, plannerCategories: 'no' }), def);
assert.equal(def.plannerMode, 'single'); assert.equal(def.plannerSplit, 'ampm'); assert.equal(def.plannerActivities, true);
assert.equal(def.plannerNumbers, false); assert.equal(def.captureMap, ''); assert.equal(def.plannerFolder, 'My week');
assert.deepEqual(def.plannerCategories, {});
const set = parsePrefs({ captureMap: 'Inbox/M.forma', plannerMode: 'dual', plannerSplit: 'sunnight', plannerRules: 'r', plannerSquare: true, plannerQuarters: true,
  plannerActivities: false, plannerNumbers: true, plannerDebug: true, plannerTimeLabels: true, plannerFolder: 'nope', plannerPhrase: 'I promise' });
assert.equal(set.captureMap, 'Inbox/M.forma'); assert.equal(set.plannerMode, 'dual'); assert.equal(set.plannerSplit, 'sunnight');
assert.equal(set.plannerRules, 'r'); assert.equal(set.plannerSquare, true); assert.equal(set.plannerQuarters, true);
assert.equal(set.plannerActivities, false); assert.equal(set.plannerNumbers, true); assert.equal(set.plannerDebug, true); assert.equal(set.plannerTimeLabels, true);
assert.equal(def.plannerPhrase, 'I am committed to deliver'); assert.equal(set.plannerPhrase, 'I promise');
assert.equal(set.plannerFolder, 'My week', 'a plan that does not exist falls back to the first');
console.log('commands and settings ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
