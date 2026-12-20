// The window "Name this tab…": one line to type, Save, and Automatic (which clears the name). The name belongs to the tab
// (src/space/tabname.ts), so the window only asks; [onDone] gets the name typed ('' = back to the automatic one).

import type { Dialogs } from '../core/platform';

/** Opens the window through [dialogs] (the page of the map it belongs to); [current] is the name now ('' when automatic); [max] the most characters a name has. */
export function askTabName(dialogs: Dialogs, current: string, max: number, onDone: (name: string) => void): void {
  void dialogs.open({
    title: 'Name this tab',
    build(el, close) {
      const doc = el.ownerDocument;
      el.classList.add('forma-name-tab');
      const input = el.appendChild(doc.createElement('input'));
      input.type = 'text';
      input.value = current;
      input.maxLength = max;
      input.placeholder = 'Leave empty for the automatic name';
      input.style.width = '100%';
      const row = el.appendChild(doc.createElement('div'));
      row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;margin-top:12px';
      const auto = row.appendChild(doc.createElement('button'));
      auto.textContent = 'Automatic';
      auto.dataset.action = 'automatic';
      const save = row.appendChild(doc.createElement('button'));
      save.textContent = 'Save';
      save.dataset.action = 'save';
      save.className = 'mod-cta';
      const done = (name: string): void => { onDone(name); close(); };
      auto.addEventListener('click', () => done(''));
      save.addEventListener('click', () => done(input.value));
      el.addEventListener('keydown', (e) => {
        // Enter that ends an IME composition (Chinese, Japanese…) is not a submit.
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter' && e.target === input) { e.preventDefault(); done(input.value); }
      });
      doc.defaultView?.setTimeout(() => { input.focus(); input.select(); }, 0);
    },
  });
}
