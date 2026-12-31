// Tags…, When…, Move to… and quick capture into the open map (docs/design/tags.md, src/capture.ts). Part of the map screen
// (src/mapscreen.ts).
import type { Priority } from '../board/priority';
import { type RawTopic, findTopic } from '../xmind';
import { belowPage } from '../placement';
import { pickBranch } from '../mapview/branchpicker';
import { type BranchItem, branchList, moveToBranch } from '../branchpick';
import { hasFileKey } from '../filekey';
import { isFreeFrame } from '../framekey';
import { type MapCapture, type Timed, capture, uncapture } from '../capture';
import { openTagBox } from '../mapview/tagbox';
import { tagRows } from '../tagpick';
import { vaultNames } from '../tags';
import { takesTags } from '../takes';
import { takesWhen } from '../whenmarks';
import { type When, sameWhen, whenOf } from '../when';
import { dayOf } from '../core/days';
import type { WrittenTime } from '../whentake';
import { plainTitle } from '../note/words';
import type { WhenPickerOptions, WhenExtra } from '../ui/whenpicker';
import { WhenSheet, askWhen } from '../mapview/whensheet';
import { isPage } from '../page';
import { isPageItem, pageItems, sendToPage } from '../mapview/sendpage';
import type { ScreenParts } from './parts';

/** Putting things where they belong: the tag box, the time, Move to…, and what quick capture adds. */
export class ScreenFiling {
  constructor(private readonly s: Pick<ScreenParts, 'boxes' | 'contentEl' | 'dialogs' | 'display' | 'doorFiles' | 'host' | 'linkFiles' | 'render' | 'shell' | 'store' | 'where'>) {}

  /**
   * Tags… (a Node's menu, the command of that name): the tag box over the selected Nodes and note boxes that take tags
   * (design 2026-12-15, docs/design/tags.md). A click gives the tag to all of them or takes it from all, one undo step each;
   * the box stays open to tick several. The tags of the other Forma files are listed after this file's, once read.
   */
  openTags(from: readonly string[] = this.s.host.selectedIds): void {
    if (!this.s.host.doc) return;
    // (setTagOn gives it only to the Nodes that take tags, as the box lists them.)
    this.tagBox(() => this.s.host.doc?.sheets[0].rootTopic ?? null, from, (name, on) => { this.s.host.setTagOn([...from], name, on); });
  }

  /**
   * The tag box over the Nodes [from] of the tree [read] gives now (this map, or a Sprint box's joined read for cards behind
   * doors, LV4c) that take tags; [toggle] gives a tag to all of them or takes it from all.
   */
  tagBox(read: () => RawTopic | null, from: readonly string[], toggle: (name: string, on: boolean) => void): void {
    this.s.host.finishEditing?.(true);
    const root0 = read();
    const ids = root0 ? from.filter((x) => takesTags(root0, findTopic(root0, x) ?? null)) : [];
    if (ids.length === 0) { this.s.shell.platform.notice('Select a node or note to tag'); return; }
    let others: string[] = [];
    openTagBox(this.s.contentEl.ownerDocument, {
      rows: (query) => {
        const root = read();
        return root ? tagRows(root, ids.map((x) => findTopic(root, x)).filter((t): t is RawTopic => !!t), others, query) : [];
      },
      toggle,
      loaded: (refresh) => {
        void this.otherTags().then((names) => { others = names; refresh(); });
      },
      onClose: () => this.s.contentEl.focus({ preventScroll: true }),
    });
  }

  private whenSheet: WhenSheet | null = null;

  /** When… (a phone's ⋮ and card menu, the command of that name): the picker over the selected Nodes that take a time (planner A2). */
  openWhen(from: readonly string[] = this.s.host.selectedIds): void {
    if (!this.s.host.doc) return;
    const ids = [...from];
    this.whenBox(() => this.s.host.doc?.sheets[0].rootTopic ?? null, ids, (when) => this.s.host.setWhenOf(ids, when));
  }

  /**
   * The picker over the Nodes [from] of the tree [read] gives now (this map, or a Sprint box's joined read for cards behind
   * doors) that take a time; [apply] writes what was picked. A sheet from the bottom on a phone, a window on a desktop.
   */
  whenBox(read: () => RawTopic | null, from: readonly string[], apply: (when: When | null) => void, extra?: WhenExtra): void {
    this.s.host.finishEditing?.(true);
    const root = read();
    const picked = root ? from.map((x) => findTopic(root, x)).filter((t): t is RawTopic => takesWhen(root, t ?? null)) : [];
    if (picked.length === 0) { this.s.shell.platform.notice('Select a node to give it a time'); return; }
    const first = whenOf(picked[0]);
    const title = 'When · ' + (picked.length === 1 ? plainTitle(picked[0].title ?? '').split('\n')[0] || 'Untitled' : `${picked.length} Nodes`);
    const options: WhenPickerOptions = {
      current: picked.every((t) => sameWhen(whenOf(t), first)) ? first : null,
      timed: picked.some((t) => whenOf(t) !== null),
      today: dayOf(),
      pick: apply,
    };
    const sheet = this.s.shell.platform.isPhone ? (this.whenSheet ??= new WhenSheet(this.s.contentEl)) : null;
    askWhen({ sheet, dialogs: this.s.dialogs, root: this.s.contentEl }, title, options, extra);
  }

  /** The phone's sheet goes when its file does. */
  closeWhen(): void {
    this.whenSheet?.close();
  }

  /** A time taken in a title or card was written on a Node of [file]: a typed hour with a day goes into the Daywheel. */
  timeWritten(written: WrittenTime, file?: string): void {
    const path = file ?? this.s.shell.file()?.path;
    if (path && written.hour && 'start' in written.when) this.s.shell.hours?.put(path, written);
  }

  /** The tags of the other Forma files (the list after "#" offers them too). */
  otherTags(): Promise<string[]> {
    const vault = vaultNames(this.s.linkFiles.vaultTags()); // (not behind the file read: a file that cannot be read keeps them)
    return this.s.linkFiles.searchEntries().then((files) => [...files.flatMap((f) => f.entries.flatMap((e) => e.tags)), ...vault], () => vault);
  }

  /**
   * Move to…: a search box of branches (all but what is selected and what is under it); the picked one gets the
   * selection as its last children, in one undo step, and stays selected. The plugin's "Move selected to…" too. After the branches come the other pages (mapview/sendpage.ts).
   */
  moveTo(): void {
    if (!this.s.host.doc) return;
    this.s.host.finishEditing?.(true);
    const root = this.s.host.doc.sheets[0].rootTopic;
    // One selection for both the list and the move, taken after any edit has finished.
    const ids = this.s.host.selectedIds.filter((x) => { const t = findTopic(root, x); return x !== root.id && !(t && (hasFileKey(t) || isFreeFrame(t))); });
    if (ids.length === 0) { this.s.shell.platform.notice('Select a node or note to move'); return; }
    const items = [...branchList(root, ids), ...pageItems(this.s)];
    void pickBranch(this.s.dialogs, this.s.shell.file()?.path ?? '', items, (item) => {
      if (!this.s.host.doc) return;
      if (isPageItem(item)) { void sendToPage(this.s, item.file!, ids); return; }
      const r = this.s.host.doc.sheets[0].rootTopic;
      if (!this.s.host.change(() => moveToBranch(r, ids, item.id))) return; // nothing moved (already there)
      this.s.host.selectedIds = ids.filter((x) => findTopic(r, x));
      this.s.render();
      this.s.shell.platform.notice(`Moved to ${item.path}`);
    }, 'Move to… (type a branch or a page)');
  }

  /** Every branch of this map, for quick capture's @ list (src/obsidian/capture.ts), or null while it has not loaded (then the file is read). */
  branchItems(): BranchItem[] | null {
    return this.s.host.doc ? branchList(this.s.host.doc.sheets[0].rootTopic, []) : null;
  }

  /**
   * Quick capture into this open map: [text] becomes the last child of [branchId] (Inbox when null), as one undo
   * step. What is selected and on screen stays (Open on the notice shows the new topic). Returns the capture and
   * the branch's path, or null when nothing was typed or the map has not loaded.
   */
  captureHere(text: string, branchId: string | null, tags: string[] = [], priority: Priority = 0, time?: Timed): { capture: MapCapture; path: string } | null {
    if (!this.s.host.doc) return null;
    // A title being edited is saved first, so the redraw does not drop it.
    this.s.host.finishEditing?.(true);
    const root = this.s.host.doc.sheets[0].rootTopic;
    let r: MapCapture | null = null;
    // A new Inbox on a page goes under what is drawn, at its left (with one branch shown only part is drawn: it is guessed then).
    const at = isPage(root) ? belowPage(root, this.s.where.id === null && !this.s.display.on ? this.s.boxes : undefined) : undefined;
    this.s.host.change(() => { r = capture(root, text, branchId, at, tags, priority, time); return r ? (r as MapCapture).id : null; }, false, true);
    const done = r as MapCapture | null;
    if (!done) return null;
    return { capture: done, path: branchList(root, []).find((i) => i.id === done.branchId)?.path ?? '' };
  }

  /** Takes capture [c] out again (the capture notice's Undo), as its own undo step; false if it changed since. */
  uncaptureHere(c: MapCapture): boolean {
    if (!this.s.host.doc) return false;
    this.s.host.finishEditing?.(true);
    const root = this.s.host.doc.sheets[0].rootTopic;
    let ok = false;
    this.s.host.change(() => { ok = uncapture(root, c); return ok ? '' : null; }, false, true);
    return ok;
  }
}
