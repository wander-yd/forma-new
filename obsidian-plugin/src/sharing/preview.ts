// Preview (docs/design/share-link.md §9.5): what a friend would see of a space, before or without sending it. It is the
// friend's page inside a dialog: the same look-only screen over the clean copy, held in memory, its pictures made as they
// would be sent. The .forma file itself is not opened, so nothing can show here that does not go. Nobody is asked.

import type { FormaPlatform, MenuItem, MenuPoint } from '../core/platform';
import { MapScreen } from '../mapscreen';
import type { ScreenShell, ShownFile } from '../screen/shell';
import { type Opened, platformOf } from '../share/shown';
import { MapStores } from '../store/registry';
import { type Dialog, openDialog } from '../ui/dialog';

/** What the Preview needs of the app: its icons, notices and menus. */
export interface PreviewHost {
  platform: Pick<FormaPlatform, 'icon' | 'notice' | 'isPhone'>;
  menu(items: MenuItem[], at: MenuPoint | MouseEvent, hidden?: () => void): void;
  onRestyle(f: () => void): () => void;
}

/** Opens [opened] in a dialog on [doc]. */
export function openPreview(doc: Document, opened: Opened, host: PreviewHost): Dialog {
  const space = platformOf(opened, (bytes, type) => URL.createObjectURL(new Blob([bytes.slice()], { type })), (url) => URL.revokeObjectURL(url));
  const { notice, icon, isPhone } = host.platform;
  let screen: MapScreen | null = null;
  const dialog = openDialog(doc, { className: 'forma-share-preview', onClose: () => { screen?.unload(); screen?.close(); space.close(); } });
  dialog.el.parentElement!.classList.add('forma-share-previewbox');
  const head = dialog.el.appendChild(doc.createElement('div'));
  head.className = 'forma-share-previewhead';
  head.textContent = `What friends see of ${opened.title}`;
  const stage = dialog.el.appendChild(doc.createElement('div'));
  stage.className = 'forma-share-stage';
  const file: ShownFile = { path: opened.path, name: opened.path, extension: 'forma' };
  const shell: ScreenShell = {
    viewOnly: true,
    platform: { files: space.files, vault: space.vault, links: space.links, notice, icon, isPhone },
    file: () => file,
    menu: (items, at, hidden) => host.menu(items, at, hidden),
    liftBottom: '16px',
    onRestyle: (f) => host.onRestyle(f),
    onFront: () => () => {},
  };
  screen = new MapScreen(stage, shell, new MapStores(space.files, (_path, message) => notice(message)));
  screen.open();
  void screen.load(file);
  return dialog;
}
