// The one table of the menu and bar items that show in more than one place: their words, icon, command and key. A menu
// or bar picks what it has and puts it in its own order; it does not write these words or icons again
// (boundaries.test.ts). Items that show in one menu only stay where that menu is built. The format buttons of the note
// editor's bars have their own table, note/pm/format.ts.

import type { Command, MenuEntry, MenuItem } from './viewhost';
import type { PictureRef } from './attach/copyout';
import type { Arrows } from './connectors';
import { type ViewLook, LOOK_WORDS } from './board/branchview';

const item = (title: string, icon: string, cmd: Command): MenuItem => ({ title, icon, cmd });

export const CUT = item('Cut', 'scissors', { do: 'cut' });
export const COPY = item('Copy', 'copy', { do: 'copy' });
export const PASTE = item('Paste', 'clipboard-paste', { do: 'paste' });
/** An .md of the vault that is there already, shown in a note box (EM5). */
export const ADD_NOTE = item('Add Markdown file…', 'file-plus', { do: 'add-note' });
export const ADD_FILES = item('Add files…', 'paperclip', { do: 'add-files' });
/** New note on empty space: an empty note box where the space was pressed, typed in at once (as a double click does). */
export const NEW_NOTE = item('New note', 'sticky-note', { do: 'new-note' });
/** New Node on empty space: a floating Node where the space was pressed, typed in at once, as New note is. */
export const NEW_NODE = item('New Node', 'square', { do: 'new-node' });
/** A note box with a flowchart of one step, made by clicking from there (docs/design/flowchart.md, M4). */
export const NEW_FLOWCHART = item('New flowchart', 'workflow', { do: 'new-flowchart' });
export const SEARCH = item('Search', 'search', { do: 'search' });
export const FIT_ALL = item('Fit whole map', 'maximize', { do: 'fit-all' });
/** The Share window: a link that opens this space in a browser, to look at only (docs/design/share-link.md). */
export const SHARE = item('Share…', 'share-2', { do: 'share' });
/** Full screen, part by part (docs/design/pitch-mode.md): [id] and what is in it; left out: the whole space. */
export const pitchItem = (id?: string): MenuItem => item('Pitch', 'presentation', id === undefined ? { do: 'pitch' } : { do: 'pitch', id });
export const DUPLICATE = item('Duplicate', 'copy-plus', { do: 'duplicate' });
export const DELETE = item('Delete', 'trash-2', { do: 'delete' });
export const EDIT = item('Edit', 'pencil', { do: 'edit' });
/** A page's title is renamed, not edited: it types in it, as Edit does on a Node. */
export const RENAME = item('Rename', 'pencil', { do: 'edit' });
export const ADD_CHILD = item('Add child', 'corner-down-right', { do: 'add-child' });
export const ADD_SIBLING = item('Add sibling', 'plus', { do: 'add-sibling' });
/** On a card: the same child, under the word a board uses. */
export const ADD_SUBTASK = item('Add subtask', 'corner-down-right', { do: 'add-child' });
/** The note of Node [id] typed in where the Node is (on a phone in its note page); [has]: it holds one already. */
export const nodeNoteItem = (id: string, has: boolean): MenuItem => item(has ? 'Edit note' : 'Add note', 'file-text', { do: 'write-note', id });
export const COPY_LINK = item('Copy link', 'link', { do: 'copy-link' });
/** Opens the selected Node's title for typing with the link box (A3, design node-title-editing.md). */
export const ADD_LINK = item('Add link…', 'link', { do: 'add-link' });
export const COPY_OUTLINE = item('Copy as outline', 'list-ordered', { do: 'copy-outline' });
export const MOVE_TO = item('Move to…', 'folder-input', { do: 'move-to' });
export const TAGS = item('Tags…', 'tag', { do: 'tags' });
export const RECENTRE = item('Recentre', 'locate-fixed', { do: 'recentre' });
/** A selected box, whole, in view (the top bar). */
export const FIT = item('Fit', 'maximize', { do: 'fit-selection' });
/** On a page, which has no centre: Recentre goes to its title at the top left (docs/design/page-space.md). */
export const BACK_TO_TOP = item('Back to top', 'arrow-up-to-line', { do: 'recentre' });
/** Copy picture: the picture [target] (the file, as its embed line names it) alone on the clipboard, for a picture inside a Node or a note box. */
export const copyPictureItem = (picture: PictureRef, from: string | null = null): MenuItem => item('Copy picture', 'image', { do: 'copy-picture', ...picture, ...(from === null ? {} : { from }) });
export const lineLinkItem = (id: string, index: number): MenuItem => item('Copy link to line', 'link', { do: 'copy-line-link', id, index });

/** A named frame round neighbouring Nodes (docs/design/boundary-summary.md); Rename and Remove are for a selected one. */
export const BOUNDARY = item('Boundary', 'frame', { do: 'boundary', act: 'make' });
/** A bracket over neighbouring Nodes with a Node of its own that sums them up. */
export const SUMMARY = item('Summary', 'braces', { do: 'summary' });
export const RENAME_BOUNDARY = item('Rename', 'pencil', { do: 'boundary', act: 'name' });
export const REMOVE_BOUNDARY = item('Remove boundary', 'x', { do: 'boundary', act: 'remove' });
/** Of a free frame: down to a bar with what is in it out of sight, and back. */
export const foldBoundaryItem = (id: string, folded: boolean): MenuItem => item(folded ? 'Unfold' : 'Fold', folded ? 'chevrons-up-down' : 'chevrons-down-up', { do: 'boundary-fold', id, on: !folded });
export const FIT_BOUNDARY = item('Fit to contents', 'minimize-2', { do: 'boundary', act: 'fit' });
/** An empty free frame where the menu was opened. */
export const BOUNDARY_HERE = item('Boundary here', 'frame', { do: 'boundary', act: 'here' });
/** Colour ▸ Grey or one of the branch colours, in the order of core/colours.ts. */
export const COLOUR_HEAD = { title: 'Colour', icon: 'palette' };
const COLOUR_NAMES = ['Red', 'Orange', 'Green', 'Blue', 'Purple', 'Pink'];
/** [now]: the one that is ticked; undefined when several frames are picked. [of]: whose colour it is. */
export const colourItems = (now: number | null | undefined, of: 'boundary-colour' | 'connector-colour' = 'boundary-colour'): MenuItem[] => [null, ...COLOUR_NAMES.keys()].map((n) => ({
  title: n === null ? 'Grey' : COLOUR_NAMES[n], checked: n === now, cmd: { do: of, colour: n },
}));

/**
 * A connector (docs/design/connectors.md, C3) from the one thing [ids] to what is pressed next, or between the two. (Not
 * "line": that is a line of a note.)
 */
export const connectItem = (ids: readonly string[]): MenuItem => item(ids.length === 1 ? 'Connect to…' : 'Connect', 'spline', { do: 'connect', ids });
export const CONNECTOR_TEXT = item('Text', 'type', { do: 'connector', act: 'text' });
/** Arrow ▸ none, one (at the end it was pulled to) or both. */
export const ARROW_HEAD = { title: 'Arrow', icon: 'move-horizontal' };
export const arrowItems = (now: Arrows | undefined): MenuItem[] => ([['none', 'None'], ['end', 'One end'], ['both', 'Both ends']] as const)
  .map(([arrows, title]) => ({ title, checked: arrows === now, cmd: { do: 'connector-arrows', arrows } }));
/** A line that was bent runs its own way again. */
export const RESET_SHAPE = item('Reset shape', 'undo-2', { do: 'connector', act: 'reshape' });
export const OTHER_END = item('Go to other end', 'arrow-right', { do: 'connector', act: 'other-end' });
export const REMOVE_CONNECTOR = item('Remove connector', 'x', { do: 'connector', act: 'remove' });

/** A door (map-levels.md): a Node [id] that stands for another Forma file. */
export const openDoorItem = (id: string): MenuItem => item('Open its file', 'arrow-down-right', { do: 'door', act: 'open', id });
export const removeDoorItem = (id: string): MenuItem => item('Remove door', 'x', { do: 'door', act: 'remove', id });
/** A door leads to the file picked instead (its file was lost, or another one is meant). */
export const findFileItem = (id: string): MenuItem => item('Find the file…', 'search', { do: 'door', act: 'make', id });
export const makeDoorItem = (id: string): MenuItem => item('Make it a door to a file…', 'arrow-down-right', { do: 'door', act: 'make', id });
/** A branch to a file of its own, the Node staying as a door (map-levels.md, LV3), and back. */
export const moveOutItem = (id: string): MenuItem => item('Move to its own file', 'split', { do: 'door', act: 'out', id });
export const bringBackItem = (id: string): MenuItem => item('Bring back into this map', 'map', { do: 'door', act: 'back', id });

/** A note box's words in an .md of their own that the box goes on showing (docs/design/embedded-markdown.md, EM3), and back. */
export const makeFileItem = (id: string): MenuItem => item('Turn into Markdown file', 'file-text', { do: 'doc', act: 'make', id });
export const fileBackItem = (id: string): MenuItem => item('Bring back into this map', 'map', { do: 'doc', act: 'back', id });
export const openNoteItem = (id: string): MenuItem => item('Open in Obsidian', 'external-link', { do: 'doc', act: 'open', id });
export const chooseNoteItem = (id: string): MenuItem => item('Choose file…', 'search', { do: 'doc', act: 'choose', id });
/** The panel of a shown file's properties (EM6): [has], it has some. */
export const propertiesItem = (id: string, has: boolean): MenuItem => item(has ? 'Properties…' : 'Add property…', 'list-plus', { do: 'doc', act: 'props', id });

export const kanbanItem = (id: string): MenuItem => item('Turn into Kanban', 'kanban', { do: 'toggle-kanban', id });
export const mindMapItem = (id: string): MenuItem => item('Turn into Mind Map', 'network', { do: 'toggle-kanban', id });
export const ganttItem = (id: string): MenuItem => item('Turn into Gantt', 'gantt-chart', { do: 'toggle-gantt', id });
/** The same words as for a board, for a Node shown as a Gantt. */
export const ganttToMapItem = (id: string): MenuItem => item('Turn into Mind Map', 'network', { do: 'toggle-gantt', id });

const VIEW_ICONS: Record<ViewLook, string> = { kanban: 'kanban', gantt: 'gantt-chart', daywheel: 'clock' };
/** Another look at the branch of Node [id], beside it (docs/design/add-view.md); each look is one item of the list. */
export const ADD_VIEW_HEAD = { title: 'Add view', icon: 'panel-right-open' };
export const addViewItem = (id: string, as: ViewLook): MenuItem => item(LOOK_WORDS[as].menu, VIEW_ICONS[as], { do: 'add-view', id, as });
/** The box of a view goes; the Nodes it shows stay. */
export const REMOVE_VIEW = item('Remove view', 'x', { do: 'delete' });
/** A card drawn in a box beside the map, or the branch a box shows: goes to the Node itself. */
export const openInMapItem = (id: string): MenuItem => item('Open in map', 'map', { do: 'board-open', id });

/** The phone's way into and out of selecting several. */
export const multiSelectItem = (on: boolean): MenuItem => item(on ? 'Done selecting' : 'Multi-select', on ? 'check' : 'list-checks', { do: 'multi-select' });

/** A free picture or file [id], or a Node that can become a note box. */
export const intoNoteItem = (id: string): MenuItem => item('Put into note box', 'sticky-note', { do: 'file', key: 'to-note', id });
export const openInObsidianItem = (id: string): MenuItem => item('Open in Obsidian', 'external-link', { do: 'file', key: 'open', id });
export const resetSizeItem = (id: string): MenuItem => item('Reset size', 'move-diagonal-2', { do: 'file', key: 'reset-size', id });

/** The headings that open a list: Status ▸, Priority ▸, Branch ▸, More ▸ (the top bar's buttons of the same names too). */
export const STATUS_HEAD = { title: 'Status', icon: 'circle-dot' };
export const PRIORITY_HEAD = { title: 'Priority', icon: 'flag' };
export const WHEN_HEAD = { title: 'When', icon: 'calendar' };
/** The phone's and a bar's way to the When sheet or window. */
export const WHEN_PICK = item('When…', 'calendar', { do: 'when-pick' });
export const BRANCH_HEAD = { title: 'Branch', icon: 'list-tree' };
export const MORE_HEAD = { title: 'More', icon: 'more-horizontal' };

/** The key that does the same, by command; the desktop's Node menu shows it at the right of the row. */
const KEYS: Partial<Record<Command['do'], string>> = {
  edit: 'Space', 'write-note': 'F4', 'add-child': 'Tab', 'add-sibling': 'Enter', cut: 'Mod+X', copy: 'Mod+C', paste: 'Mod+V', duplicate: 'Mod+D', delete: 'Del', fold: '/', search: 'Mod+F', 'fit-all': 'Shift+1',
};

/** [e] with its key shown (a submenu has none). */
export function keyed(e: MenuEntry): MenuEntry {
  return e !== '-' && 'cmd' in e && KEYS[e.cmd.do] ? { ...e, hint: KEYS[e.cmd.do] } : e;
}

/** The buttons of the map's bars (the format bar at the top, and the round ones when it is not there). */
export const UNDO_BUTTON = { icon: 'undo-2', label: 'Undo (Ctrl+Z)' };
export const REDO_BUTTON = { icon: 'redo-2', label: 'Redo (Ctrl+Shift+Z)' };
export const SEARCH_BUTTON = { icon: 'search', label: 'Search' };
