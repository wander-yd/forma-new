// The Dialogs of FormaPlatform (src/core/platform.ts) made of plain page elements, for any shell: open a window,
// pick from a searchable list, ask yes or no. Obsidian uses these too (see ui/dialog.ts for why they look the same there).
// [doc] is the page of the map the dialogs belong to (a pop-out window has its own).

import type { DialogContent, Dialogs } from '../core/platform';
import { openDialog } from './dialog';
import { openPicker } from './picker';

export function plainDialogs(doc: Document): Dialogs {
  const open = (content: DialogContent): Promise<void> => {
    return new Promise((resolve) => {
      let cleanup: void | (() => void);
      const dialog = openDialog(doc, { onClose: () => { if (typeof cleanup === 'function') cleanup(); resolve(); } });
      if (content.title) dialog.el.appendChild(doc.createElement('h3')).textContent = content.title;
      try { cleanup = content.build(dialog.el, () => dialog.close()); } catch (e) { dialog.close(); throw e; }
      // Closed while it was being built: the cleanup missed its chance.
      if (!dialog.isOpen && typeof cleanup === 'function') cleanup();
    });
  };
  return {
    open,
    pick<T>(items: T[], label: (item: T) => string, placeholder = ''): Promise<T | null> {
      return new Promise((resolve) => {
        let picked = false;
        openPicker<T>(doc, {
          placeholder,
          suggest: (q) => { const s = q.toLowerCase(); return items.filter((i) => label(i).toLowerCase().includes(s)); },
          render: (item, el) => { el.textContent = label(item); },
          onPick: (item) => { picked = true; resolve(item); },
          onClose: () => { if (!picked) resolve(null); },
        });
      });
    },
    confirm(message: string, yes = 'OK', no = 'Cancel'): Promise<boolean> {
      return new Promise((resolve) => {
        let answered = false;
        const answer = (v: boolean, close: () => void): void => { answered = true; resolve(v); close(); };
        void open({
          build(el, close) {
            el.appendChild(doc.createElement('p')).textContent = message;
            const row = el.appendChild(doc.createElement('div'));
            row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
            const n = row.appendChild(doc.createElement('button'));
            n.textContent = no;
            n.addEventListener('click', () => answer(false, close));
            const y = row.appendChild(doc.createElement('button'));
            y.textContent = yes;
            y.className = 'mod-cta';
            y.addEventListener('click', () => answer(true, close));
            return () => { if (!answered) resolve(false); };
          },
        });
      });
    },
  };
}
