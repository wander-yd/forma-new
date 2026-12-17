// The web version's own menu (the map screen's menus are lists of MenuItem, src/core/platform.ts): a plain page list with
// sub menus, icons, ticks and separators. Mouse: opens where the right click was, a sub menu opens when the mouse rests on
// its line. Touch: a line with a sub menu opens it on a tap; every line is at least 44 px high. Esc, a press outside, or a
// choice closes it. Nothing here knows the map.

import type { MenuItem, MenuPoint } from '../src/core/platform';
import { setIcon } from './icons';
import { hintText } from '../src/hinttext';

interface Open { el: HTMLElement; /** The line of the menu below it that this sub menu opened from. */ from: HTMLElement | null }

/** Shows [items] at [at] (or where mouse event [at] happened) in [doc]; [hidden] runs once, when the whole menu has closed. Returns a way to close it. */
export function showMenu(doc: Document, items: MenuItem[], at: MenuPoint | MouseEvent, hidden?: () => void): () => void {
  const point: MenuPoint = 'clientX' in at ? { x: at.clientX, y: at.clientY } : at;
  const open: Open[] = [];
  let closed = false;

  const close = (): void => {
    if (closed) return;
    closed = true;
    for (const o of open.splice(0)) o.el.remove();
    doc.removeEventListener('pointerdown', outside, true);
    doc.removeEventListener('keydown', key, true);
    doc.defaultView?.removeEventListener('blur', close);
    hidden?.();
  };
  const outside = (e: Event): void => { if (!open.some((o) => o.el.contains(e.target as Node))) close(); };
  const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };

  /** Closes the sub menus from [depth] on. */
  const trim = (depth: number): void => { for (const o of open.splice(depth)) o.el.remove(); };

  const build = (list: MenuItem[], depth: number, anchorRow: HTMLElement | null): void => {
    const anchor = anchorRow?.getBoundingClientRect() ?? null;
    trim(depth);
    const el = doc.createElement('div');
    el.className = 'fw-menu';
    el.setAttribute('role', 'menu');
    for (const it of list) {
      if (it.separator) { const hr = doc.createElement('div'); hr.className = 'fw-menu-sep'; el.appendChild(hr); continue; }
      const row = doc.createElement('div');
      row.className = 'fw-menu-item' + (it.disabled ? ' is-disabled' : '');
      row.setAttribute('role', 'menuitem');
      const icon = doc.createElement('span');
      icon.className = 'fw-menu-icon';
      if (it.checked) setIcon(icon, 'check'); else if (it.icon) setIcon(icon, it.icon);
      const title = doc.createElement('span');
      title.className = 'fw-menu-title';
      title.textContent = it.title ?? '';
      row.append(icon, title);
      if (it.hint) { const key = doc.createElement('span'); key.className = 'fw-menu-key'; key.textContent = hintText(it.hint); row.appendChild(key); }
      const sub = it.items?.length ? it.items : null;
      if (sub) { const more = doc.createElement('span'); more.className = 'fw-menu-more'; setIcon(more, 'chevron-right'); row.appendChild(more); }
      if (!it.disabled) {
        const openSub = (): void => {
          if (!sub) trim(depth + 1);
          else if (open[depth + 1]?.from !== row) build(sub, depth + 1, row); // (already open from this line: left alone, a click must not rebuild it under the pointer)
        };
        row.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') openSub(); });
        row.addEventListener('click', (e) => {
          e.stopPropagation();
          if (sub) { openSub(); return; }
          const run = it.onClick;
          close();
          run?.();
        });
      }
      el.appendChild(row);
    }
    doc.body.appendChild(el);
    open.push({ el, from: anchorRow });
    // Place it: below-right of the point (or beside the line it came from), kept on screen.
    const w = doc.defaultView?.innerWidth ?? 1000, h = doc.defaultView?.innerHeight ?? 800;
    const r = el.getBoundingClientRect();
    let x = anchor ? anchor.right - 4 : point.x;
    let y = anchor ? anchor.top - 4 : point.y;
    if (x + r.width > w - 4) x = anchor ? Math.max(4, anchor.left - r.width + 4) : Math.max(4, w - r.width - 4);
    if (y + r.height > h - 4) y = Math.max(4, h - r.height - 4);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.maxHeight = `${h - 8}px`;
  };

  build(items, 0, null);
  doc.addEventListener('pointerdown', outside, true);
  doc.addEventListener('keydown', key, true);
  doc.defaultView?.addEventListener('blur', close);
  return close;
}
