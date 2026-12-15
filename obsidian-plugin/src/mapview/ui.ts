// Small DOM pieces the map view's bars, menus and chips are made of: a rounded floating pill and an icon
// button. Pure helpers with no view state.

import type { IconFn } from '../core/platform';

/** Touches on our buttons must not pan the map or count as map taps. */
export function stopMapEvents(el: HTMLElement): void {
  for (const t of ['pointerdown', 'pointerup', 'pointermove']) {
    el.addEventListener(t, (e) => e.stopPropagation());
  }
}

/**
 * A 48×44 icon button; [run] on click. Pressing it does not take focus (the title editor stays open), unless [keepEditor]
 * is false: a button that is not there while typing needs no such rule (and WebKit sends no click for a tap on a
 * button whose pointerdown is cancelled).
 */
export function iconButton(setIcon: IconFn, icon: string, label: string, run: () => void, keepEditor = true): HTMLButtonElement {
  const b = document.createElement('button');
  setIcon(b, icon);
  b.setAttribute('aria-label', label);
  Object.assign(b.style, {
    width: '48px', height: '44px', padding: '0', boxShadow: 'none',
    background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as Partial<CSSStyleDeclaration>);
  // The default pointerdown would blur the title editor before the click.
  if (keepEditor) b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.addEventListener('click', () => run());
  return b;
}

/** A rounded bar floating over the map, added to [parent]; map gestures don't see presses on it. */
export function pill(parent: HTMLElement, extra: Partial<CSSStyleDeclaration>): HTMLDivElement {
  const d = document.createElement('div');
  Object.assign(d.style, {
    position: 'absolute', display: 'flex', alignItems: 'center', gap: '2px',
    padding: '4px 8px', borderRadius: '999px', zIndex: '5',
    background: 'var(--forma-background-secondary)', boxShadow: '0 2px 10px rgba(0,0,0,0.25)',
    ...extra,
  } as Partial<CSSStyleDeclaration>);
  stopMapEvents(d);
  parent.appendChild(d);
  return d;
}
