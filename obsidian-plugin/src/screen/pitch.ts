// Pitch (docs/design/pitch-mode.md): starts one over the window, from the whole space or from one thing in it, and ends it
// when this screen shows something else. Part of the map screen (src/mapscreen.ts); the Pitch itself is src/pitch/, handed
// in by the app (ScreenShell.pitch).
import { hasFileKey } from '../filekey';
import { isFreeFrame } from '../frame';
import { KANBAN_KEY } from '../board/display';
import { viewLook, viewProblem } from '../board/branchview';
import { floatKind } from '../floating';
import { GANTT_KEY } from '../ganttkey';
import type { MapStore } from '../store/mapstore';
import { isMasterMap } from '../sprint/master';
import { type RawSheet, type XmindDoc, attached, findTopic, indexTopics } from '../xmind';
import type { ScreenParts } from './parts';
import type { PitchRun } from './shell';

export class ScreenPitch {
  constructor(private readonly s: Pick<ScreenParts, 'daywheelBoxes' | 'display' | 'host' | 'kept' | 'look' | 'objects' | 'players' | 'reveal' | 'shell' | 'store' | 'tabDoors' | 'throughDoor' | 'where'>) {}

  private run: PitchRun | null = null;

  /** Can the open file be pitched: in an app that can, on a computer. */
  get can(): boolean { return !!this.s.shell.pitch && !!this.s.host.doc && !this.s.shell.platform.isPhone; }

  /** Does the menu of [id] have it: a Node with something under it, or a boundary (its key, or the frame's id)? */
  offers(id: string): boolean {
    if (!this.can) return false;
    const t = findTopic(this.s.host.doc!.sheets[0].rootTopic, id);
    return !t || isFreeFrame(t) || (!hasFileKey(t) && attached(t).length > 0);
  }

  /** Is [id] a box of its own that can be pitched (its menu has not what a Node's has): a Sprint box, a Daywheel box, a view beside a branch? */
  offersBox(id: string): boolean {
    const root = this.can ? this.s.host.doc!.sheets[0].rootTopic : null, t = root && findTopic(root, id), kind = t ? floatKind(t) : 'node';
    if (!root || !t) return false;
    if (kind === 'view') return viewProblem(root, t) === null && (viewLook(t) !== 'daywheel' || this.s.daywheelBoxes.canView);
    return isMasterMap(this.s.shell.file()?.path) && (kind === 'sprint' || (kind === 'daywheel' && this.s.daywheelBoxes.canView));
  }

  /** Pitches [from] (a Node, a thing on the space, a boundary by its key); left out: what the tab looks at, the whole space or one branch. */
  open(from: string | undefined = this.s.where.id ?? undefined): void {
    const { store } = this.s, file = this.s.shell.file();
    if (!this.can || !store || !file || this.run) return;
    if (from === store.doc.sheets[0].rootTopic.id) from = undefined; // (the central Node: all of it)
    this.s.host.finishEditing?.(true); // (what is being typed is shown too)
    this.s.reveal.cancel();
    this.s.players.close(); // (it would sound on under the Pitch, with nothing to stop it)
    this.run = this.s.shell.pitch!({
      store, file, from, ended: () => { this.run = null; },
      tab: {
        doc: () => this.copy(store), docGone: (t) => store.saver.docGone?.(t) ?? false, ...this.s.tabDoors,
        look: this.s.display.options, byHand: this.s.display.byHand(this.s.look.keptInSight()), shownAs: this.s.objects.shownAs(), alone: this.s.where.id !== null,
        master: isMasterMap(file.path), kept: this.s.kept,
      },
      through: this.s.throughDoor,
    });
    if (!this.run) this.s.shell.platform.notice('Nothing to pitch here');
  }

  /** The map as text and back: the file's own parts, words of its .md files included, as they are in the tab now. */
  private copy(store: MapStore): XmindDoc {
    const sheets = JSON.parse(JSON.stringify(store.doc.sheets)) as RawSheet[];
    // (A board that navigation closed for now is a branch on the map, so it is one here.)
    for (const t of indexTopics(sheets[0].rootTopic).topics.values()) {
      if (this.s.objects.closedNow(t)) for (const key of [KANBAN_KEY, GANTT_KEY]) if (t[key]) t[key] = { ...(t[key] as object), open: false };
    }
    return { sheets, entries: {} };
  }

  /** The screen shows another file, or goes. */
  left(): void { this.run?.end(); }

  /** What is behind a door changed. */
  stale(): void { this.run?.stale(); }
}
