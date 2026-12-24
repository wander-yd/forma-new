// What the two debug commands copy: the note sizes and the speed of this screen. Part of the map screen (src/mapscreen.ts).
import { speed } from '../core/speedlog';
import { CHILD_LISTS, type RawTopic, childrenIn } from '../xmind';
import { NOTE } from '../layout';
import type { ScreenParts } from './parts';

/** The debug reports (the commands "Debug: copy note size report" and "Debug: copy speed report"): plain text to paste into a chat. */
export class ScreenReports {
  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'editing' | 'host' | 'localBoards' | 'notes' | 'scale' | 'shell' | 'sprintBoxes' | 'store' | 'viewH' | 'viewW'>) {}

  /**
   * Debug (command "Debug: copy note size report"): every note's size as kept, measured again now, and as drawn,
   * and the last measurements with why they were made. Plain text, to paste into a bug report.
   */
  noteSizes(): string {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    if (!root) return 'No map open.';
    const notes = this.s.boxes.filter((b) => b.noteLines && (!b.doc || b.doc.state === 'open')).map((b) => ({ id: b.id, text: b.noteText ?? '', customWidth: b.customWidth, from: b.doc?.file }));
    const { notes: checks, stylesCss } = this.s.notes.check(notes);
    const win = this.s.contentEl.ownerDocument.defaultView ?? window;
    const sz = (s: { w: number; h: number } | null): string => (s ? `${s.w}x${s.h}` : '-');
    const off = (a: { w: number; h: number } | null, b: { w: number; h: number } | null): boolean =>
      !!a && !!b && (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1);
    const bad = checks.filter((c) => off(c.kept, c.fresh) || off(c.fresh, c.drawn));
    const time = (t: number): string => new Date(t).toISOString().slice(11, 23);
    return [
      `Forma note size report, ${new Date().toISOString()}, ${checks.length} notes, ${bad.length} off`,
      `zoom ${this.s.scale.toFixed(3)}, view ${this.s.viewW}x${this.s.viewH}, window ${win.innerWidth}x${win.innerHeight}, devicePixelRatio ${win.devicePixelRatio}, styles.css applied ${stylesCss ? 'yes' : 'NO'}`,
      '',
      ...this.editorLine(),
      'note | kept | measured now | drawn | off',
      ...checks.map((c) => `${c.note} | ${sz(c.kept)} | ${sz(c.fresh)} | ${sz(c.drawn)} | ${off(c.kept, c.fresh) || off(c.fresh, c.drawn) ? 'OFF' : ''}`),
      '',
      'last measurements: time | why | note | size',
      ...this.s.notes.log.slice(-80).map((l) => `${time(l.t)} | ${l.reason} | ${l.note} | ${l.w}x${l.h}${l.other ? ` (${l.otherIs} ${l.other.w}x${l.other.h})` : ''}`),
    ].join('\n');
  }

  /**
   * Debug (command "Debug: copy speed report"): how big the map is, and how long the last open, edits and saves took on
   * this device (src/core/speedlog.ts). Plain text, to paste into a chat.
   */
  speed(): string {
    const root = this.s.host.doc?.sheets[0].rootTopic;
    const win = this.s.contentEl.ownerDocument.defaultView ?? window;
    const count = (t: RawTopic): number => 1 + CHILD_LISTS.flatMap((l) => childrenIn(t, l)).reduce((n, k) => n + count(k), 0);
    const notes = this.s.boxes.filter((b) => b.noteLines).length;
    const bytes = this.s.store?.fileBytes ?? null;
    const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const undoSize = this.s.store ? ` (about ${(this.s.store.undoRoom() / 1024).toFixed(0)} KB${this.s.store.fuseWent === null ? '' : `; ON THE OLD WAY: ${this.s.store.fuseWent}`})` : '';
    const nav = win.navigator as Navigator & { deviceMemory?: number };
    return speed.report([
      `Forma speed report, ${new Date().toISOString()}`,
      root
        ? `${count(root)} Nodes, ${notes} note boxes, ${this.s.boxes.filter((b) => b.panel).length} boards and Sprint boxes, ${this.s.boxes.length} boxes drawn, file ${bytes === null ? '?' : `${(bytes / 1024).toFixed(0)} KB`}, undo ${this.s.store?.history.undoCount ?? 0} steps${undoSize}`
        : 'No map open.',
      `zoom ${this.s.scale.toFixed(3)}, view ${this.s.viewW}x${this.s.viewH}, devicePixelRatio ${win.devicePixelRatio}, ${nav.hardwareConcurrency ?? '?'} cores, ${nav.deviceMemory ?? '?'} GB, JS heap ${heap === undefined ? '?' : `${(heap / 1048576).toFixed(0)} MB`}`,
      this.keptLine(),
      nav.userAgent,
    ]);
  }

  /** Speed report: what the sizes kept on this device did (store/devicesizes.ts): used without measuring, measured, found wrong. */
  private keptLine(): string {
    const all = this.s.shell.sizes?.stats();
    if (!all) return 'Kept box sizes: not used here';
    const k = this.s.notes.keptStats;
    const b = this.s.localBoards.keptStats, sp = this.s.sprintBoxes.keptStats;
    const panels = (name: string, x: typeof b): string => `${name} ${x.kept} not built until drawn, ${x.measured} measured, ${x.compared} compared, ${x.wrong} wrong`;
    return `Kept box sizes (this device): ${all.used} used, ${all.measured} measured, ${all.wrong} wrong${all.dropped ? ' (a record was dropped)' : ''}; this screen: notes compared ${k.verified}; ${panels('boards', b)}; ${panels('Sprint boxes', sp)}; the device look took ${k.fingerprintMs.toFixed(1)} ms`;
  }

  /** Debug report: the open note editor's real size against its box (text outside the box shows as "TEXT OUTSIDE THE BOX"). */
  private editorLine(): string[] {
    const e = this.s.editing.editor, id = this.s.editing.preview?.id;
    const box = id ? this.s.boxes.find((b) => b.id === id) : undefined;
    if (!e || !box) return [];
    const r = e.view.dom.getBoundingClientRect();
    const zoom = e.dom.style.transform ? this.s.scale : 1;
    const h = Math.ceil(r.height / zoom), w = Math.ceil(r.width / zoom);
    const outside = h > box.h - 2 * NOTE.padY + 1;
    return [`editor open: shows ${w}x${h}, its box holds ${box.w - 2 * NOTE.padX}x${box.h - 2 * NOTE.padY}${outside ? ' TEXT OUTSIDE THE BOX' : ''}`, ''];
  }
}
