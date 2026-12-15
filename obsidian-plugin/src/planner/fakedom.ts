// A tiny stand-in DOM for list tests under plain Node (no browser, no extra packages): elements, classes,
// styles, focus, simple selectors, and the Obsidian helpers the panel uses (createDiv, toggleClass, setText…).
// Only what panel.ts touches is here.

type Listener = (e: FakeEvent) => void;
interface FakeEvent { type: string; target: FakeEl; stopPropagation(): void; preventDefault(): void }

class FakeStyle {
  [k: string]: unknown;
  private props = new Map<string, string>();
  setProperty(k: string, v: string): void { this.props.set(k, v); }
  getPropertyValue(k: string): string { return this.props.get(k) ?? ''; }
}

class FakeClassList {
  constructor(private el: FakeEl) {}
  private get set(): Set<string> { return this.el._classes; }
  add(...c: string[]): void { c.forEach((x) => this.set.add(x)); }
  remove(...c: string[]): void { c.forEach((x) => this.set.delete(x)); }
  contains(c: string): boolean { return this.set.has(c); }
  toggle(c: string, on?: boolean): void { if (on ?? !this.set.has(c)) this.set.add(c); else this.set.delete(c); }
}

/** One simple compound selector: tag, classes, :not(.class), [attr="v"]. */
function matches(el: FakeEl, sel: string): boolean {
  return sel.split(',').some((part) => {
    let s = part.trim();
    const nots: string[] = [];
    s = s.replace(/:not\(\.([\w-]+)\)/g, (_, c) => { nots.push(c); return ''; });
    const attrs: [string, string][] = [];
    s = s.replace(/\[([\w-]+)="([^"]*)"\]/g, (_, a, v) => { attrs.push([a, v]); return ''; });
    const [tag, ...cls] = s.split('.');
    if (tag && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
    if (cls.some((c) => !el._classes.has(c))) return false;
    if (nots.some((c) => el._classes.has(c))) return false;
    return attrs.every(([a, v]) => el.getAttribute(a) === v);
  });
}

/** The stand-ins for the DOM classes, by tag name, so instanceOf can answer. */
const FAKE_CLASSES: Record<string, unknown> = { input: class {}, textarea: class {} };

export class FakeEl {
  /** Obsidian's Node#instanceOf: the fake elements are none of the real classes. */
  instanceOf(type: unknown): boolean { return type === FAKE_CLASSES[this.tagName.toLowerCase()]; }
  _classes = new Set<string>();
  children: FakeEl[] = [];
  parentElement: FakeEl | null = null;
  style = new FakeStyle();
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  private ownText = '';
  value = '';
  checked = false;
  type = '';
  placeholder = '';
  innerHTML = '';
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 0;
  onclick: ((e: FakeEvent) => void) | null = null;
  onchange: ((e: FakeEvent) => void) | null = null;
  onkeydown: ((e: FakeEvent) => void) | null = null;
  onfocus: ((e: FakeEvent) => void) | null = null;
  onblur: ((e: FakeEvent) => void) | null = null;
  private listeners = new Map<string, Listener[]>();
  classList = new FakeClassList(this);
  constructor(readonly tagName: string, private doc: FakeDocument) {}

  get className(): string { return [...this._classes].join(' '); }
  get textContent(): string { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  set textContent(t: string) { this.children.forEach((c) => (c.parentElement = null)); this.children = []; this.ownText = t; }
  get firstChild(): FakeEl | null { return this.children[0] ?? null; }

  setAttribute(k: string, v: string): void { this.attrs.set(k, v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v; }
  getAttribute(k: string): string | null {
    if (k.startsWith('data-')) return this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] ?? null;
    return this.attrs.get(k) ?? null;
  }
  appendChild(c: FakeEl): FakeEl { c.remove(); c.parentElement = this; this.children.push(c); return c; }
  insertBefore(c: FakeEl, ref: FakeEl | null): FakeEl {
    c.remove();
    const i = ref ? this.children.indexOf(ref) : -1;
    c.parentElement = this;
    if (i < 0) this.children.push(c); else this.children.splice(i, 0, c);
    return c;
  }
  remove(): void { const p = this.parentElement; if (!p) return; p.children = p.children.filter((x) => x !== this); this.parentElement = null; }
  contains(o: unknown): boolean { for (let e = o as FakeEl | null; e; e = e.parentElement) if (e === this) return true; return false; }
  get isConnected(): boolean { return this.doc.body.contains(this); }
  closest<T = FakeEl>(sel: string): T | null { for (let e: FakeEl | null = this; e; e = e.parentElement) if (matches(e, sel)) return e as unknown as T; return null; }
  querySelectorAll<T = FakeEl>(sel: string): T[] {
    const out: FakeEl[] = [];
    const walk = (e: FakeEl) => e.children.forEach((c) => { if (matches(c, sel)) out.push(c); walk(c); });
    walk(this);
    return out as unknown as T[];
  }
  querySelector<T = FakeEl>(sel: string): T | null { return (this.querySelectorAll<T>(sel)[0] ?? null); }
  addEventListener(t: string, f: Listener): void { this.listeners.set(t, [...(this.listeners.get(t) ?? []), f]); }
  removeEventListener(t: string, f: Listener): void { this.listeners.set(t, (this.listeners.get(t) ?? []).filter((x) => x !== f)); }
  private fire(type: string): void {
    const e: FakeEvent = { type, target: this, stopPropagation() {}, preventDefault() {} };
    (this.listeners.get(type) ?? []).forEach((f) => f(e));
    const on = (this as unknown as Record<string, unknown>)[`on${type}`];
    if (typeof on === 'function') on.call(this, e);
  }
  focus(): void { if (this.doc.activeElement === this) return; this.doc.activeElement?.blur(); this.doc.activeElement = this; this.fire('focus'); }
  blur(): void { if (this.doc.activeElement !== this) return; this.doc.activeElement = this.doc.body; this.fire('blur'); }
  click(): void { if (this.type === 'checkbox') this.checked = !this.checked; this.fire('click'); }
  /** Typing finished: the browser's change event. */
  change(): void { this.fire('change'); }
  getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; }
  scrollTo(): void {}
  insertAdjacentHTML(_: string, html: string): void { this.innerHTML += html; }

  // Obsidian's helpers
  createEl(tag: string, o: { cls?: string; text?: string; type?: string; value?: string; attr?: Record<string, string> } = {}): FakeEl {
    const e = this.doc.createElement(tag);
    if (o.cls) e.addClass(...o.cls.split(' '));
    if (o.text) e.setText(o.text);
    if (o.type) e.type = o.type;
    if (o.value !== undefined) e.value = o.value;
    for (const [k, v] of Object.entries(o.attr ?? {})) { e.setAttribute(k, v); if (k === 'placeholder') e.placeholder = v; }
    return this.appendChild(e);
  }
  createDiv(o: Parameters<FakeEl['createEl']>[1] = {}): FakeEl { return this.createEl('div', o); }
  createSpan(o: Parameters<FakeEl['createEl']>[1] = {}): FakeEl { return this.createEl('span', o); }
  empty(): void { this.textContent = ''; }
  addClass(...c: string[]): void { this.classList.add(...c); }
  removeClass(...c: string[]): void { this.classList.remove(...c); }
  toggleClass(c: string, on: boolean): void { this.classList.toggle(c, on); }
  hasClass(c: string): boolean { return this._classes.has(c); }
  setText(t: string): void { this.textContent = t; }
  appendText(t: string): void { this.ownText += t; }
  toggle(show: boolean): void { this.style.display = show ? '' : 'none'; }
}

export class FakeDocument {
  body: FakeEl;
  /** Read by libraries when they load (ProseMirror looks at its style to tell browsers apart). */
  documentElement: FakeEl;
  activeElement: FakeEl | null;
  constructor() { this.body = new FakeEl('body', this); this.documentElement = new FakeEl('html', this); this.activeElement = this.body; }
  createElement(tag: string): FakeEl { return new FakeEl(tag, this); }
  querySelector(sel: string): FakeEl | null { return this.body.querySelector(sel); }
}

const timers: (() => void)[] = [];
/** Run the timeouts set so far (as the browser would once the current event is done). */
export function flushTimers(): void { while (timers.length) timers.shift()!(); }

/** Put a fresh fake DOM in the globals panel.ts uses; returns it and a panel box attached to its body. */
export function installFakeDom(): { doc: FakeDocument; box: HTMLElement } {
  const doc = new FakeDocument();
  const g = globalThis as Record<string, unknown>;
  g.document = doc;
  g.activeDocument = doc;
  g.HTMLInputElement = FAKE_CLASSES.input; g.HTMLTextAreaElement = FAKE_CLASSES.textarea;
  for (const k of ['HTMLElement', 'Element']) g[k] ??= class {};
  g.window = { requestAnimationFrame: (f: () => void) => { f(); return 0; }, setTimeout: (f: () => void) => { timers.push(f); return timers.length; }, clearTimeout: () => {} };
  g.getComputedStyle = () => ({ display: 'block' });
  g.createDiv = (o: Parameters<FakeEl['createEl']>[1]) => { const e = doc.createElement('div'); if (o?.cls) e.addClass(...o.cls.split(' ')); return e; };
  return { doc, box: doc.body.createDiv({ cls: 'pl-list' }) as unknown as HTMLElement };
}
