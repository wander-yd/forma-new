// Obsidian's side of the Word screen (word/viewer.ts, docs/design/read-books.md §4): the bytes of the file, the way to
// another app, and reading it again when Word has saved it. Only reads: the file is never changed.

import type { App, TFile } from 'obsidian';
import type { Files } from '../core/files';
import type { IconFn } from '../core/platform';
import type { KeyValue } from '../space/viewmemory';
import { plainDialogs } from '../ui/dialogs';
import { wordTooBig, WordError } from '../word/open';
import { WordViewer } from '../word/viewer';
import { handBook } from './booktab';
import { obsidianFileOut, pageNodeSide } from './fileout';

export interface WordSetup {
  phone: boolean;
  kept: KeyValue;
  notice(message: string): void;
  /** The screen's ✕ (the phone, over a space). Left out: a tab, which the app closes. */
  close?(): void;
}

export interface WordTab {
  focus(): void;
  close(): void;
}

/** How long after the last change to the file it is read again (ms): Word writes a file in several steps. */
const SETTLE = 600;

/** Puts the Word file [file] into [root], and reads it again when it changes. */
export function showWord(root: HTMLElement, app: App, files: Files, file: TFile, setup: WordSetup, icon: IconFn): WordTab {
  const out = obsidianFileOut(app, files, setup.phone, pageNodeSide());
  const win = (): Window => root.ownerDocument.defaultView!;
  const viewer = new WordViewer(root, file.name, {
    phone: setup.phone,
    icon,
    kept: setup.kept,
    web: (url) => {
      void plainDialogs(root.ownerDocument).confirm(`Open this address in the browser?\n${url}`, 'Open').then((yes) => { if (yes) win().open(url, '_blank'); });
    },
    elsewhere: () => {
      if (setup.phone) void handBook(app, out, file.path, setup.notice, 'Forma: this phone did not take the file.');
      else void out.openDefault(file.path).then((ok) => { if (!ok) setup.notice('Forma: could not open the file.'); });
    },
    close: setup.close,
    // (Obsidian's own bar lies over the bottom of a phone's screen.)
    room: setup.phone ? 64 : 0,
  });
  let closed = false, timer = 0;
  const read = async (): Promise<void> => {
    if (closed) return;
    if (wordTooBig(file.stat.size, setup.phone)) { if (!viewer.shown) viewer.fail(new WordError('toobig').message); return; }
    let bytes: Uint8Array;
    try { bytes = new Uint8Array(await app.vault.readBinary(file)); } catch {
      if (!closed && !viewer.shown) viewer.fail('Forma: this file could not be read.');
      return;
    }
    if (!closed) await viewer.load(bytes);
  };
  // (Word saves by writing another file and putting it in this one's place: a change, or the file made again.)
  const changed = (f: unknown): void => {
    const made = f as Partial<TFile> | null;
    if (made?.path !== file.path || !made.stat) return;
    file = made as TFile;
    win().clearTimeout(timer);
    timer = win().setTimeout(() => void read(), SETTLE);
  };
  const watching = [app.vault.on('modify', changed), app.vault.on('create', changed)];
  void read();
  return {
    focus: () => viewer.focus(),
    close: () => {
      closed = true;
      win().clearTimeout(timer);
      for (const ref of watching) app.vault.offref(ref);
      viewer.destroy();
    },
  };
}
