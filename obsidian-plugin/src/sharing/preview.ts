// Preview (docs/design/share-link.md §9.5): what a friend would see of a space, before or without sending it. It is the
// friend's page inside a dialog: the same look-only screen over the clean copy, held in memory, its pictures made as they
// would be sent. The .forma file itself is not opened, so nothing can show here that does not go. Nobody is asked.
// A file card's file is read from this device when it is played; a door whose file goes along is gone through.

import type { FormaPlatform, MenuItem, MenuPoint } from '../core/platform';
import { MapScreen } from '../mapscreen';
import { type PitchHost, openPitch } from '../pitch/screen';
import type { ScreenShell, ShownFile } from '../screen/shell';
import { type Opened, platformOf } from '../share/shown';
import { MapStores } from '../store/registry';
import { type Dialog, openDialog } from '../ui/dialog';
import { NOT_SHARED } from '../viewonly';

/** What the Preview needs of the app: its icons, notices and menus. */
export interface PreviewHost {
  platform: Pick<FormaPlatform, 'icon' | 'notice' | 'isPhone'>;
  menu(items: MenuItem[], at: MenuPoint | MouseEvent, hidden?: () => void): void;
  onRestyle(f: () => void): () => void;
  /** The back button of a phone, for a Pitch (pitch/screen.ts PitchHost). */
  catchBack?(back: () => void): () => void;
  /** The app's hotkeys are kept off a Pitch over [over] until what is returned is called. */
  holdKeys?(over: HTMLElement, press: (e: KeyboardEvent) => void): () => void;
}

/** Opens [opened] in a dialog on [doc]. [read]: the bytes of a file card's file, as it would go. [asPitch]: the link would open as a Pitch, so this does. */
export function openPreview(doc: Document, opened: Opened, host: PreviewHost, read: (name: string) => Promise<Uint8Array | null>, asPitch = false): Dialog {
  /** The maps gone through to get to the one shown. */
  const trail: string[] = [];
  const space = platformOf(opened, (bytes, type) => URL.createObjectURL(new Blob([bytes.slice()], { type })), (url) => URL.revokeObjectURL(url), (path) => { trail.push(file.path); show(path); });
  const { notice, icon, isPhone } = host.platform;
  let screen: MapScreen | null = null;
  const dialog = openDialog(doc, { className: 'forma-share-preview', onClose: () => { screen?.unload(); screen?.close(); space.close(); } });
  dialog.el.parentElement!.classList.add('forma-share-previewbox');
  const head = dialog.el.appendChild(doc.createElement('div'));
  head.className = 'forma-share-previewhead';
  const up = head.appendChild(doc.createElement('button'));
  up.type = 'button';
  up.className = 'forma-share-previewback';
  const words = head.appendChild(doc.createElement('span'));
  const pitch = head.appendChild(doc.createElement('button'));
  pitch.type = 'button';
  pitch.className = 'forma-share-previewpitch';
  pitch.textContent = 'Pitch';
  // (It does not keep the keys: Space after the Pitch would start another.)
  pitch.addEventListener('mousedown', (e) => e.preventDefault());
  pitch.addEventListener('click', () => screen?.pitch.open());
  const stage = dialog.el.appendChild(doc.createElement('div'));
  stage.className = 'forma-share-stage';
  const at = (path: string): ShownFile => ({ path, name: path, extension: 'forma' });
  let file = at(opened.path);
  const titled = (): void => {
    words.textContent = `What friends see of ${opened.titles.get(file.path) ?? opened.title}`;
    const before = trail[trail.length - 1];
    up.hidden = before === undefined;
    up.textContent = `‹ ${opened.titles.get(before ?? '') ?? ''}`;
  };
  const show = (path: string): void => {
    file = at(path);
    titled();
    void screen!.load(file);
  };
  const back = (): boolean => {
    const before = trail.pop();
    if (before === undefined) return false;
    show(before);
    return true;
  };
  up.addEventListener('click', () => void back());
  const take: NonNullable<ScreenShell['take']> = (path, then) => {
    const got = opened.files.get(path);
    if (!got || !opened.cards.has(path)) return false;
    if (!then) notice('Friends can save this file.');
    else if (got.bytes) then();
    else void read(path).then((bytes) => {
      if (!bytes) { notice('This file cannot be read on this device.'); return; }
      got.bytes = bytes;
      then();
    });
    return true;
  };
  /**
   * The keys of a Pitch in the Preview. Obsidian's hotkeys are held off by [host], and the page's own listener takes what
   * reaches the window: whichever hears a key first, it counts once.
   */
  const holdKeys: PitchHost['holdKeys'] = host.holdKeys && ((press) => {
    const win = doc.defaultView!, release = host.holdKeys!(stage, press);
    const take = (e: KeyboardEvent): void => { e.stopImmediatePropagation(); if (!e.defaultPrevented) { e.preventDefault(); press(e); } };
    win.addEventListener('keydown', take, true);
    return () => { win.removeEventListener('keydown', take, true); release(); };
  });
  const shell: ScreenShell = {
    viewOnly: true,
    platform: { files: space.files, vault: space.vault, links: space.links, notice, icon, isPhone },
    file: () => file,
    menu: (items, at, hidden) => host.menu(items, at, hidden),
    liftBottom: '16px',
    onRestyle: (f) => host.onRestyle(f),
    onFront: () => () => {},
    back,
    take,
    pitch: (ask) => openPitch(ask, { over: stage, platform: shell.platform, onRestyle: (f) => host.onRestyle(f), catchBack: host.catchBack?.bind(host), holdKeys, take, missing: NOT_SHARED }),
  };
  screen = new MapScreen(stage, shell, new MapStores(space.files, (_path, message) => notice(message)));
  screen.open();
  titled();
  const loaded = screen.load(file);
  if (asPitch) void loaded.then(() => { if (dialog.isOpen) screen?.pitch.open(); });
  return dialog;
}
