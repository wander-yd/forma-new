// The menus of a free picture (docs/design/free-attachments.md), beside the kind that draws it (files.ts): the desktop's
// right-click and the phone's ⋮ menu.

import type { MenuEntry } from '../../viewhost';
import type { FileOutItems } from '../../attach/fileout';
import { BOUNDARY, COPY, CUT, DELETE, DUPLICATE, intoNoteItem, multiSelectItem, openInObsidianItem, resetSizeItem } from '../../menuitems';

/**
 * Right-click on a free picture [id] (docs/design/free-attachments.md): Cut, Copy, Duplicate, Delete, and for a lone picture
 * Boundary, Open in Obsidian, Reset size and Put into note box ([intoNote]). A picture is no task, so no Status, Priority, Sprint or Kanban; it is no branch either,
 * so no Move to or Paste into it.
 */
export function pictureMenu(selectedIds: string[], id: string, resizable = true, intoNote = true, out?: FileOutItems, pdf?: PdfItems): MenuEntry[] {
  const m: MenuEntry[] = [CUT, COPY, DUPLICATE, '-', DELETE, '-', BOUNDARY];
  if (selectedIds.length === 1) {
    m.push('-',
      ...pdfEntries(id, pdf),
      openInObsidianItem(id),
      ...fileOutEntries(id, out),
      ...(resizable ? [resetSizeItem(id)] : []),
      ...(intoNote ? [intoNoteItem(id)] : []));
  }
  return m;
}

/** The items of a PDF ('card' is one not showing its page yet, 'page' one that does), of a book ('book', 'cover' likewise) or of an Excel or CSV file ('sheet-card', 'sheet'). */
export type PdfItems = 'card' | 'page' | 'book' | 'cover' | 'sheet-card' | 'sheet';

function pdfEntries(id: string, pdf?: PdfItems): MenuEntry[] {
  const item = (title: string, icon: string, key: 'show-pages' | 'show-card' | 'start-page' | 'show-cover' | 'show-sheet'): MenuEntry => ({ title, icon, cmd: { do: 'file', key, id } });
  if (pdf === 'card') return [item('Show pages', 'book-open', 'show-pages')];
  if (pdf === 'book') return [item('Show cover', 'image', 'show-cover')];
  if (pdf === 'sheet-card') return [item('Show sheet', 'table', 'show-sheet')];
  if (pdf === 'cover' || pdf === 'sheet') return [item('Show as card', 'file', 'show-card')];
  return pdf === 'page' ? [item('Start at this page', 'bookmark', 'start-page'), item('Show as card', 'file', 'show-card')] : [];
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
 * [crop]: a picture, not a video or card), Duplicate, Open in Obsidian, Reset size, Put into note box, Boundary and Multi-select (and Share for a file card).
 */
export function pictureMoreMenu(multiMode: boolean, id: string, opts: { crop: boolean; resizable: boolean; intoNote: boolean; pdf?: PdfItems }, out?: FileOutItems): MenuEntry[] {
  return [
    ...(opts.crop ? [{ title: 'Crop', icon: 'crop', cmd: { do: 'file', key: 'crop', id } } as MenuEntry] : []),
    ...pdfEntries(id, opts.pdf),
    DUPLICATE,
    openInObsidianItem(id),
    ...fileOutEntries(id, out),
    ...(opts.resizable ? [resetSizeItem(id)] : []),
    ...(opts.intoNote ? [intoNoteItem(id)] : []),
    BOUNDARY,
    multiSelectItem(multiMode),
  ];
}
