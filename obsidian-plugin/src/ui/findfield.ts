// The text box a search inside a drawing is typed in (a Sprint box, docs/design/search.md, "Inside a Sprint box"). The drawing shows a line
// with the words; this text box floats over that line, outside the SVG, so a redraw after each letter replaces the line and
// never the text box: the focus, the caret and a word being composed (Chinese, Japanese) stay.

export interface FindFieldOptions {
  container: HTMLElement;
  /** The line it covers, found again after every draw. Null while it is not drawn: the text box is not seen then. */
  anchor(): HTMLElement | null;
  value: string;
  label: string;
  /** The words changed (not while a word is being composed). */
  change(text: string): void;
  /** Escape: the search is over. */
  cancel(): void;
  /** The text box is gone (a press elsewhere, Enter, or close()); the words stay as they are. */
  closed(): void;
}

export interface FindField {
  /** Put over its line again: after a draw, and when the map moves. */
  place(): void;
  close(): void;
}

/** The smallest the text box is drawn at, when the map is zoomed out: it can still be read and pressed. */
const MIN_SCALE = 0.85;
/** Kept from the map under it: its keys, presses and clipboard are the text box's. */
const KEPT = ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'paste', 'copy', 'cut', 'drop'];

export function openFindField(o: FindFieldOptions): FindField {
  const doc = o.container.ownerDocument;
  const wrap = doc.createElement('div');
  wrap.className = 'fsb-findinput';
  const input = doc.createElement('input');
  input.type = 'text';
  input.value = o.value;
  input.placeholder = o.label;
  input.setAttribute('aria-label', o.label);
  input.setAttribute('enterkeyhint', 'search');
  wrap.appendChild(input);
  // (Ctrl/Cmd+F goes on to the map: it opens the search of the whole space.)
  const search = (e: Event): boolean => e.type === 'keydown' && ((e as KeyboardEvent).ctrlKey || (e as KeyboardEvent).metaKey) && (e as KeyboardEvent).code === 'KeyF';
  for (const type of KEPT) wrap.addEventListener(type, (e) => { if (!search(e)) e.stopPropagation(); });
  let open = true, composing = false;
  const close = (): void => {
    if (!open) return;
    open = false;
    wrap.remove();
    o.closed();
  };
  const giveBack = (): void => { close(); o.container.focus({ preventScroll: true }); };
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; o.change(input.value); });
  input.addEventListener('input', () => { if (!composing) o.change(input.value); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || composing) return; // Enter and Escape are the input method's then
    if (e.key === 'Escape') { e.preventDefault(); o.cancel(); }
    else if (e.key === 'Enter') { e.preventDefault(); giveBack(); }
  });
  const place = (): void => {
    if (!open) return;
    const anchor = o.anchor(), base = o.container.getBoundingClientRect();
    const at = anchor?.isConnected && anchor.offsetWidth > 0 ? anchor.getBoundingClientRect() : null;
    // Its line is not in sight (the map was moved away): nothing to see, and no press lands on it.
    const seen = !!at && at.right > base.left && at.left < base.right && at.bottom > base.top && at.top < base.bottom;
    wrap.style.opacity = seen ? '1' : '0';
    wrap.style.pointerEvents = seen ? '' : 'none';
    if (!anchor || !at || !seen) return;
    Object.assign(wrap.style, {
      left: at.left - base.left + 'px', top: at.top - base.top + 'px',
      width: anchor.offsetWidth + 'px', height: anchor.offsetHeight + 'px',
      transform: 'scale(' + Math.max(MIN_SCALE, at.width / anchor.offsetWidth) + ')',
    } as Partial<CSSStyleDeclaration>);
  };
  o.container.appendChild(wrap);
  place();
  // Now, inside the press that asked for it: a phone opens its keyboard only then.
  input.focus({ preventScroll: true });
  input.setSelectionRange(input.value.length, input.value.length);
  return { place, close };
}
