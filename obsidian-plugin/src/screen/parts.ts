// What the parts of the map screen (src/screen/) see of it and of each other. The screen (src/mapscreen.ts) makes one of
// these over itself; each part names what it uses with Pick<ScreenParts, …>, so its needs are read in one line and it never
// sees the whole screen. A part asks for these when something happens, not while the screen is being made: only what the
// screen's own fields made before the part (contentEl, shell, kept, pictures) may be read by a part's fields.
import type { Dialogs } from '../core/platform';
import type { DoorJoin } from '../doorjoin';
import type { Box } from '../layout';
import type { MenuEntry, ViewHost } from '../viewhost';
import type { RawTopic } from '../xmind';
import type { AttachTool } from '../mapview/attachtool';
import type { Doors } from '../mapview/doors';
import type { LocalBoards } from '../mapview/localboards';
import type { NoteRenderer } from '../mapview/noterender';
import type { SprintBoxes } from '../mapview/sprintboxes';
import type { SpaceDisplay } from '../space/display';
import type { Editing } from '../space/editing';
import type { Gestures } from '../space/gestures';
import type { Links } from '../space/links';
import type { NodeDrag } from '../space/nodedrag';
import type { SpaceObjects } from '../space/objects/registry';
import type { KeyValue } from '../space/viewmemory';
import type { RevealReason, Viewport } from '../space/viewport';
import type { Where } from '../space/where';
import type { WidthDrag } from '../space/widthdrag';
import type { OutsideSprints } from '../sprint/outside';
import type { MapStore } from '../store/mapstore';
import type { LinkFiles } from '../vault/linkfiles';
import type { VaultPictures } from '../vault/pictures';
import type { ScreenBacklinks } from './backlinks';
import type { ScreenFiling } from './filing';
import type { ScreenFitting } from './fitting';
import type { ScreenNotePages } from './notepages';
import type { ScreenShell } from './shell';

export interface ScreenParts {
  // ---- the page and the app
  readonly contentEl: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly shell: ScreenShell;
  readonly dialogs: Dialogs;
  /** What this device keeps between runs (positions, options, the page list's width). */
  readonly kept: KeyValue;

  // ---- the document
  readonly host: ViewHost;
  /** The open file's store; null while none is open. */
  readonly store: MapStore | null;
  readonly linkFiles: LinkFiles;
  readonly pictures: VaultPictures;
  readonly attachTool: AttachTool | null;
  /** Obsidian opens [link] (a note or file of the vault, relative to this map). */
  openInVault(link: string, newTab: boolean): void;
  /** Opens the Forma file [path] and shows its note [id]. */
  openForma(path: string, id: string, newTab: boolean): void;
  /** The line ids of the file's note boxes other than [id]. */
  otherLineIds(id: string): Set<string>;

  // ---- what is on screen
  readonly viewport: Viewport;
  readonly scale: number;
  /** The Nodes, notes and panels as drawn now. */
  readonly boxes: Box[];
  readonly notes: NoteRenderer;
  readonly display: SpaceDisplay;
  readonly where: Where;
  /** How many px at the top of the space the bars cover. */
  readonly topCover: number;
  /** The room the map has (px): the space less the page list. */
  mapSpace(): { w: number; h: number };
  /** The size last read (px; 0 before the first): what the debug reports say. */
  readonly viewW: number;
  readonly viewH: number;
  /** The map laid out; [drawn]: as drawn, without what Hide Done and the filters hide. */
  mapLayout(root: RawTopic, drawn?: boolean): Box[];
  render(onlySelection?: boolean): void;
  updateChrome(): void;
  revealSoon(reason: RevealReason): void;
  cancelReveal(): void;
  /** Draws the menu [entries] at [at]; a picked item goes on the bus. */
  showMenu(entries: MenuEntry[], at: { x: number; y: number }): void;
  /** A menu is open over the map. */
  readonly menuOpen: boolean;

  // ---- the pointers, typing, links and space objects
  readonly gestures: Gestures;
  readonly nodeDrag: NodeDrag;
  readonly widthDrag: WidthDrag;
  readonly editing: Editing;
  readonly links: Links;
  readonly objects: SpaceObjects;
  readonly localBoards: LocalBoards;
  readonly sprintBoxes: SprintBoxes;

  // ---- other files
  readonly doors: Doors;
  readonly doorJoin: DoorJoin;
  readonly outside: OutsideSprints;

  // ---- the parts themselves
  readonly backlinks: ScreenBacklinks;
  readonly filing: ScreenFiling;
  readonly fitting: ScreenFitting;
  readonly notePages: ScreenNotePages;
}
