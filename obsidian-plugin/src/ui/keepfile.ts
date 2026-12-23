// The question before the .md of a note box that comes back into its map goes to the trash, when something else needs the
// file (docs/design/embedded-markdown.md §5.5): Keep the file (what Enter does), or Move to trash. Closed: neither.

import type { Dialogs } from '../core/platform';

/** Asks about [file]; [why]: what needs it, a sentence each. Null: the window was closed. */
export async function askKeepFile(dialogs: Dialogs, { file, why }: { file: string; why: string[] }): Promise<'keep' | 'trash' | null> {
  let answer: 'keep' | 'trash' | null = null;
  await dialogs.open({
    title: `Keep ${file.slice(file.lastIndexOf('/') + 1)}?`,
    build(el, close) {
      const doc = el.ownerDocument;
      el.dataset.forma = 'keep-file';
      for (const line of ['Its words come back into this map.', ...why]) el.appendChild(doc.createElement('p')).textContent = line;
      const row = el.appendChild(doc.createElement('div'));
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:12px';
      const button = (label: string, says: 'keep' | 'trash'): HTMLButtonElement => {
        const b = row.appendChild(doc.createElement('button'));
        b.textContent = label;
        b.dataset.action = says;
        b.style.minHeight = '44px';
        b.addEventListener('click', () => { answer = says; close(); });
        return b;
      };
      button('Move to trash', 'trash');
      const keep = button('Keep the file', 'keep');
      keep.className = 'mod-cta';
      doc.defaultView?.setTimeout(() => keep.focus(), 0);
    },
  });
  return answer;
}
