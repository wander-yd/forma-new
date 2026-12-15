// The menus of a free picture (docs/design/free-attachments.md), beside the kind that draws it (files.ts): the desktop's
// right-click and the phone's ⋮ menu.

import type { MenuEntry } from '../../viewhost';
import type { FileOutItems } from '../../attach/fileout';
import { COPY, CUT, DELETE, DUPLICATE } from '../../viewmenu';

/**
 * Right-click on a free picture [id] (docs/design/free-attachments.md): Cut, Copy, Duplicate, Delete, and for a lone picture
 * Open in Obsidian, Reset size and Put into note box ([intoNote]: not for a cropped picture). A picture is no task, so no Status, Priority, Sprint or Kanban; it is no branch either,
 * so no Move to or Paste into it.
 */
export function pictureMenu(selectedIds: string[], id: string, resizable = true, intoNote = true, out?: FileOutItems): MenuEntry[] {
  const m: MenuEntry[] = [CUT, COPY, DUPLICATE, '-', DELETE];
  if (selectedIds.length === 1) {
    m.push('-',
      { title: 'Open in Obsidian', icon: 'external-link', cmd: { do: 'file', key: 'open', id } },
      ...fileOutEntries(id, out),
      ...(resizable ? [{ title: 'Reset size', icon: 'move-diagonal-2', cmd: { do: 'file', key: 'reset-size', id } } as MenuEntry] : []),
      ...(intoNote ? [{ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id } } as MenuEntry] : []));
  }
  return m;
}

/** The items that take the file out of Forma, for the ones [out] allows: Copy file, Show in folder, Open in default app, Share. */
function fileOutEntries(id: string, out?: FileOutItems): MenuEntry[] {
  if (!out) return [];
  const item = (title: string, icon: string, key: 'copy-file' | 'show-folder' | 'open-default' | 'share'): MenuEntry => ({ title, icon, cmd: { do: 'file', key, id } });
  return [
    ...(out.copy ? [item('Copy file', 'files', 'copy-file')] : []),
    ...(out.reveal ? [item('Show in folder', 'folder-open', 'show-folder')] : []),
    ...(out.open ? [item('Open in default app', 'app-window', 'open-default')] : []),
    ...(out.share ? [item('Share', 'share', 'share')] : []),
  ];
}

/**
 * The phone's ⋮ menu on a selected free picture [id] (the dark bar has Cut, Copy, Paste and Delete already): Crop (when
 * [crop]: a picture, not a video or card), Duplicate, Open in Obsidian, Reset size, Put into note box and Multi-select (and Share for a file card).
 */
export function pictureMoreMenu(multiMode: boolean, id: string, opts: { crop: boolean; resizable: boolean; intoNote: boolean }, out?: FileOutItems): MenuEntry[] {
  return [
    ...(opts.crop ? [{ title: 'Crop', icon: 'crop', cmd: { do: 'file', key: 'crop', id } } as MenuEntry] : []),
    DUPLICATE,
    { title: 'Open in Obsidian', icon: 'external-link', cmd: { do: 'file', key: 'open', id } },
    ...fileOutEntries(id, out),
    ...(opts.resizable ? [{ title: 'Reset size', icon: 'move-diagonal-2', cmd: { do: 'file', key: 'reset-size', id } } as MenuEntry] : []),
    ...(opts.intoNote ? [{ title: 'Put into note box', icon: 'sticky-note', cmd: { do: 'file', key: 'to-note', id } } as MenuEntry] : []),
    { title: multiMode ? 'Done selecting' : 'Multi-select', icon: multiMode ? 'check' : 'list-checks', cmd: { do: 'multi-select' } },
  ];
}
