// A clean copy of a Forma space: the only thing of it that may leave the owner's devices (docs/design/share-link.md §3, S1).
// The file itself never does. It holds more than the screen shows: words deleted from a note box (formaKeep), the paths
// of folders, where a link to a private note goes, an old thumbnail in the zip.
//
// The copy is made from nothing: each thing is put into it by name, so what nobody thought of is not there. What a field
// holds is on a list below with a yes or a no ([Decided]). A new key in one of those types does not compile until it has
// one, and a new formaXyz fails share/copy.test.ts until it is in [FIELDS]. Words go through share/text.ts.
//
// The Nodes keep their ids. The copy is a sheet as the map has it, so the same code lays it out and draws it. Beside it
// is what stays here: which file each picture is made from (share/pictures.ts), what the Share window lists as staying,
// and what was held back of each Node (for editing together, §10: not there means not shown, never deleted).
// Only calculates; nothing is read, written or sent.

import type { RawSheet, RawTopic } from '../xmind';
import { attached, childrenIn, detachedOf, summariesOf } from '../xmind';
import { fileKind, baseName } from '../attach/embed';
import { childPicture, cropOf, freeFile } from '../attach/free';
import { NO_CROP, isCropped, type Crop } from '../attach/crop';
import type { Size } from '../attach/imagesize';
import { isAttachment } from '../attach/inuse';
import { pictureSize } from '../attach/size';
import { FILE_KEY, hasFileKey } from '../filekey';
import { drawnAsNote, isNoteBox, noteOf, noteText, setNote, NOTE_FLAG } from '../note/model';
import { NUMBERS_KEY, ORDERED, SRC_KEY, type LineSrc, type Style, markFor, srcOf } from '../note/source';
import { boxOf, withBox } from '../note/checkbox';
import { itemMarker } from '../note/markers';
import { readMarkdown } from '../note/markdown';
import type { Embed } from '../note/syntax/embed';
import { plainOneLine } from '../note/words';
import { TASK_KEY, STATUSES, type TaskInfo } from '../board/model';
import { CARD_FIELDS, KANBAN_KEY, type Display, readDisplay, writeDisplay } from '../board/display';
import { settleViews, viewLook, viewProblem, viewSource } from '../board/branchview';
import { priorityOf } from '../board/priority';
import { tagsOf } from '../tags';
import { takesTags } from '../takes';
import { DATE_KEY, setWhen, whenOf } from '../when';
import { DOC_KEY, OPEN_KEY, type DocRef, docName, docOf, openOf } from '../dockey';
import { DOOR_KEY, type DoorRef, doorOf } from '../doorkey';
import { FRAME_KEY } from '../framekey';
import { foldedOf, tintOf } from '../frame';
import { GANTT_KEY, type GanttLook, ganttOf } from '../ganttkey';
import { VIEW_KEY } from '../viewkey';
import { DAYWHEEL_BOX_KEY } from '../daywheelboxkey';
import { type DaywheelBoxInfo, daywheelBoxInfo } from '../planner/box';
import { type BoxInfo, SPRINT_BOX_KEY, sprintBoxes } from '../sprint/box';
import { SPRINTS_KEY, type Sprint } from '../sprint/model';
import { PAGE_KEY, isPage, pageHint, pageOf } from '../page';
import { BALANCE_KEY, SIDE_KEY, UNBALANCED, isAway, isBalanced, savedRightNumber } from '../sides';
import { CENTRE_KEY, isCentre } from '../centre';
import { type FloatKind, floatKind, floatingFallback, positionOf } from '../floating';
import { IDS_KEY, type Round, roundsOf } from '../spans';
import { FORMA_LINE, namedLines, placesOf } from '../connectors';
import { type Embeds, cleanWords, nameOf } from './text';
import { TextMemo } from './textmemo';

// ---------------------------------------------------------------- what goes in and what comes out

/** A space behind a door that goes along (the owner's tick), read like the one that is shared. */
export interface Behind { file: string; sheet: RawSheet; otherSheets?: number }

/** What the vault has for a link. [natural]: the picture's own size, when it is known (it is drawn at that when its line says none). */
export interface FoundFile { path: string; size: number; natural?: Size | null }

export interface ShareSource {
  /** The sheet the map shows, with the words of its .md files in it (MapStores.sheetNow). Not the master map's joined one: that has the cards of other files. Only read. */
  sheet: RawSheet;
  /** The path of the .forma file. */
  file: string;
  /** How many more sheets the file has (from XMind). They are not drawn, so they stay here. */
  otherSheets?: number;
  /** The file that [link] means, written in a text of the file at [from] (null: the .forma itself); null when there is none. */
  look(link: string, from: string | null): FoundFile | null;
  /** The files behind doors that go along (the owner's tick). */
  behind?: readonly Behind[];
  /** Which of [file] and [behind] the door [door] leads to; null or left out: none of them, and only its name goes. */
  opens?(door: DoorRef): string | null;
  /** Does the card file [found] go? Left out: every one does. */
  sends?(found: FoundFile): boolean;
  /** The cleaned texts of the copy made of it before, when many are made one after the other. */
  memo?: TextMemo;
}

/** What goes out. */
export interface CleanCopy {
  /** Which rules it was made by. */
  rules: 1;
  title: string;
  sheet: RawSheet;
  /** The files that are shown as a card (a video, a sound, a PDF, any other): their names in the copy, and how large they are. [off]: only that goes. */
  files: { name: string; size: number; off?: true }[];
  /** The spaces behind doors that go along. [name]: the map's name in the copy, which its doors lead to. */
  behind?: { name: string; title: string; sheet: RawSheet }[];
}

/** A picture of the copy, and what it is made from (share/pictures.ts). */
export interface PictureFrom { name: string; path: string; crop: Crop | null }

/** What the Share window says beside the link: what stays here, and what goes along that is not in sight. */
export interface Report {
  /** Doors: only their names go. */
  doors: number;
  /** Daywheel boxes (and Add view's): a grey box. */
  daywheels: number;
  /** Links to notes, files and other apps: only their words go. */
  links: number;
  /** Connectors with an end on something that stays here. */
  lines: number;
  /** Boxes of ended Sprints. */
  endedSprints: number;
  /** View boxes with nothing to show here. */
  views: number;
  /** Pictures and files the vault does not have (their names go), and .md files that are not here. */
  missing: number;
  otherSheets: number;
  /** Goes along: folded branches and boundaries, .md files shown here, Reference that a board hides. */
  folded: number;
  notes: string[];
  hiddenReference: number;
}

export interface ShareCopy {
  copy: CleanCopy;
  pictures: PictureFrom[];
  files: (FoundFile & { name: string; off?: true })[];
  /** The doors that are in the copy, wherever they lead: as they are here, with the file each is written in (null: the .forma). It stays on this device. */
  doors: { door: DoorRef; title: string }[];
  report: Report;
  /** What [report.missing] counts, by its link or path as the space has it. It stays on this device. */
  absent: string[];
  /** Stays on this device: by Node id, the fields that are not in the copy as they are here. '' is the sheet's own. */
  withheld: Record<string, string[]>;
}

// ---------------------------------------------------------------- the lists

type Json = Record<string, unknown>;
/** Reads one value as the copy may have it; undefined: left out. */
type Take = (v: unknown) => unknown;
/** A yes ([Take]: what may be in it) or a no (null) for every key that type [T] names. */
type Decided<T> = { [K in keyof T as string extends K ? never : K]-?: Take | null };

const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const yes: Take = (v) => (v === true ? true : undefined);
const either: Take = (v) => (typeof v === 'boolean' ? v : undefined);
const number: Take = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const whole: Take = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const oneOf = (...words: readonly string[]): Take => (v) => (typeof v === 'string' && words.includes(v) ? v : undefined);
const like = (shape: RegExp): Take => (v) => (typeof v === 'string' && shape.test(v) ? v : undefined);
const day = like(/^\d{4}-\d{2}-\d{2}$/);
const words: Take = (v) => (typeof v === 'string' ? cleanWords(v) : undefined);
const listOf = (ok: (x: string) => boolean): Take => (v) => { const out = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ok(x)) : []; return out.length > 0 ? out : undefined; };

/** The keys of [v] that [list] says yes to; undefined when none is left. */
function taken<T>(v: unknown, list: Decided<T>): Json | undefined {
  if (!isObject(v)) return undefined;
  const out: Json = {};
  for (const [k, take] of Object.entries(list) as [string, Take | null][]) {
    const x = take && v[k] !== undefined ? take(v[k]) : undefined;
    if (x !== undefined) out[k] = x;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Every field Forma writes into a map file, and what the copy has of it. share/copy.test.ts looks for them in the
 * sources: a new one fails there until it is decided here.
 */
export const FIELDS: Record<string, 'goes' | 'part' | 'stays'> = {
  // On a Node.
  [NOTE_FLAG]: 'goes', [NUMBERS_KEY]: 'goes', formaColour: 'goes', [SIDE_KEY]: 'goes', [BALANCE_KEY]: 'goes', [CENTRE_KEY]: 'goes', [PAGE_KEY]: 'goes',
  [DATE_KEY]: 'goes', [GANTT_KEY]: 'goes', [IDS_KEY]: 'goes',
  [TASK_KEY]: 'part', // not the day it was done and the week it was in: no screen shows them
  [KANBAN_KEY]: 'part', [VIEW_KEY]: 'part', [FRAME_KEY]: 'part', [SPRINT_BOX_KEY]: 'part', // no ids of what stays
  [FILE_KEY]: 'part', // the crop is cut from the picture
  [SRC_KEY]: 'part', // the marker of the line, never its words
  [DOC_KEY]: 'part', // the file's name, no folder
  [DOOR_KEY]: 'part', // that it is one
  [OPEN_KEY]: 'part', // that the words are here
  [DAYWHEEL_BOX_KEY]: 'part', // its size, for the grey box
  formaKeep: 'stays', // deleted lines
  formaEnds: 'stays', formaTree: 'stays', formaOut: 'stays',
  // On the sheet, and on a connector.
  [SPRINTS_KEY]: 'part', [FORMA_LINE]: 'goes',
};

const TASK = (sprints: ReadonlySet<string>): Decided<TaskInfo> => ({
  status: oneOf(...STATUSES), kind: oneOf('reference'), manual: oneOf(...STATUSES), rank: like(/^[0-9a-z]+$/i), hidden: yes, lane: either,
  sprint: (v) => (sprints.has(v as string) ? v : undefined), carried: whole, done: null, week: null,
});

const cardFields = listOf((x) => (CARD_FIELDS as readonly string[]).includes(x));

const DISPLAY = (id: (x: string) => boolean): Decided<Display> => ({
  open: yes, grouping: oneOf('auto', 'all', 'none'), style: oneOf('left', 'top'), hideReference: yes, folded: listOf((x) => x === 'direct' || id(x)), hidden: cardFields,
  compact: yes, showDone: yes, doneOpen: listOf(id), width: number, height: number, subtasks: oneOf('inside', 'cards'), split: yes,
});

const SPRINT_BOX = (id: (x: string) => boolean): Decided<BoxInfo> => ({
  sprint: (v) => v, width: number, height: number, lanes: yes, open: null, hidden: cardFields, compact: yes, showDone: yes, doneOpen: listOf(id), foldedCards: listOf(id),
  laneCards: listOf(id), style: oneOf('left', 'top'), foldedRows: listOf((x) => x === '~cards' || x === '~floating' || id(x.replace(/^lane:/, ''))),
});

const SPRINT: Decided<Sprint> = { id: (v) => v, name: words, start: day, end: day, goal: words, ended: null, note: null, done: null, kept: null, moved: null };
const GANTT: Decided<GanttLook> = { open: yes, scale: oneOf('weeks', 'quarters') };
const DAYWHEEL: Decided<DaywheelBoxInfo> = { width: number, height: number, look: null };
interface BoxSize { width: number; height: number }
const SIZE: Decided<BoxSize> = { width: number, height: number };
const DOC: Decided<DocRef> = { file: (v) => v, view: oneOf('note', 'branch', 'board'), seen: null, title: null, added: null, draft: null };
const DOOR: Decided<DoorRef> = { file: null, id: null, seen: null };
const SRC: Decided<LineSrc> = {
  n: whole, up: whole, k: whole, indent: like(/^[ \t　]{0,40}$/), style: (v) => v, ord: whole, mark: (v) => v, head: (v) => v,
  line: null, gap: null, title: null, lid: null, note: null, notes: null, bx: null, from: null, part: null,
};

/** A door of the copy says that it is one; where it leads stays here. */
const NOT_SHARED: DoorRef = { file: 'Not shared', id: 'not-shared' };

/**
 * The line a Node was read from as the copy has it: only how it began, which is what draws a to-do's box and counts the
 * numbers (note/numbers.ts). A marker is written again from what it means, so no words can be in it.
 */
function lineLook(s: LineSrc): Json {
  const style = (['bullet', 'bullet2', 'bullet3', 'num', 'alpha', 'ALPHA', 'roman', 'ROMAN', 'plain'] as Style[]).find((x) => x === s.style);
  const box = boxOf(s.head), hashes = /^#{1,6}(?=\s)/.exec(s.head)?.[0];
  const typed = itemMarker(s.head), ordered = style !== undefined && ORDERED.has(style) && Number.isInteger(s.ord) && s.ord! > 0 && s.ord! < 100000;
  const mark = ordered ? markFor(s.ord!, style) : undefined;
  const shape = /^(\(?)[0-9a-zA-Z]+([.)])/.exec(s.head);
  let head = hashes ? `${hashes} ` : mark !== undefined ? `${shape?.[1] ?? ''}${mark}${shape?.[2] ?? '.'} ` : typed && typed.mark === undefined ? `${s.head.trim()[0]} ` : '';
  if (box !== null) head = withBox(`${head || '- '}[ ] `, box);
  return { ...taken<LineSrc>({ n: s.n, up: s.up, k: s.k, indent: s.indent, style, ord: mark === undefined ? undefined : s.ord, mark, head }, SRC), line: '', title: '' };
}

// ---------------------------------------------------------------- the texts and their files

/** Gives the pictures and files of the texts their names in the copy. */
class Files {
  readonly pictures: PictureFrom[] = [];
  readonly cards: (FoundFile & { name: string; off?: true })[] = [];
  readonly absent: string[] = [];
  private readonly numbered = new Map<string, string>();
  private readonly carded = new Map<string, string>();
  private readonly names = new Set<string>();

  constructor(private readonly look: ShareSource['look'], private readonly sends: ShareSource['sends']) {}

  /** What the attachments of a text of the file [from] are in the copy. [free]: of a picture straight on the space, with its crop. */
  of(from: string | null, free?: Crop): Embeds {
    return (e) => {
      const link = e.target.split('#')[0], kind = fileKind(link), name = e.alias ?? nameOf(link);
      if (kind === 'note' || /\.(?:forma|xmind)$/i.test(link)) return name;
      const found = this.look(link, from);
      if (kind === 'file' && !isAttachment(link) && (!found || !isAttachment(found.path) && !/\.[a-z0-9]{1,8}$/i.test(found.path) || /\.md$/i.test(found.path))) return name; // a note, called as one is
      if (!found) { this.absent.push(from ? `${link} in ${from}` : link); return e.alias ?? baseName(link); }
      return kind === 'image' ? this.picture(e, found, free) : this.card(e, link, found);
    };
  }

  private picture(e: Embed, found: FoundFile, free?: Crop): Embed {
    const crop = free ?? e.crop ?? NO_CROP, key = `${crop.l},${crop.t},${crop.r},${crop.b} ${found.path}`;
    let name = this.numbered.get(key);
    if (name === undefined) {
      // A photo stays one; all others are drawn again as a PNG, which keeps what is see-through.
      this.numbered.set(key, name = `${this.pictures.length + 1}.${/\.jpe?g$/i.test(found.path) ? 'jpg' : 'png'}`);
      this.pictures.push({ name, path: found.path, crop: isCropped(crop) ? crop : null });
    }
    // The size it is drawn at now: the picture of the copy may be a smaller one, or only the part that is left.
    const known = found.natural ?? null;
    if (known || (e.width !== undefined && (e.height !== undefined || !e.crop))) {
      if (!known && e.height === undefined) return { target: name, width: e.width };
      const s = pictureSize(e, known, free ? 'space' : 'text', free);
      return { target: name, width: s.w, height: s.h };
    }
    return { target: name, ...(e.crop && e.width !== undefined ? { width: Math.max(1, Math.round(e.width * (1 - e.crop.l - e.crop.r))) } : {}) };
  }

  /** (A file that is called something else in its line does not show its own name: only what kind it is.) */
  private card(e: Embed, link: string, found: FoundFile): Embed {
    const own = baseName(link), end = /\.[a-z0-9]{1,8}$/i.exec(own)?.[0] ?? '', key = `${e.alias === undefined ? own : ''}/${found.path}`;
    let name = this.carded.get(key);
    if (name === undefined) {
      this.carded.set(key, name = this.free(e.alias === undefined ? own : `File${end}`));
      this.cards.push({ ...found, name, ...(this.sends && !this.sends(found) ? { off: true as const } : {}) });
    }
    return { target: name, ...(e.alias === undefined ? {} : { alias: e.alias }), ...(e.width === undefined ? {} : { width: e.width }), ...(e.height === undefined ? {} : { height: e.height }) };
  }

  /** [name], with a number when another file of the copy has it (two folders can hold the same name). */
  free(name: string): string {
    const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot) : '';
    let out = name;
    for (let n = 2; this.names.has(out.toLowerCase()); n++) out = `${stem} ${n}${end}`;
    this.names.add(out.toLowerCase());
    return out;
  }
}

/** How many links of [text] go somewhere that the copy does not. */
const linksIn = (text: string): number => readMarkdown(text).blocks.flatMap((b) => ('content' in b ? b.content : b.type === 'table' ? b.rows.flat(2) : []))
  .filter((r) => r.href !== undefined && !/^https?:/i.test(r.href)).length;

/** Is a title with [text] drawn as a table? */
const hasTable = (text: string): boolean => text.includes('\n') && text.includes('|') && readMarkdown(text).blocks.some((b) => b.type === 'table');

// ---------------------------------------------------------------- the space

/** What the spaces of one copy are made into together: the pictures and files are numbered across all of them. */
interface Shared {
  files: Files;
  texts: TextMemo;
  report: Report;
  withheld: Record<string, string[]>;
  doors: ShareCopy['doors'];
  /** The doors of the copy that lead into it: their file's name is put in when every space has one. */
  leading: { ref: DoorRef; to: string }[];
}

/** What the copy has of [source]. The source is only read. */
export function makeCopy(source: ShareSource): ShareCopy {
  const all: Shared = {
    files: new Files(source.look, source.sends), texts: source.memo ?? new TextMemo(), withheld: {}, doors: [], leading: [],
    report: { doors: 0, daywheels: 0, links: 0, lines: 0, endedSprints: 0, views: 0, missing: 0, otherSheets: 0, folded: 0, notes: [], hiddenReference: 0 },
  };
  all.texts.begin();
  const main = new Copier(source, { file: source.file, sheet: source.sheet, otherSheets: source.otherSheets }, null, all).space();
  // (A link written in a text of a file behind a door is looked for from that file.)
  const behind = (source.behind ?? []).map((b) => ({ file: b.file, ...new Copier(source, b, b.file, all).space() }));

  // No folder and no file name: a map of the copy goes by its title.
  const names = new Map<string, string>(), taken = new Set<string>();
  for (const [file, title] of [[source.file, main.title], ...behind.map((b) => [b.file, b.title])]) {
    const name = mapName(title), stem = name.slice(0, -'.forma'.length);
    let out = name;
    for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${stem} ${n}.forma`;
    taken.add(out.toLowerCase());
    names.set(file, out);
  }
  for (const d of all.leading) d.ref.file = names.get(d.to)!;

  const { files } = all;
  return {
    copy: {
      rules: 1, title: main.title, sheet: main.sheet,
      files: files.cards.map(({ name, size, off }) => ({ name, size, ...(off ? { off } : {}) })),
      ...(behind.length > 0 ? { behind: behind.map((b) => ({ name: names.get(b.file)!, title: b.title, sheet: b.sheet })) } : {}),
    },
    pictures: files.pictures, files: files.cards, doors: all.doors,
    report: { ...all.report, missing: files.absent.length }, absent: files.absent, withheld: all.withheld,
  };
}

/** The file name a map of the copy goes by: a page space shows it as its title. */
export function mapName(title: string): string {
  const name = title.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();
  return `${name || 'Shared'}.forma`;
}

/** Copies one space. */
class Copier {
  private readonly root: RawTopic;
  private readonly files: Files;
  private readonly texts: TextMemo;
  private readonly rounds = new Map<RawTopic, Round[]>();
  /** The Sprints that go along: open ones with a box here. */
  private readonly sprints: Sprint[];
  private readonly sprintIds: ReadonlySet<string>;
  private readonly boxes: ReadonlySet<RawTopic>;
  /** Those and the boxes of ended Sprints. A second box of a Sprint, or one whose Sprint is gone, is drawn as a Node. */
  private readonly drawnBoxes: ReadonlySet<RawTopic>;
  /** The Nodes of the copy, by id. */
  private readonly ids = new Set<string>();
  /** What a connector of the copy can end at: a Node, a boundary, a bracket. */
  private readonly ends = new Set<string>();
  private readonly withheld: Record<string, string[]>;
  private readonly report: Report;

  /** [base]: the file the words of [of] are written in; null: the .forma that is shared. */
  constructor(private readonly source: ShareSource, private readonly of: Behind, private readonly base: string | null, private readonly all: Shared) {
    const { sheet } = of;
    this.root = sheet.rootTopic;
    this.files = all.files;
    this.texts = all.texts;
    this.report = all.report;
    this.withheld = all.withheld;
    this.report.otherSheets += of.otherSheets ?? 0;
    for (const b of roundsOf(this.root)) this.rounds.set(b.t, [...(this.rounds.get(b.t) ?? []), b]);
    const boxes = sprintBoxes(sheet), open = boxes.filter((b) => !b.sprint.ended);
    this.drawnBoxes = new Set(boxes.map((b) => b.topic));
    this.sprints = open.map((b) => b.sprint);
    this.sprintIds = new Set(this.sprints.map((s) => s.id));
    this.boxes = new Set(open.map((b) => b.topic));
  }

  space(): { title: string; sheet: RawSheet } {
    const { sheet, file } = this.of, { root } = this;
    this.gather(root, true);
    const top = this.topic(root, this.base, true, false);
    if (isPage(root) && (top.title ?? '').trim() === '') top.title = pageHint(file); // (what stands there in grey)
    settleViews(top);
    const out: RawSheet = { id: sheet.id, title: '', rootTopic: top };
    const lines = this.lines();
    if (lines.length > 0) out.relationships = lines;
    const sprints = this.sprints.flatMap((s) => taken<Sprint>(s, SPRINT) ?? []);
    if (sprints.length > 0) out[SPRINTS_KEY] = sprints;
    this.hold(this.base === null ? '' : `/${root.id}`, sheet, out);
    return { title: plainOneLine(top.title ?? '') || pageHint(file), sheet: out };
  }

  // -------------------------------------------------- which things go

  /** The Nodes under [t] that are drawn, in the lists they are in. What is only in the file (a floating Node of a Node, XMind's callouts, a summary about nothing) stays. */
  private under(t: RawTopic, isRoot: boolean): { attached: RawTopic[]; detached: RawTopic[]; summary: RawTopic[] } {
    if (this.isShut(t)) return { attached: [], detached: [], summary: [] };
    const drawn = new Set((this.rounds.get(t) ?? []).map((b) => b.topic));
    return { attached: attached(t), detached: isRoot ? detachedOf(t).filter((f) => this.goes(f)) : [], summary: summariesOf(t).filter((s) => drawn.has(s)) };
  }

  private floats: ReadonlySet<RawTopic> | undefined;
  /** What [t] is drawn as; null for the central Node. */
  private kindOf(t: RawTopic): FloatKind | null {
    this.floats ??= new Set(detachedOf(this.root));
    if (t === this.root) return null;
    const kind = this.floats.has(t) ? floatKind(t) : null;
    if (kind !== null && (kind !== 'sprint' || this.drawnBoxes.has(t))) return kind;
    return kind === null && childPicture(t) ? 'picture' : isNoteBox(t, kind !== null) ? 'note' : 'node';
  }

  /** Is [t] drawn as a box that shows nothing of what is under it? */
  private isShut(t: RawTopic): boolean {
    const kind = this.kindOf(t);
    return kind === 'sprint' || kind === 'daywheel';
  }

  /** Does floating thing [t] go along? Not the box of an ended Sprint (its cards are a record, partly of other files), nor a view of what is not here. */
  private goes(t: RawTopic): boolean {
    const kind = this.kindOf(t);
    if (kind === 'sprint') return this.boxes.has(t);
    if (kind !== 'view') return true;
    const why = viewProblem(this.root, t), of = this.find(viewSource(t));
    return (why === null || why === 'empty') && !(of && doorOf(of) && attached(of).length === 0);
  }

  /** The boundaries and brackets round what is under [t]; none of a box that shows nothing of it. */
  private roundsAt(t: RawTopic): Round[] { return this.isShut(t) ? [] : this.rounds.get(t) ?? []; }

  private index: Map<string, RawTopic> | undefined;
  private find(id: string | null): RawTopic | undefined {
    if (!this.index) {
      this.index = new Map();
      const walk = (t: RawTopic): void => { if (!this.index!.has(t.id)) this.index!.set(t.id, t); for (const list of ['attached', 'detached', 'summary'] as const) childrenIn(t, list).forEach(walk); };
      walk(this.root);
    }
    return id === null ? undefined : this.index.get(id);
  }

  /** Finds what goes before anything is copied: a field may name a Node that comes later. */
  private gather(t: RawTopic, isRoot: boolean): void {
    this.ids.add(t.id);
    this.ends.add(t.id);
    for (const b of this.roundsAt(t)) if (typeof b.entry.id === 'string') this.ends.add(b.entry.id);
    const kids = this.under(t, isRoot);
    if (isRoot) for (const f of detachedOf(t)) if (!kids.detached.includes(f)) this.report[this.kindOf(f) === 'sprint' ? 'endedSprints' : 'views']++;
    for (const list of Object.values(kids)) for (const c of list) this.gather(c, false);
  }

  private readonly has = (id: string): boolean => this.ids.has(id);

  // -------------------------------------------------- one thing

  /** [t] as the copy has it. [file]: the .md its title is written in (null: the .forma). */
  private topic(t: RawTopic, file: string | null, isRoot: boolean, floating: boolean, at = 0): RawTopic {
    const own = docOf(t)?.file ?? file, page = isRoot && isPage(t), out: RawTopic = { id: t.id, class: 'topic' };
    const place = floating ? positionOf(t) ?? floatingFallback(at) : null;
    if (place) out.position = place;
    const kind = this.kindOf(t);
    switch (kind) {
      case 'sprint': this.sprintBox(t, out); break;
      case 'daywheel': this.daywheel(t, out); break;
      case 'view': this.view(t, out); break;
      case 'frame': this.frame(t, out); break;
      case 'picture':
        this.freeFile(t, out, file);
        if (!floating) { this.task(t, out); this.layout(t, out, false, false); } // (on a branch it has a side and a colour, on a board a column)
        break;
      case 'note': case 'board': case 'node': case null:
        if (kind === 'note') this.note(t, out, own);
        else this.node(t, out, file, own, page);
        if (!page) this.marks(t, out, isRoot);
        this.boards(t, out);
        this.layout(t, out, isRoot, floating);
        this.settleKind(t, out, floating);
        break;
      default: { const undecided: never = kind; throw new Error(`share: ${String(undecided)}`); } // (a new kind does not compile until it is decided)
    }
    this.kids(t, out, own, isRoot);
    this.hold(t.id, t, out);
    return out;
  }

  private sprintBox(t: RawTopic, out: RawTopic): void {
    out.title = cleanWords(sprintBoxes(this.of.sheet).find((b) => b.topic === t)!.sprint.name);
    out[SPRINT_BOX_KEY] = taken<BoxInfo>(t[SPRINT_BOX_KEY], SPRINT_BOX(this.has));
  }

  private daywheel(t: RawTopic, out: RawTopic): void {
    out.title = 'Daywheel';
    out[DAYWHEEL_BOX_KEY] = taken<DaywheelBoxInfo>(daywheelBoxInfo(t), DAYWHEEL);
    this.report.daywheels++;
  }

  private view(t: RawTopic, out: RawTopic): void {
    const v = t[VIEW_KEY] as Json, look = viewLook(t);
    out.title = ''; // (settleViews names it after its branch)
    const display = look === 'kanban' ? taken<Display>(v.display, DISPLAY(this.has)) : look === 'gantt' ? taken<GanttLook>(v.display, GANTT) : undefined;
    out[VIEW_KEY] = { of: viewSource(t), as: look, ...taken<BoxSize>(v, SIZE), ...(display ? { display } : {}) };
    if (look === 'daywheel') this.report.daywheels++;
  }

  private frame(t: RawTopic, out: RawTopic): void {
    const folded = foldedOf(t), tint = tintOf(t);
    if (folded?.some(this.has)) this.report.folded++;
    out.title = cleanWords(t.title ?? '');
    out[FRAME_KEY] = { ...taken<BoxSize>(t[FRAME_KEY], SIZE), ...(tint === null ? {} : { color: tint }), ...(folded ? { folded: folded.filter(this.has) } : {}) };
  }

  /** A picture or file straight on the space, or a picture under a Node. What else such a Node holds is not drawn. */
  private freeFile(t: RawTopic, out: RawTopic, file: string | null): void {
    out.title = this.texts.title(t.title ?? '', this.files.of(file, cropOf(t)));
    out[FILE_KEY] = {};
    // (The vault has no such file: its name. On the space that is a note box; under a Node it still is no task.)
    if (detachedOf(this.root).includes(t) && !freeFile(out, true)) delete out[FILE_KEY];
  }

  private note(t: RawTopic, out: RawTopic, own: string | null): void {
    const text = noteText(t), clean = this.texts.note(text, this.files.of(own)), cut = clean.indexOf('\n');
    this.report.links += this.texts.links(text, linksIn);
    out.title = cut < 0 ? clean : clean.slice(0, cut);
    setNote(out, cut < 0 ? '' : clean.slice(cut + 1));
  }

  private node(t: RawTopic, out: RawTopic, file: string | null, own: string | null, page: boolean): void {
    const title = t.title ?? '', embeds = this.files.of(file);
    this.report.links += this.texts.links(title, linksIn);
    out.title = drawnAsNote(t) || hasTable(title) ? this.texts.note(title, embeds) : this.texts.title(title, embeds);
    const note = page ? '' : noteOf(t);
    if (note === '') return;
    this.report.links += this.texts.links(note, linksIn);
    setNote(out, this.texts.note(note, this.files.of(own)));
  }

  private task(t: RawTopic, out: RawTopic): void {
    const task = t[TASK_KEY] === undefined ? undefined : taken<TaskInfo>(t[TASK_KEY], TASK(this.sprintIds));
    if (task) out[TASK_KEY] = task;
  }

  /** Tags, priority, status and time, as far as they are drawn (a tag on a table or an open board is not), and that it is a door or shows an .md. */
  private marks(t: RawTopic, out: RawTopic, isRoot: boolean): void {
    const plain = !isRoot && this.kindOf(t) !== 'note', tags = takesTags(this.root, t) ? tagsOf(t) : [], priority = plain ? priorityOf(t) : 0;
    if (tags.length > 0) out.labels = tags;
    if (priority) out.markers = [{ markerId: `priority-${priority}` }];
    if (!isRoot) this.task(t, out);
    if (plain) setWhen(out, whenOf(t));
    const src = srcOf(t), doc = docOf(t);
    if (src) out[SRC_KEY] = lineLook(src);
    if (doc) {
      const name = this.files.free(baseName(doc.file)), here = openOf(t) !== null;
      out[DOC_KEY] = taken<DocRef>({ ...doc, file: name }, DOC);
      if (here) { out[OPEN_KEY] = { rev: 0 }; this.report.notes.push(docName(doc.file)); } else this.files.absent.push(doc.file);
    }
    const door = doorOf(t);
    if (door) this.door(door, t, out);
  }

  /** A door leads into the copy when the file behind it goes along; else it says that it is one, and no more. */
  private door(door: DoorRef, t: RawTopic, out: RawTopic): void {
    this.all.doors.push({ door, title: plainOneLine(t.title ?? '') || 'Untitled' });
    const to = this.source.opens?.(door) ?? null;
    const ref: DoorRef = { ...taken<DoorRef>(door, DOOR), ...(to === null ? NOT_SHARED : { file: '', id: door.id }) };
    out[DOOR_KEY] = ref;
    if (to === null) this.report.doors++;
    else this.all.leading.push({ ref, to });
  }

  /** Is it a board or a Gantt, and how does that look? A door's own is empty here: its cards are in the other file. */
  private boards(t: RawTopic, out: RawTopic): void {
    if ((t[KANBAN_KEY] === undefined && t[GANTT_KEY] === undefined) || (doorOf(t) && attached(t).length === 0)) return;
    const board = readDisplay(t[KANBAN_KEY]), display = taken<Display>(writeDisplay({}, board), DISPLAY(this.has)), gantt = taken<GanttLook>(ganttOf(t), GANTT);
    // (A closed board says Auto in so many words: board/display.ts closeBoard.)
    const auto = !board.open && board.grouping === 'auto' && isObject(t[KANBAN_KEY]) && t[KANBAN_KEY].grouping === 'auto';
    if (display || auto) out[KANBAN_KEY] = { ...display, ...(auto ? { grouping: 'auto' } : {}) };
    if (gantt) out[GANTT_KEY] = gantt;
    if (board.open && board.hideReference) this.report.hiddenReference += attached(t).filter((c) => (c[TASK_KEY] as TaskInfo | undefined)?.kind === 'reference').length;
  }

  /** How wide it is and where its branches grow. */
  private layout(t: RawTopic, out: RawTopic, isRoot: boolean, floating: boolean): void {
    if (number(t.customWidth) !== undefined) out.customWidth = t.customWidth;
    if (floating && (t.growSide === 'left' || t.growSide === 'right')) out.growSide = t.growSide;
    const structure = like(/^org\.xmind\.ui\.[a-z.-]{1,60}$/i)(t.structureClass), right = savedRightNumber(t);
    if (structure !== undefined) out.structureClass = structure;
    if (right !== null) out.extensions = [{ provider: UNBALANCED, content: [{ name: 'right-number', content: String(right) }] }];
    if (isAway(t)) out[SIDE_KEY] = 1;
    if (isBalanced(t)) out[BALANCE_KEY] = 1;
    if (isCentre(t)) out[CENTRE_KEY] = 1;
    if (either(t[NUMBERS_KEY]) !== undefined) out[NUMBERS_KEY] = t[NUMBERS_KEY];
    if (whole(t.formaColour) !== undefined) out.formaColour = t.formaColour;
    const created = pageOf(t)?.created;
    if (isRoot && created !== undefined) out[PAGE_KEY] = { created: Number.isNaN(Date.parse(created)) ? '' : new Date(created).toISOString() };
  }

  /** Whether it is a note box, a picture or a plain Node hangs on more than one field: the copy is what the source is. */
  private settleKind(t: RawTopic, out: RawTopic, floating: boolean): void {
    if (typeof t[NOTE_FLAG] === 'boolean') out[NOTE_FLAG] = t[NOTE_FLAG];
    // (It has a file's mark but shows words: no task, and no picture either. Told by its children too, so by the source.)
    if (hasFileKey(t)) out[FILE_KEY] = {};
    const whole = { ...out, children: { attached: this.under(t, false).attached } };
    if (hasFileKey(t) && freeFile(whole, true)) delete out[FILE_KEY];
    if (isNoteBox(t, floating)) out[NOTE_FLAG] = true;
    else if (isNoteBox(whole, floating)) out[NOTE_FLAG] = false;
    else if (drawnAsNote(out) && !drawnAsNote(t)) delete out[NOTE_FLAG];
  }

  private kids(t: RawTopic, out: RawTopic, file: string | null, isRoot: boolean): void {
    const kids = this.under(t, isRoot), children: NonNullable<RawTopic['children']> = {};
    if (kids.attached.length > 0) children.attached = kids.attached.map((c) => this.topic(c, file, false, false));
    if (kids.detached.length > 0) children.detached = kids.detached.map((c) => this.topic(c, file, false, true, detachedOf(t).indexOf(c)));
    if (kids.summary.length > 0) children.summary = kids.summary.map((c) => this.topic(c, file, false, false));
    if (Object.keys(children).length > 0) {
      out.children = children;
      if (t.branch === 'folded') { out.branch = 'folded'; this.report.folded++; }
    }
    const all = attached(t).map((c) => c.id), of = (summary: boolean): Json[] => this.roundsAt(t).filter((b) => (b.topic !== null) === summary).map((b) => {
      const id = typeof b.entry.id === 'string' ? { id: b.entry.id } : {};
      if (b.own) return { ...id, range: 'master', ...named(b.entry) };
      return { ...id, range: `(${all.indexOf(b.ids[0])},${all.indexOf(b.ids[b.ids.length - 1])})`, [IDS_KEY]: b.ids, ...(b.topic ? { topicId: b.topic.id } : named(b.entry)) };
    });
    const boundaries = of(false), summaries = of(true);
    if (boundaries.length > 0) out.boundaries = boundaries;
    if (summaries.length > 0) out.summaries = summaries;
  }

  // -------------------------------------------------- the connectors

  /** The connectors that are drawn: each end is at something of the copy (what is put away in a note box or behind a door is at that). */
  private lines(): Json[] {
    const place = placesOf(this.of.sheet), out: Json[] = [];
    for (const l of namedLines(this.of.sheet).values()) {
      const from = place(l.end1Id), to = place(l.end2Id);
      if (from === null || to === null || from === to) continue; // (not drawn here either)
      if (!this.ends.has(from) || !this.ends.has(to)) { this.report.lines++; continue; }
      const mine = isObject(l[FORMA_LINE]) ? l[FORMA_LINE] : {}, bend = isObject(mine.bend) ? taken<{ x: number; y: number }>(mine.bend, { x: number, y: number }) : undefined;
      const look = { ...taken<{ arrow: string }>(mine, { arrow: oneOf('none', 'end', 'both') }), ...(mine.color === null || whole(mine.color) !== undefined ? { color: mine.color } : {}), ...(bend ? { bend } : {}) };
      const style = isObject(l.style) ? taken<Record<'arrow-begin-class' | 'arrow-end-class' | 'line-color', string>>(l.style.properties, {
        'arrow-begin-class': like(/^org\.xmind\.arrowShape\.[a-z]{1,30}$/i), 'arrow-end-class': like(/^org\.xmind\.arrowShape\.[a-z]{1,30}$/i), 'line-color': like(/^#[0-9a-f]{3,8}$/i),
      }) : undefined;
      out.push({ ...(typeof l.id === 'string' ? { id: l.id } : {}), end1Id: from, end2Id: to, ...named(l), ...(style ? { style: { properties: style } } : {}), ...(Object.keys(look).length > 0 ? { [FORMA_LINE]: look } : {}) });
    }
    return out;
  }

  // -------------------------------------------------- what was held back

  private hold(id: string, from: Json, to: Json): void {
    const kept = Object.keys(from).filter((k) => k !== 'children' && k !== 'rootTopic' && k !== 'class' && JSON.stringify(from[k]) !== JSON.stringify(to[k]));
    if (kept.length > 0) this.withheld[id] = kept;
  }
}

/** The name of a boundary or the words on a connector, when it has any. */
const named = (e: Json): { title?: string } => { const title = typeof e.title === 'string' ? cleanWords(e.title) : ''; return title === '' ? {} : { title }; };
