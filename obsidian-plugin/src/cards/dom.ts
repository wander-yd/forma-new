// The small DOM helpers that cards, the in-place board and the Sprint box draw with. Plain DOM: no view, no Obsidian.

/** A div with class [cls] and text [label], added to [parent]. */
export function part(parent: HTMLElement, cls: string, label = ''): HTMLElement {
  const el = parent.ownerDocument.createElement('div');
  el.className = cls;
  el.textContent = label;
  return parent.appendChild(el);
}

/** A button that runs [action] on a click. */
export function button(parent: HTMLElement, label: string, action: () => void): HTMLButtonElement {
  const el = parent.ownerDocument.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', action);
  return parent.appendChild(el);
}

/** Keeps pointer, wheel, menu, paste and drop events inside [el], away from the map under it. */
export function isolate(el: HTMLElement): void {
  for (const name of ['pointerdown', 'pointerup', 'pointercancel', 'pointermove', 'wheel', 'contextmenu', 'paste']) {
    el.addEventListener(name, e => e.stopPropagation());
  }
  for (const name of ['dragover', 'drop']) {
    el.addEventListener(name, e => { e.stopPropagation(); e.preventDefault(); });
  }
}

// The in-place board's own helpers: every class starts with fk-, and a click on a board button stays on the board
// (the map under it never sees it).

/** A div with class fk-[cls] (and more classes after a space), with [text] when given. */
export function fk(parent: HTMLElement, cls: string, text?: string): HTMLElement {
  const el = parent.ownerDocument.createElement('div');
  el.className = 'fk-' + cls;
  if (text !== undefined) el.textContent = text;
  parent.appendChild(el);
  return el;
}

/** A board button: runs [click] and keeps the click from the map. */
export function fkButton(parent: HTMLElement, title: string, click: () => void): HTMLButtonElement {
  const b = parent.ownerDocument.createElement('button');
  b.type = 'button';
  b.textContent = title;
  b.onclick = e => { e.stopPropagation(); click(); };
  parent.appendChild(b);
  return b;
}
