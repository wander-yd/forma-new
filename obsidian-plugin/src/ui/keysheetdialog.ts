// The "Keys" window: every key and mouse action of a Forma space (src/keysheet.ts), the user's own first.

import { keyText } from '../formakeys';
import { OwnKey, shownSheet } from '../keysheet';
import { openDialog } from './dialog';

/** Opens the window in [doc]; [own]: the user's keys (none in the web version). */
export function openKeySheet(doc: Document, own: { forma: OwnKey[]; obsidian: OwnKey[] } = { forma: [], obsidian: [] }): void {
  if (doc.querySelector('.forma-keysheet')) return;
  const mac = /Mac|iPhone|iPad/.test(doc.defaultView?.navigator.platform ?? '');
  const dialog = openDialog(doc, { className: 'forma-keysheet' });
  const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
    const el = parent.appendChild(doc.createElement(tag));
    if (cls) el.className = cls;
    el.textContent = text;
    return el;
  };
  add(dialog.el, 'h3', '', 'Keys');
  for (const section of shownSheet(own.forma, own.obsidian, mac, (c) => keyText(c, mac))) {
    add(dialog.el, 'h4', '', section.title);
    for (const row of section.rows) {
      const line = add(dialog.el, 'div', 'forma-keysheet-row');
      const what = add(line, 'div', 'forma-keysheet-does', row.does);
      for (const note of row.notes) add(what, 'div', 'forma-keysheet-note', note);
      const keys = add(line, 'div', 'forma-keysheet-keys');
      if (row.mouse) add(keys, 'span', '', row.mouse);
      // Ctrl+Enter and Mod+Enter are the same key outside a Mac: named once.
      for (const text of new Set((row.keys ?? []).map((c) => keyText(c, mac)))) add(keys, 'kbd', '', text);
    }
  }
}
