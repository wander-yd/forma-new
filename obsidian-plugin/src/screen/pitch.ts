// Pitch (docs/design/pitch-mode.md): starts one over the window, from the whole space or from one thing in it, and ends it
// when this screen shows something else. Part of the map screen (src/mapscreen.ts); the Pitch itself is src/pitch/, handed
// in by the app (ScreenShell.pitch).
import { hasFileKey } from '../filekey';
import { isFreeFrame } from '../frame';
import { attached, findTopic } from '../xmind';
import type { ScreenParts } from './parts';
import type { PitchRun } from './shell';

export class ScreenPitch {
  constructor(private readonly s: Pick<ScreenParts, 'display' | 'host' | 'objects' | 'reveal' | 'shell' | 'store' | 'tabDoors' | 'where'>) {}

  private run: PitchRun | null = null;

  /** Can the open file be pitched: in an app that can, on a computer. */
  get can(): boolean { return !!this.s.shell.pitch && !!this.s.host.doc && !this.s.shell.platform.isPhone; }

  /** Does the menu of [id] have it: a Node with something under it, or a boundary (its key, or the frame's id)? */
  offers(id: string): boolean {
    if (!this.can) return false;
    const t = findTopic(this.s.host.doc!.sheets[0].rootTopic, id);
    return !t || isFreeFrame(t) || (!hasFileKey(t) && attached(t).length > 0);
  }

  /** Pitches [from] (a Node, a thing on the space, a boundary by its key); left out: what the tab looks at, the whole space or one branch. */
  open(from: string | undefined = this.s.where.id ?? undefined): void {
    const { store } = this.s, file = this.s.shell.file();
    if (!this.can || !store || !file || this.run) return;
    if (from === store.doc.sheets[0].rootTopic.id) from = undefined; // (the central Node: all of it)
    this.s.host.finishEditing?.(true); // (what is being typed is shown too)
    this.s.reveal.cancel();
    this.run = this.s.shell.pitch!({ store, file, from, look: this.s.display.options, shownAs: this.s.objects.shownAs(), doors: this.s.tabDoors, ended: () => { this.run = null; } });
    if (!this.run) this.s.shell.platform.notice('Nothing to pitch here');
  }

  /** The screen shows another file, or goes. */
  left(): void { this.run?.end(); }

  /** What is behind a door changed. */
  stale(): void { this.run?.stale(); }
}
