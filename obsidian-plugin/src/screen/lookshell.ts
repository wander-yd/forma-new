// The shell of a look-only screen (sharing, S2): what the app gives it, without any way to write. The screen blocks each
// way in by itself (no edit, no command that makes one, its own copy of the map that is never saved); this is the floor
// under that: the files it can reach refuse to be written, and what only writes is not there.
import type { Files } from '../core/files';
import type { ScreenShell } from './shell';

const refuse = (): Promise<never> => Promise.reject(new Error('this space is look only'));

/** [files] to read: the calls that write reject, and the ones an app may leave out (trash, rename, delete) are left out. */
export function lookOnlyFiles(files: Files): Files {
  return {
    exists: (path) => files.exists(path),
    read: (path) => files.read(path),
    readBytes: (path) => files.readBytes(path),
    ...(files.modified ? { modified: (path: string) => files.modified!(path) } : {}),
    ...(files.list ? { list: (folder: string) => files.list!(folder) } : {}),
    ...(files.folders ? { folders: () => files.folders!() } : {}),
    write: refuse,
    writeBytes: refuse,
    mkdir: refuse,
  };
}

/** [shell] as a look-only screen has it. Built by name, so that what nobody thought of is not there. */
export function lookOnlyShell(shell: ScreenShell): ScreenShell {
  const p = shell.platform;
  return {
    viewOnly: true,
    platform: {
      files: lookOnlyFiles(p.files), vault: p.vault, links: p.links, isPhone: p.isPhone,
      notice: (message, ms) => p.notice(message, ms),
      icon: (el, name) => p.icon(el, name),
    },
    staged: shell.staged,
    pitch: shell.pitch ? (ask) => shell.pitch!(ask) : undefined,
    // (The app's own, for a Pitch: what a friend was sent has neither.)
    pdfs: shell.staged && shell.pdfs,
    sheets: shell.staged && shell.sheets,
    daywheel: shell.staged && shell.daywheel,
    index: shell.index,
    file: () => shell.file(),
    menu: (items, at, hidden) => shell.menu(items, at, hidden),
    get liftBottom() { return shell.liftBottom; },
    onRestyle: (f) => shell.onRestyle(f),
    onFront: (f) => shell.onFront(f),
    sizes: shell.sizes,
    memory: shell.memory,
    tab: shell.tab,
    pageChanged: shell.pageChanged ? (open, over) => shell.pageChanged!(open, over) : undefined,
    take: shell.take ? (path, then) => shell.take!(path, then) : undefined,
    back: shell.back ? () => shell.back!() : undefined,
  };
}
