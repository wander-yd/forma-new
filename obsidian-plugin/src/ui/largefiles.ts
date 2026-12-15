// The question before a big file is copied into the vault (design 2026-12-11: ask above 50 MB).

import type { Dialogs } from '../core/platform';
import { formatSize } from '../attach/store';

/** Asks, through [dialogs] (the page of the map it was asked from), whether to copy [files] (each over the limit) into the vault. True = copy them; false = leave them out. */
export function askLargeFiles(dialogs: Dialogs, files: { name: string; size: number }[]): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (copy: boolean, close: () => void): void => { answered = true; resolve(copy); close(); };
    void dialogs.open({
      build(el, close) {
        const doc = el.ownerDocument;
        const title = doc.createElement('h3');
        title.textContent = files.length === 1 ? 'Copy this big file into your vault?' : `Copy these ${files.length} big files into your vault?`;
        const list = doc.createElement('ul');
        for (const f of files) {
          const li = doc.createElement('li');
          li.textContent = `${f.name} (${formatSize(f.size)})`;
          list.appendChild(li);
        }
        const note = doc.createElement('p');
        note.textContent = 'It is copied into your vault and synced to your other devices.';
        const row = doc.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end';
        const copy = doc.createElement('button');
        copy.textContent = 'Copy into vault';
        copy.dataset.action = 'copy';
        copy.className = 'mod-cta';
        copy.addEventListener('click', () => answer(true, close));
        const skip = doc.createElement('button');
        skip.textContent = 'Leave out';
        skip.dataset.action = 'skip';
        skip.addEventListener('click', () => answer(false, close));
        row.append(skip, copy);
        el.append(title, list, note, row);
        // Closing the dialog any other way (Escape, a tap outside) is "leave out".
        return () => { if (!answered) resolve(false); };
      },
    });
  });
}
