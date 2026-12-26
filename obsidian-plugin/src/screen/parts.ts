// What the parts of the map screen (src/screen/) see of it and of each other. The screen (src/mapscreen.ts) makes one of
// these over itself; each part names what it uses with Pick<ScreenParts, …>, so its needs are read in one line and it never
// sees the whole screen. A part asks for these when something happens, not while the screen is being made: a part's own
// fields may read only what the screen made before it (contentEl, shell, kept and pictures for most; otherfiles.ts and
// objects.ts are made after the host and the links, so they may read those too). objects.ts reads otherfiles.ts.
import type { Dialogs, VaultPlatform } from '../core/platform';
import type { DoorJoin } from '../doorjoin';
import type { DoorSheets } from '../doorsheets';
import type { DoorWrites } from '../doorwrite';
import type { Box, MeasureNote } from '../layout';
import type { ViewHost } from '../viewhost';
import type { RawSheet, RawTopic } from '../xmind';
import type { Doors } from '../mapview/doors';
import type { LocalBoards } from '../mapview/localboards';
import type { NoteRenderer } from '../mapview/noterender';
import type { Gantts } from '../mapview/gantts';
import type { SprintBoxes } from '../mapview/sprintboxes';
import type { DaywheelBoxes } from '../mapview/daywheelbox';
import type { NotePictures } from '../mapview/notepictures';
import type { NoteFilesFlow } from '../mapview/notefiles';
import type { NotePreview } from '../mapview/notepreview';
import type { SpaceDisplay } from '../space/display';
import type { Editing } from '../space/editing';
import type { Gestures } from '../space/gestures';
import type { Links } from '../space/links';
import type { NodeDrag } from '../space/nodedrag';
import type { SpaceObjects } from '../space/objects/registry';
import type { FreeFiles } from '../space/objects/files';
import type { TitlePictures } from '../space/titlepictures';
import type { PictureViewer } from '../ui/pictureview';
import type { ScreenPictures } from './pictures';
import type { ScreenPdfBar } from './pdfbar';
import type { ScreenPdfNotes } from './pdfnotes';
import type { Reading } from '../ui/pdfview';
import type { PdfSurface } from '../space/objects/pdfspots';
import type { CornerPins } from '../space/pins';
import type { MapRender } from '../space/render';
import type { KeyValue } from '../space/viewmemory';
import type { Edge, RevealReason, Viewport } from '../space/viewport';
import type { Where } from '../space/where';
import type { FreeFrames } from '../space/freeframes';
import type { Boundaries } from '../space/boundaries';
import type { Connectors } from '../space/connectors';
import type { WidthDrag } from '../space/widthdrag';
import type { OutsideSprints } from '../sprint/outside';
import type { MapStore } from '../store/mapstore';
import type { MapStores } from '../store/registry';
import type { DoorFiles } from '../store/doorfiles';
import type { PageMarks } from '../store/pagemarks';
import type { LinkFiles } from '../vault/linkfiles';
import type { VaultPictures } from '../vault/pictures';
import type { FrameReader } from '../attach/draw';
import type { PlayerLayer } from '../mapview/playerlayer';
import type { Measuring } from '../space/measure';
import type { ScreenBacklinks } from './backlinks';
import type { ScreenBars } from './bars';
import type { ScreenCommands } from './commands';
import type { ScreenFiling } from './filing';
import type { ScreenFitting } from './fitting';
import type { ScreenInput } from './input';
import type { ScreenKeys } from './keys';
import type { ScreenLook } from './look';
import type { ScreenMenus } from './menus';
import type { ScreenNotePages } from './notepages';
import type { ScreenOutline } from './outline';
import type { ScreenPageTurn } from './pageturn';
import type { ScreenPitch } from './pitch';
import type { ScreenSharing } from './sharing';
import type { ScreenStage } from './stage';
import type { ScreenPlaces } from './places';
import type { ScreenReveal } from './reveal';
import type { ScreenRoom } from './room';
import type { ScreenPlace } from './tabplace';
import type { PitchAsk, ScreenShell, TabSpace } from './shell';

export interface ScreenParts {
  // ---- the page and the app
  readonly contentEl: HTMLElement;
  readonly svg: SVGSVGElement;
  /** What the viewport moves: every Node, note and panel is drawn in it. */
  readonly world: SVGGElement;
  readonly shell: ScreenShell;
  readonly dialogs: Dialogs;
  /** What links, pictures and attachments need of the vault: the files, the set of them, links. */
  readonly vaultPlatform: VaultPlatform;
  /** What this device keeps between runs (positions, options, the page list's width). */
  readonly kept: KeyValue;

  // ---- the document
  readonly host: ViewHost;
  /** The open file's store; null while none is open. */
  readonly store: MapStore | null;
  /** The app's one store per map file: how another file is opened. */
  readonly stores: MapStores;
  readonly linkFiles: LinkFiles;
  readonly pictures: VaultPictures;
  /** The first frames of videos. */
  readonly frames: FrameReader<VaultPictures>;
  /** Plays a video or sound over its card. */
  readonly players: PlayerLayer;
  /** Obsidian opens [link] (a note or file of the vault, relative to the file [from]; null: this map). */
  openInVault(link: string, newTab: boolean, from?: string | null): void;
  /** Plays the video or audio file of [card] ([play] left out: over it); a look-only screen gets the file first. */
  playCard(card: HTMLElement, play?: () => void): void;
  /** Opens the Forma file [path] and shows its note [id]. */
  openForma(path: string, id: string, newTab: boolean): void;
  /** The line ids of the file's note boxes other than [id]. */
  otherLineIds(id: string): Set<string>;

  // ---- what is on screen
  readonly viewport: Viewport;
  readonly scale: number;
  /** The Nodes, notes and panels as drawn now. */
  readonly boxes: Box[];
  /** What draws them, from the last layout. */
  readonly drawing: MapRender;
  /** Maps shifted on screen so that a board keeps its corner. */
  readonly pins: CornerPins;
  readonly notes: NoteRenderer;
  readonly measuring: Measuring;
  /** A note's text as plain text, wrapped as its editor shows it. */
  readonly plainNote: MeasureNote;
  readonly display: SpaceDisplay;
  readonly where: Where;
  /** The room the map has (px): the space less the page list. */
  mapSpace(): { w: number; h: number };
  /** The view's size on screen (px), or null while it has none. */
  viewSize(): { w: number; h: number } | null;
  /** The space's room changed (the page list opened, closed or changed its width): the map is shown in the rest. */
  resized(): void;
  /** Where a page stops the view (its top left); null on a mind map. */
  pageEdge(): Edge | null;
  /** The size last read (px; 0 before the first): what the debug reports say. */
  readonly viewW: number;
  readonly viewH: number;
  /** The map laid out; [drawn]: as drawn, without what Hide Done and the filters hide. */
  mapLayout(root: RawTopic, drawn?: boolean): Box[];
  /** The saved centre of floating object [id] moves so that its top-left corner is at [corner]. */
  keepCorner(sheet: RawSheet, id: string, corner: { x: number; y: number }): void;
  render(onlySelection?: boolean): void;
  /** Draws again in a moment (a burst makes one redraw). */
  drawSoon(): void;
  /** Puts the map where the viewport says it is, with everything that follows it. */
  applyTransform(): void;
  revealSoon(reason: RevealReason): void;
  cancelReveal(): void;

  // ---- the pointers, typing, links and space objects
  readonly gestures: Gestures;
  readonly nodeDrag: NodeDrag;
  readonly widthDrag: WidthDrag;
  /** The boundaries round Nodes: the selected one, making one, its name. */
  readonly boundaries: Boundaries;
  readonly connectors: Connectors;
  /** The free frames round things on the space: where they are and what is in them. */
  readonly freeFrames: FreeFrames;
  readonly editing: Editing;
  readonly links: Links;
  readonly objects: SpaceObjects;
  readonly localBoards: LocalBoards;
  readonly sprintBoxes: SprintBoxes;
  readonly gantts: Gantts;
  readonly daywheelBoxes: DaywheelBoxes;
  readonly freeFiles: FreeFiles;
  readonly notePictures: NotePictures;
  /** The pictures written in Node titles: picked, resized and cropped. */
  readonly titlePictures: TitlePictures;
  /** A picture shown full screen. */
  readonly viewer: PictureViewer;
  /** The window with a Node's note, open while the mouse rests on it. */
  readonly preview: NotePreview;

  // ---- other files (screen/otherfiles.ts)
  readonly doors: Doors;
  readonly doorFiles: DoorFiles;
  /** Note boxes that show an .md of the vault. */
  readonly noteFiles: NoteFilesFlow;
  readonly pageMarks: PageMarks;
  readonly doorJoin: DoorJoin;
  readonly tabDoors: Pick<TabSpace, 'doors' | 'doorLooks' | 'sprintDoors'>;
  /** Reads the file behind a door, for a Pitch that goes through it (screen/otherfiles.ts). */
  readonly throughDoor: PitchAsk['through'];
  readonly outside: OutsideSprints;
  readonly doorSheets: DoorSheets;
  readonly doorWrites: DoorWrites;

  // ---- the parts themselves
  readonly backlinks: ScreenBacklinks;
  readonly bars: ScreenBars;
  readonly commands: ScreenCommands;
  readonly filing: ScreenFiling;
  readonly fitting: ScreenFitting;
  readonly input: ScreenInput;
  readonly keyboard: ScreenKeys;
  readonly look: ScreenLook;
  readonly menus: ScreenMenus;
  readonly notePages: ScreenNotePages;
  readonly outline: ScreenOutline;
  readonly pageTurn: ScreenPageTurn;
  readonly place: ScreenPlace;
  readonly places: ScreenPlaces;
  readonly reveal: ScreenReveal;
  readonly room: ScreenRoom;
  readonly screenPictures: ScreenPictures;
  readonly pdfBar: ScreenPdfBar;
  readonly pdfNotes: ScreenPdfNotes;
  readonly pdfSurface: PdfSurface;
  /** A PDF's pages read full screen (ui/pdfview.ts). */
  readPdf(reading: Reading): void;
  readonly pitch: ScreenPitch;
  readonly sharing: ScreenSharing;
  readonly stage: ScreenStage;
}
