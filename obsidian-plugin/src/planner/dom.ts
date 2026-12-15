// Obsidian adds small helpers to every HTML element (createDiv, toggleClass, setText…) and the Daywheel uses them.
// Outside Obsidian (the phone smoke tests, a standalone app) installDomHelpers() adds the same ones. Inside Obsidian
// it changes nothing: helpers that already exist are kept.

type Opts = { cls?: string | string[]; text?: string; type?: string; value?: string; attr?: Record<string, string | number | boolean | null> };

function make(tag: string, o: Opts = {}): HTMLElement {
  const e = document.createElement(tag);
  if (o.cls) e.className = Array.isArray(o.cls) ? o.cls.join(' ') : o.cls;
  if (o.text) e.textContent = o.text;
  if (o.type) (e as HTMLInputElement).type = o.type;
  if (o.value) (e as HTMLInputElement).value = o.value;
  for (const [k, v] of Object.entries(o.attr ?? {})) if (v !== null && v !== false) e.setAttribute(k, String(v));
  return e;
}

const helpers: Record<string, (this: HTMLElement, ...a: never[]) => unknown> = {
  createEl(this: HTMLElement, tag: string, o?: Opts) { return this.appendChild(make(tag, o)); },
  createDiv(this: HTMLElement, o?: Opts) { return this.appendChild(make('div', o)); },
  createSpan(this: HTMLElement, o?: Opts) { return this.appendChild(make('span', o)); },
  empty(this: HTMLElement) { this.textContent = ''; },
  setText(this: HTMLElement, t: string) { this.textContent = t; },
  appendText(this: HTMLElement, t: string) { this.append(t); },
  addClass(this: HTMLElement, ...c: string[]) { this.classList.add(...c); },
  removeClass(this: HTMLElement, ...c: string[]) { this.classList.remove(...c); },
  toggleClass(this: HTMLElement, c: string, on: boolean) { this.classList.toggle(c, on); },
  hasClass(this: HTMLElement, c: string) { return this.classList.contains(c); },
  setAttr(this: HTMLElement, k: string, v: string | number | boolean | null) { if (v === null) this.removeAttribute(k); else this.setAttribute(k, String(v)); },
  hide(this: HTMLElement) { this.style.display = 'none'; },
  show(this: HTMLElement) { this.style.display = ''; },
  toggle(this: HTMLElement, show: boolean) { this.style.display = show ? '' : 'none'; },
};

/** Adds Obsidian's element helpers (and the global createDiv) where they are missing. */
export function installDomHelpers(): void {
  const P = HTMLElement.prototype as unknown as Record<string, unknown>;
  for (const [k, f] of Object.entries(helpers)) if (!(k in P)) P[k] = f;
  const w = window as unknown as Record<string, unknown>;
  if (!('createDiv' in w)) w.createDiv = (o?: Opts) => make('div', o);
  // The page and window of the one that has the user (Obsidian: the pop-out window being used), and Node#instanceOf.
  if (!('activeDocument' in w)) w.activeDocument = document; // eslint-disable-line obsidianmd/prefer-active-doc -- this installs it
  if (!('activeWindow' in w)) w.activeWindow = window;
  const N = Node.prototype as unknown as Record<string, unknown>;
  if (!('instanceOf' in N)) N.instanceOf = function (this: Node, type: abstract new () => unknown) { return this instanceof type; };
}
