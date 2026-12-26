// What lies over a Pitch (src/pitch/screen.ts): where the step is in the space at the top left, ✕ at the top right, and
// ‹ 4 / 6 › under the step, and beside them the button that brings the items out one by one. On a phone the path is pressed to go to the level above. Only the elements: what a press does
// is the caller's.

export interface PitchBarEnds {
  back(): void;
  next(): void;
  up(): void;
  end(): void;
  /** The button of one by one was pressed. */
  one(): void;
  icon(el: HTMLElement, name: string): void;
}

export class PitchBar {
  private readonly path: HTMLElement;
  private readonly count: HTMLElement;
  private readonly back: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly single: HTMLButtonElement;

  constructor(private readonly doc: Document, over: HTMLElement, ends: PitchBarEnds, phone = false) {
    const add = (parent: HTMLElement, name: string): HTMLElement => {
      const el = parent.appendChild(doc.createElement('div'));
      el.className = name;
      return el;
    };
    const button = (parent: HTMLElement, name: string, label: string, run: () => void): HTMLButtonElement => {
      const b = parent.appendChild(doc.createElement('button'));
      b.type = 'button';
      b.tabIndex = -1; // (the keys are the Pitch's: Space on a button would press it too)
      b.className = name;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', run);
      return b;
    };
    this.path = add(over, 'forma-pitch-path');
    if (phone) {
      this.path.setAttribute('role', 'button');
      this.path.setAttribute('aria-label', 'Up a level');
      this.path.addEventListener('click', () => ends.up());
    }
    ends.icon(button(over, 'forma-pitch-end', 'End (Esc)', () => ends.end()), 'x');
    const bar = add(over, 'forma-pitch-bar');
    this.back = button(bar, 'forma-pitch-back', 'Back (←)', () => ends.back());
    this.count = add(bar, 'forma-pitch-count');
    this.count.setAttribute('aria-live', 'polite');
    this.next = button(bar, 'forma-pitch-next', 'Next (→)', () => ends.next());
    this.single = button(bar, 'forma-pitch-one', 'One by one', () => ends.one());
    ends.icon(this.single, 'list-plus');
    this.back.textContent = '‹';
    this.next.textContent = '›';
  }

  /**
   * Step [i] (from 0) of [n], and the names from where the Pitch began down to it. [one]: the items come one by one;
   * [more]: some of this step are still to come.
   */
  show(path: readonly string[], i: number, n: number, one: boolean, more: boolean): void {
    this.single.setAttribute('aria-pressed', `${one}`);
    this.path.replaceChildren(...path.flatMap((name, k) => {
      const el = this.doc.createElement(k === path.length - 1 ? 'b' : 'span');
      el.textContent = name;
      return k === 0 ? [el] : [' › ', el];
    }));
    this.count.textContent = `${i + 1} / ${n}`;
    // (Not `disabled`: a press on the last ›, asked for often, would fall through to nothing and lose the focus.)
    this.back.classList.toggle('is-off', i === 0);
    this.next.classList.toggle('is-off', i === n - 1 && !more);
  }
}
