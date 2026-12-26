// Forma's commands as one list of data (S6 of the standalone plan). Nothing here knows Obsidian or the page: each command
// says what it is called, when it applies and what it does, through a `CommandHost` the app fills in. The app's shell
// (main.ts for Obsidian) only registers the list: `register()` in src/obsidian/commands.ts.

import { isMasterMap, masterMapPath } from './sprint/master';
import { NEW_MIND_MAP_LABEL, NEW_SPACE_LABEL, TURN_BACK_LABEL, TURN_INTO_PAGE_LABEL } from './labels';

/** The Forma map that has the focus, as the commands see it. */
export interface MapTarget {
  /** Vault path and extension of its file; null while it has none. */
  file: { path: string; extension: string } | null;
  hasFile: boolean;
  canShowSprint: boolean;
  askSprint(fromBox: boolean): void;
  showSprint(): void;
  pasteSeparateNotes(): Promise<void> | void;
  noteSizeReport(): string;
  /** The speed report (src/core/speedlog.ts): counts, timings of the last open, edits and saves, as text. */
  speedReport(): string;
  moveTo(): void;
  openTags(): void;
  /** Add Markdown file…: pick an .md of the vault to show in the space. */
  addNote(): void;
  /** A boundary round the selected Nodes. */
  addBoundary(): void;
  /** A summary of the selected Nodes. */
  addSummary(): void;
  /** Connect to…: the next press on a thing is what the selected one is connected to. */
  connectTo(): void;
  /** Connects the two selected things. */
  connectSelected(): void;
  openWhen(): void;
  searchSpace(): void;
  /** The "Keys" window: every key and mouse action of a space. */
  showKeys(): void;
  /** Pitch: the space full screen, part by part; and whether it can be. */
  readonly canPitch: boolean;
  pitch(): void;
  /** The Share window, and whether the file can be shared. */
  readonly canShare: boolean;
  share(): void;
  recentre(): void;
  /** The space is a page (src/page.ts): Recentre is "Back to top" there. */
  readonly isPage: boolean;
  /** A mind map can become a page (src/centre.ts), and a page made from one can become the mind map again. */
  readonly canTurnIntoPage: boolean;
  readonly canTurnBack: boolean;
  turnIntoPage(): void;
  turnBack(): void;
  fitAll(): void;
  fitSelection(): void;
  /** Names the file after the central Node once, and it follows from then on (docs/design/file-name-follows-root.md, FN13). */
  nameFileAfterRoot(): void;
  /** Asks for a name for this tab (kept in the tab's own state, never in the file); empty goes back to the automatic one. */
  nameTab(): void;
  /** Shows or hides the format bar at the top of the space (design top-toolbar.md). */
  toggleTopBar(): void;
  /** Shows or hides the main-branch tabs at the top of the space (this device; while one branch is shown they stay). */
  toggleBranchTabs(): void;
  toggleMinimap(): void;
  /** Hides the Done Nodes of this tab, or shows them again (docs/design/top-bar-display.md; never in the file). */
  toggleHideDone(): void;
}

/** What the commands need from the app. */
export interface CommandHost {
  /** The map in the focused tab, null when the focus is somewhere else. */
  activeMap(): MapTarget | null;
  /** A new Forma space: a page (docs/design/page-space.md). */
  newMap(): Promise<void>;
  /** A new mind map with a central Node. */
  newCentreMap(): Promise<void>;
  convertMap(path: string): Promise<void>;
  dumpClipboard(): Promise<void>;
  copyText(text: string): Promise<void>;
  notify(message: string): void;
  quickCapture(): void;
  /** The box that goes to any space, Node or note box by part of its name (docs/design/search.md). */
  quickSwitch(): void;
  /** Offers to put back, from the vault's trash, attachments the space in file [path] shows and cannot find. */
  putBackMissing(path: string): void;
  openDaywheel(): Promise<void>;
  openTasks(): Promise<void>;
  /** The sheet to feel the pen's delay on (src/drawtry.ts). */
  tryDrawing(): Promise<void>;
  /** Writes every search copy again (src/search/copies.ts), and says what it did. */
  rebuildSearchCopies(): void;
  /** Opens the Forma outline in the right sidebar (src/outline/panel.ts); false where there is no sidebar to use (a phone). */
  canOpenOutline(): boolean;
  openOutline(): Promise<void>;
}

export interface FormaCommand {
  id: string;
  name: string;
  /** The key it has until the user sets another (Obsidian's Settings ▸ Hotkeys). */
  hotkeys?: { modifiers: ('Mod' | 'Shift')[]; key: string }[];
  /** Left out: always applies. Else the command is offered (palette, hotkey) only while this is true. */
  available?(): boolean;
  run(): void;
}

/** Every command, in the order they are registered. */
export function formaCommands(host: CommandHost): FormaCommand[] {
  const map = (): MapTarget | null => host.activeMap();
  const onMap = (): boolean => map() !== null;
  return [
    {
      id: 'convert-to-forma', name: 'Convert this map to .forma',
      available: () => map()?.file?.extension === 'xmind',
      run: () => { const f = map()?.file; if (f) void host.convertMap(f.path); },
    },
    {
      id: 'new-sprint', name: 'New Sprint',
      // On the master map; or while none is picked, so the notice can say where to pick it.
      available: () => { const v = map(); return !!v?.hasFile && (isMasterMap(v.file?.path) || masterMapPath() === ''); },
      run: () => map()?.askSprint(false),
    },
    {
      id: 'show-sprint', name: 'Show Sprint',
      // The box of the Sprint that runs, on the master map (docs/design/sprint-module.md).
      available: () => !!map()?.canShowSprint,
      run: () => map()?.showSprint(),
    },
    { id: 'new-mind-map', name: NEW_SPACE_LABEL, run: () => void host.newMap() },
    { id: 'new-centre-map', name: NEW_MIND_MAP_LABEL, run: () => void host.newCentreMap() },
    {
      id: 'save-clipboard-formats', name: 'Save clipboard formats to a note',
      run: () => void host.dumpClipboard().catch((e: Error) => host.notify(`Forma: could not read the clipboard: ${e.message}`)),
    },
    {
      id: 'paste-separate-notes', name: 'Paste as separate notes (split at 2+ blank lines)',
      available: onMap,
      run: () => void map()?.pasteSeparateNotes(),
    },
    {
      id: 'debug-note-sizes', name: 'Debug: copy note size report',
      available: onMap,
      run: () => {
        const v = map();
        if (!v) return;
        void host.copyText(v.noteSizeReport()).then(
          () => host.notify('Forma: note size report copied. Paste it into the chat.'),
          (e: Error) => host.notify(`Forma: could not copy the report: ${e.message}`));
      },
    },
    {
      id: 'debug-speed', name: 'Debug: copy speed report',
      available: onMap,
      run: () => {
        const v = map();
        if (!v) return;
        void host.copyText(v.speedReport()).then(
          () => host.notify('Forma: speed report copied. Paste it into the chat.'),
          (e: Error) => host.notify(`Forma: could not copy the report: ${e.message}`));
      },
    },
    { id: 'add-note', name: 'Add Markdown file…', available: onMap, run: () => map()?.addNote() },
    { id: 'move-to', name: 'Move selected to…', available: onMap, run: () => map()?.moveTo() },
    { id: 'tags', name: 'Tags…', available: onMap, run: () => map()?.openTags() },
    { id: 'boundary', name: 'Boundary around selected', available: onMap, run: () => map()?.addBoundary() },
    { id: 'summary', name: 'Summary of selected', available: onMap, run: () => map()?.addSummary() },
    { id: 'connect-to', name: 'Connect to…', available: onMap, run: () => map()?.connectTo() },
    { id: 'connect', name: 'Connect the two selected', available: onMap, run: () => map()?.connectSelected() },
    { id: 'when', name: 'When…', available: onMap, run: () => map()?.openWhen() },
    { id: 'search-space', name: 'Search this space', available: onMap, run: () => map()?.searchSpace() },
    { id: 'show-keys', name: 'Show all keys', available: onMap, run: () => map()?.showKeys() },
    { id: 'pitch', name: 'Pitch', available: () => !!map()?.canPitch, run: () => map()?.pitch() },
    { id: 'share', name: 'Share…', available: () => !!map()?.canShare, run: () => map()?.share() },
    // Works from anywhere, a Markdown note too. Ctrl/Cmd+Shift+O: beside Obsidian's quick switcher (Ctrl+O), a key neither Obsidian nor Forma uses.
    { id: 'quick-switch', name: 'Quick switch', hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'o' }], run: () => host.quickSwitch() },
    // On a page there is no centre: the same move goes to the title at the top left (docs/design/page-space.md). Recentre
    // stays on a page too, so a hotkey set on it keeps working; Back to top is the name a page shows.
    { id: 'recentre', name: 'Recentre', available: onMap, run: () => map()?.recentre() },
    { id: 'back-to-top', name: 'Back to top', available: () => !!map()?.isPage, run: () => map()?.recentre() },
    { id: 'turn-into-page', name: TURN_INTO_PAGE_LABEL, available: () => !!map()?.canTurnIntoPage, run: () => map()?.turnIntoPage() },
    { id: 'turn-back-into-map', name: TURN_BACK_LABEL, available: () => !!map()?.canTurnBack, run: () => map()?.turnBack() },
    { id: 'fit-all', name: 'Fit whole map', available: onMap, run: () => map()?.fitAll() },
    { id: 'fit-selection', name: 'Fit selection', available: onMap, run: () => map()?.fitSelection() },
    { id: 'name-file-after-root', name: 'Name file after central Node', available: () => map()?.file?.extension === 'forma' && !map()?.isPage, run: () => map()?.nameFileAfterRoot() },
    { id: 'name-tab', name: 'Name this tab…', available: onMap, run: () => map()?.nameTab() },
    { id: 'toggle-top-bar', name: 'Show / hide format toolbar', available: onMap, run: () => map()?.toggleTopBar() },
    { id: 'toggle-branch-tabs', name: 'Show / hide top bar', available: onMap, run: () => map()?.toggleBranchTabs() },
    { id: 'toggle-hide-done', name: 'Hide Done (on / off)', available: onMap, run: () => map()?.toggleHideDone() },
    { id: 'toggle-minimap', name: 'Show / hide minimap', available: onMap, run: () => map()?.toggleMinimap() },
    { id: 'put-back-attachments', name: 'Put back missing attachments', available: () => !!map()?.file, run: () => { const f = map()?.file; if (f) host.putBackMissing(f.path); } },
    { id: 'quick-capture', name: 'Quick capture', run: () => host.quickCapture() },
    { id: 'open-day-planner', name: 'Open Daywheel', run: () => void host.openDaywheel() },
    { id: 'open-tasks', name: 'Open Tasks', run: () => void host.openTasks() },
    { id: 'try-drawing', name: 'Try drawing', run: () => void host.tryDrawing() },
    { id: 'rebuild-search-copies', name: 'Rebuild all search copies', run: () => host.rebuildSearchCopies() },
    { id: 'open-outline', name: 'Open Forma outline', available: () => host.canOpenOutline(), run: () => void host.openOutline() },
  ];
}
