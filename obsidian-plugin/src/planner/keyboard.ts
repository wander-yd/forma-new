// The soft keyboard for one Daywheel view: the only place that listens for it.
// Obsidian mobile (Capacitor) tells us when the keyboard opens and closes, Android Back included:
//   - keyboardWillShow: the view gets the `is-kb` typing layout (CSS gives the room under the last rows);
//   - keyboardDidShow: the row being typed in is scrolled into the list's visible part;
//   - while up: again each time the view or list changes size (Obsidian may shrink its box only after DidShow:
//     0.2.44 scrolled once, too early, and the Next Day field ended up under the keyboard) or another row is taken;
//   - keyboardWillHide: the layout goes back and the row is let go (blur), so "focused" always means "keyboard up".
// Without Capacitor's keyboard events (an older app) a phone falls back to focus: a row taken = up, let go = down.
// On desktop there is no soft keyboard: nothing is listened for.
// The bottom bar's room: how far Obsidian's bottom bar reaches up into the view, measured (`barRoom`)
// and set as `--pl-bar-room` on the view; CSS pads the view's bottom by it. 0 when the bar sits below the view.

/** How many px of the view's bottom the bar covers: 0 when there is no bar, it is hidden, or it sits below the view. */
export function barRoom(viewBottom: number, bar: { top: number; bottom: number } | null): number {
  if (!bar || bar.bottom <= bar.top) return 0;
  return Math.max(0, Math.round(viewBottom - bar.top));
}

/** What the keyboard needs from the view. */
export interface KeyboardHost {
  /** The view's root (gets `is-kb`). */
  readonly root: HTMLElement;
  /** The scrolling list the rows are in. */
  readonly list: HTMLElement;
  /** Register a clean-up for when the view closes. */
  register(f: () => unknown): void;
}

type Handle = { remove: () => unknown };
type CapKeyboard = { addListener?: (e: string, f: () => void) => Handle | Promise<Handle> };

/** Capacitor's keyboard plugin, if this app has it. */
export function capacitorKeyboard(): CapKeyboard | null {
  const cap = (window as unknown as { Capacitor?: { Plugins?: { Keyboard?: CapKeyboard } } }).Capacitor;
  const kbd = cap?.Plugins?.Keyboard;
  return kbd?.addListener ? kbd : null;
}

export class DaywheelKeyboard {
  /** The soft keyboard is up for a row of this view. */
  up = false;
  /** Where the events come from (for the debug readout). */
  source: 'capacitor' | 'focus' | 'none' = 'none';
  /** The last measured bar room in px (for the debug readout). */
  room = 0;

  constructor(private host: KeyboardHost) {}

  /** Start listening: Capacitor's events, else focus on a phone, else nothing. */
  start(mobile: boolean): void {
    this.follow();
    if (mobile) {
      this.measure();
      window.requestAnimationFrame(() => this.measure()); // once laid out
      const onResize = () => this.measure();
      window.addEventListener('resize', onResize);
      this.host.register(() => window.removeEventListener('resize', onResize));
    }
    const kbd = capacitorKeyboard();
    if (kbd) {
      const on = (e: string, f: () => void) => this.hear(kbd, e, f);
      on('keyboardWillShow', () => this.show());
      on('keyboardDidShow', () => { this.show(); this.reveal(); }); // show again: focus may land after WillShow
      on('keyboardWillHide', () => this.hide());
      on('keyboardDidHide', () => this.measure()); // the bar is back: measure where it sits now
      return;
    }
    if (!mobile) return;
    this.source = 'focus';
    const root = this.host.root;
    const onIn = () => { if (this.typing()) { this.show(); window.requestAnimationFrame(() => this.reveal()); } };
    const onOut = () => window.requestAnimationFrame(() => { if (!this.typing()) { this.hide(); this.measure(); } }); // moving to the next row is not a hide
    root.addEventListener('focusin', onIn);
    root.addEventListener('focusout', onOut);
    this.host.register(() => { root.removeEventListener('focusin', onIn); root.removeEventListener('focusout', onOut); });
  }

  /** In a box of a Forma space: the map brings the row being typed in above the keyboard. Only Back is ours: the row is let go. */
  startInMap(): void {
    const kbd = capacitorKeyboard();
    if (kbd) this.hear(kbd, 'keyboardWillHide', () => this.hide());
  }

  private hear(kbd: CapKeyboard, e: string, f: () => void): void {
    this.source = 'capacitor';
    try {
      void Promise.resolve(kbd.addListener!(e, f)).then((h) => this.host.register(() => void h?.remove?.())).catch(() => undefined);
    } catch { /* no keyboard plugin after all */ }
  }

  /** While up: keep the row being typed in visible when the view or list changes size, or another row is taken. */
  private follow(): void {
    const { root, list } = this.host;
    const again = () => { if (this.up) window.requestAnimationFrame(() => this.reveal()); };
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(again);
      ro.observe(root);
      ro.observe(list);
      this.host.register(() => ro.disconnect());
    }
    root.addEventListener('focusin', again);
    this.host.register(() => root.removeEventListener('focusin', again));
  }

  /** Measure how far the bottom bar covers the view and give CSS that room. Skipped while typing (the bar is hidden then). */
  measure(): void {
    if (this.up) return;
    const root = this.host.root;
    const bar = activeDocument.querySelector<HTMLElement>('.mobile-navbar');
    const shown = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect() : null;
    this.room = barRoom(root.getBoundingClientRect().bottom, shown);
    root.style.setProperty('--pl-bar-room', `${this.room}px`);
  }

  /** The text field of this view being typed in, if any. */
  typing(): HTMLInputElement | null {
    const a = activeDocument.activeElement;
    return a?.instanceOf(HTMLInputElement) && a.type === 'text' && this.host.root.contains(a) ? a : null;
  }

  /** Keyboard opening for one of our rows: the typing layout. */
  show(): void {
    if (this.up || !this.typing()) return; // the keyboard is for something else (another pane, a modal)
    this.up = true;
    this.host.root.classList.add('is-kb');
  }

  /** Keyboard fully up: scroll only the list, once, so the row being typed in is inside its visible part. */
  reveal(): void {
    const input = this.typing();
    if (!this.up || !input) return;
    const L = this.host.list, lr = L.getBoundingClientRect(), ir = input.getBoundingClientRect();
    const vv = window.visualViewport;
    const bottom = Math.min(lr.bottom, vv ? vv.offsetTop + vv.height : lr.bottom); // in case the keyboard covers the list's end
    if (ir.top < lr.top) L.scrollTop -= lr.top - ir.top + 4;
    else if (ir.bottom > bottom) L.scrollTop += ir.bottom - bottom + 4;
  }

  /** Keyboard closing (Back too): the layout goes back and the row is let go (its text is saved on blur). */
  hide(): void {
    this.up = false;
    this.host.root.classList.remove('is-kb');
    this.typing()?.blur();
  }
}
