// Typing on the map (src/space/editing.ts) with a stand-in for the view and its page: one edit at a time, what closing
// one writes (and as how many undo steps), the new note of a double tap, the typing bar's hand-over, the keys Obsidian
// hands on, and the rules of the module (edits start and end there; it has no timer and no Obsidian). The note editor
// itself (desktop notes) needs a real page: smoke/map.mjs covers it. Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Box, layoutTree } from '../layout';
import { addChild } from '../edit';
import { NOTE_FLAG, isNoteBox, noteOf, noteText, textToNote } from '../note';
import { detachedOf, findTopic, type XmindDoc } from '../xmind';
import { ViewHost } from '../viewhost';
import { Editing, EditingSurface } from './editing';
import { Viewport } from './viewport';

// ---------------------------------------------------------------- a stand-in page
// Only what a text box needs: a value, a selection, listeners (dropped with their signal) and its place in the view.

type Listener = (e: Record<string, unknown>) => void;

class El {
  readonly style: Record<string, string> = {};
  readonly children: El[] = [];
  parent: El | null = null;
  value = '';
  className = '';
  private text = '';
  get textContent(): string { return this.text; }
  /** As in a page, setting the text takes the children away. */
  set textContent(v: string) { this.text = v; this.children.length = 0; }
  dataset: Record<string, string> = {};
  selectionDirection = 'forward';
  selectionStart = 0;
  selectionEnd = 0;
  inputMode = '';
  focused = 0;
  private readonly listeners = new Map<string, Set<Listener>>();
  constructor(readonly tagName: string, readonly ownerDocument: Page) {}
  addEventListener(type: string, f: Listener, o?: { signal?: AbortSignal }): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    this.listeners.set(type, set);
    set.add(f);
    o?.signal?.addEventListener('abort', () => set.delete(f));
  }
  /** Sends an event; returns whether its default was prevented. */
  send(type: string, e: Record<string, unknown> = {}): boolean {
    let prevented = false;
    const event = { type, preventDefault: () => { prevented = true; }, stopPropagation: () => {}, ...e };
    for (const f of [...(this.listeners.get(type) ?? [])]) f(event);
    return prevented;
  }
  appendChild(c: El): El { c.remove(); c.parent = this; this.children.push(c); return c; }
  remove(): void {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  setAttribute(): void {}
  focus(): void { this.focused++; this.ownerDocument.activeElement = this; }
  select(): void { this.selectionStart = 0; this.selectionEnd = this.value.length; }
  setSelectionRange(a: number, b: number): void { this.selectionStart = a; this.selectionEnd = b; }
  setRangeText(text: string, a: number, b: number): void {
    this.value = this.value.slice(0, a) + text + this.value.slice(b);
    this.selectionStart = this.selectionEnd = a + text.length;
  }
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } { return { left: 10, top: 20, width: 800, height: 600 }; }
  /** Types [text] in place of the whole value, as the browser would (an input event). */
  type(text: string, event: Record<string, unknown> = {}): void { this.value = text; this.selectionStart = this.selectionEnd = text.length; this.send('input', event); }
  /** The value now (a call, so that an earlier check does not narrow its type). */
  read(): string { return this.value; }
  key(key: string, e: Record<string, unknown> = {}): boolean { return this.send('keydown', { key, code: key.length === 1 ? `Key${key.toUpperCase()}` : key, ...e }); }
}

class Page {
  activeElement: El | null = null;
  made: El[] = [];
  createElement(tag: string): El { const e = new El(tag.toUpperCase(), this); this.made.push(e); return e; }
  // What the caret's place on screen is measured with (space/caret.ts): a text and a range in it.
  createTextNode(data: string): { data: string; appendData(d: string): void; remove(): void } { const t = { data, appendData: (d: string) => { t.data += d; }, remove: () => {} }; return t; }
  createRange(): { setStart(): void; collapse(): void; getBoundingClientRect(): { left: number; top: number; width: number; height: number; bottom: number } } {
    return { setStart: () => {}, collapse: () => {}, getBoundingClientRect: () => ({ left: 30, top: 40, width: 0, height: 16, bottom: 56 }) };
  }
  /** No rich text commands here: the caller falls back to setting the value. */
  execCommand(): boolean { return false; }
}

// ---------------------------------------------------------------- a stand-in view

const makeDoc = (): XmindDoc => {
  const note = textToNote('First line\nsecond');
  note.id = 'n';
  note.position = { x: 100, y: 300 };
  return {
    entries: {},
    sheets: [{ id: 'sheet', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B', labels: ['waiting', 'later'] }], detached: [note] } } }],
  };
};

function make(opts: { mobile?: boolean; keyboard?: boolean; pastePictures?: EditingSurface['pastePictures'] } = {}) {
  const log: string[] = [];
  // The app's page, where text boxes are made, and the page the view is shown in (another one in a pop-out window).
  const page = new Page();
  const shownIn = new Page();
  const container = new El('DIV', shownIn);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  let boxes: Box[] = [];
  const plain = (text: string) => ({ w: 120, h: 20 * text.split('\n').length + 10, lines: text.split('\n') });
  const layout = (root: Parameters<EditingSurface['layout']>[0]): Box[] => layoutTree(root, (text) => ({ w: 60, h: 20, lines: [text] }), plain);
  let editing: Editing | null = null;
  // The view's redraw: lays the map out as saved (this stand-in does not show the typed text) and, like the view's
  // applyTransform, puts the open editor back over its Node.
  const draw = (): void => { boxes = layout(host.doc!.sheets[0].rootTopic); log.push('render'); editing?.place(); };
  const host = new ViewHost({
    cancelReveal: () => {},
    render: () => draw(),
    save: () => { log.push('save'); },
    edit: (id) => { const b = boxes.find((x) => x.id === id); if (b) editing!.start(b); },
    insertInEditor: (id, text) => editing!.insert(id, text),
    plainNote: plain,
    notice: () => {},
  });
  const doc = makeDoc();
  host.open(doc);
  boxes = layout(doc.sheets[0].rootTopic);
  const surface: EditingSurface = {
    host,
    lineMenu: () => undefined,
    otherLineIds: () => new Set<string>(),
    showPicture: () => {},
    showDiagram: () => {},
    takeOutNote: () => {},
    placePicture: () => {},
    topInset: () => 0,
    viewport,
    container: container as unknown as HTMLElement,
    page: page as unknown as Document,
    svg: () => { throw new Error('no drawing in this test'); },
    // The text box is what a phone types a title in (and a desktop a picture Node's): a desktop types other titles in the
    // note editor (A2), which needs a real page (smoke/title-editor.mjs). So these tests run as a phone by default; with
    // no on-screen keyboard (keyboard: false) its text box keeps the desktop's keys.
    mobile: () => opts.mobile ?? true,
    typeInPage: (id) => { log.push(`page ${id}`); },
    boxes: () => boxes,
    layout,
    plainNote: plain,
    render: () => draw(),
    typedKeepsSize: () => false, // (the note editor needs a real page: smoke/map.mjs checks it)
    updateChrome: () => {},
    revealSoon: (reason) => { log.push(`reveal ${reason}`); },
    cancelReveal: () => { log.push('cancelReveal'); },
    keyboardOpen: () => !!opts.keyboard,
    openLink: () => {},
    ownFile: () => null,
    links: {} as EditingSurface['links'],
    pastePictures: opts.pastePictures ?? (async () => []),
    pictures: {} as EditingSurface['pictures'],
    otherTags: () => Promise.resolve([]),
    unpin: () => {},
  };
  const made = (editing = new Editing(surface));
  // An undo puts other sheets in the document: the root is looked up each time.
  const root = () => host.doc!.sheets[0].rootTopic;
  return {
    editing: made, host, doc, log, page, shownIn, container, viewport,
    get root() { return root(); },
    /** What is being typed in now (a call, for the same reason as El.read). */
    preview: () => made.preview,
    box: (id: string): Box => { const b = boxes.find((x) => x.id === id); assert.ok(b, `box ${id}`); return b; },
    /** The text box that is open in the view. */
    open: (): El => { const boxes = container.children.filter((c) => c.tagName === 'TEXTAREA'); assert.equal(boxes.length, 1, 'one text box is open'); return boxes[0]; },
    title: (id: string) => findTopic(root(), id)?.title,
    notes: () => detachedOf(root()).filter((t) => isNoteBox(t, true)).map((t) => t.id),
  };
}

// ---------------------------------------------------------------- a title

{
  const v = make();
  assert.equal(v.preview(), null);
  assert.equal(v.editing.input, null);
  assert.equal(v.editing.caret(), null, 'no editor: a reveal looks at the selection instead');
  v.editing.start(v.box('a'));
  const input = v.open();
  assert.equal(input.tagName, 'TEXTAREA');
  // Made in the app's page, not the page the view is shown in: in a pop-out window the map's `instanceof
  // HTMLTextAreaElement` checks (is a key typed in a box, or a map shortcut?) would not know it otherwise.
  assert.deepEqual([v.page.made.length, v.shownIn.made.length], [1, 0]);
  assert.equal(input.read(), 'A');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [0, 1], 'a title opens selected');
  assert.equal(input.focused, 1);
  assert.equal(v.editing.input, input as unknown as HTMLElement);
  assert.deepEqual(v.preview(), { id: 'a', text: 'A' });
  assert.ok(v.host.typing, 'the host knows an edit is open');
  assert.equal(v.log[v.log.length - 1], 'reveal editor', 'opening asks the viewport for the editor, with that reason');
  assert.equal(input.style.left, `${v.viewport.tx + (v.box('a').x + 12) * v.viewport.scale}px`, 'the box sits over the title (12 px in: a main branch)');
  assert.equal(input.style.fontSize, `${16 * v.viewport.scale}px`);

  v.log.length = 0;
  input.type('Apple');
  assert.equal(v.preview()?.text, 'Apple', 'the map is laid out with what is typed');
  assert.deepEqual(v.log, ['render', 'reveal caret']);
  assert.equal(v.title('a'), 'A', 'the file keeps the old title until the edit ends');

  v.log.length = 0;
  assert.ok(input.key('Enter'), 'Enter is taken');
  assert.equal(v.title('a'), 'Apple');
  assert.equal(v.log[0], 'cancelReveal', 'closing drops the waiting reveal');
  assert.ok(v.log.includes('save'));
  assert.equal(v.container.children.length, 0, 'the text box is gone');
  assert.equal(v.container.focused, 1, 'the map has the keys again');
  assert.equal(v.preview(), null);
  assert.equal(v.editing.input, null);
  assert.ok(!v.host.typing);
  v.host.undo();
  assert.equal(v.title('a'), 'A', 'one undo step');
  assert.ok(!v.host.canUndo);
  // What is left of the closed edit hears nothing more.
  input.send('blur');
  input.type('late');
  assert.equal(v.title('a'), 'A');
}

// Escape drops what was typed in a title; a title left as it was is no undo step.
{
  const v = make();
  v.editing.start(v.box('a'));
  v.open().type('Other');
  v.open().key('Escape');
  assert.equal(v.title('a'), 'A');
  assert.ok(!v.host.canUndo);
  v.editing.start(v.box('a'));
  v.open().send('blur');
  assert.ok(!v.host.canUndo, 'nothing changed: nothing to undo');
  assert.equal(v.container.children.length, 0);
}

// One edit at a time: opening another title keeps the first.
{
  const v = make();
  v.editing.start(v.box('a'));
  v.open().type('A2');
  v.editing.start(v.box('b'));
  assert.equal(v.title('a'), 'A2');
  assert.equal(v.open().read(), 'B');
  assert.equal(v.preview()?.id, 'b');
  v.host.finishEditing?.(true);
  assert.equal(v.container.children.length, 0);
}

// Shift+Enter and Ctrl+Enter are a line break in a title; Tab stays in the box.
{
  const v = make();
  v.editing.start(v.box('a'));
  const input = v.open();
  input.setSelectionRange(1, 1);
  input.key('Enter', { shiftKey: true });
  assert.equal(input.read(), 'A\n');
  assert.ok(v.host.typing, 'still open');
  assert.equal(v.editing.enterKey({} as KeyboardEvent), false, "Obsidian's Ctrl+Enter is used here");
  assert.equal(input.read(), 'A\n\n');
  assert.ok(input.key('Tab'), 'Tab does not leave the box');
  assert.equal(v.editing.tabKey({} as KeyboardEvent, false), false);
  assert.equal(input.read(), 'A\n\n', 'a title has nothing to indent');
  assert.equal(v.editing.editorKey({} as KeyboardEvent), true, 'the note editor\'s keys are not for a text box');
  input.key('Enter');
  assert.equal(v.title('a'), 'A\n\n');
}

// ---------------------------------------------------------------- #tag and !1 typed in a title (I2)
// "#" at a word's start lists the tags, "!1" a priority; Enter, Tab or a click picks, the typed word leaves the title and
// shows as the tag or priority at once; the picks are written with the title as one undo step; Esc or a space keeps the
// word as text. Docs: docs/design/typing-tags-priority.md.
{
  const typed = { inputType: 'insertText' };
  /** The rows of the list under the open text box (their data-row), [] when it is closed. */
  const rowsOf = (v: ReturnType<typeof make>): string[] => (v.container.children[1]?.children ?? []).map((r) => r.dataset.row);
  const tagsOf = (v: ReturnType<typeof make>, id: string): unknown => findTopic(v.root, id)?.labels;
  const marks = (v: ReturnType<typeof make>, id: string): unknown => findTopic(v.root, id)?.markers;

  // A tag: the list narrows as the word is typed; the new word is the last row.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('Buy milk #', typed);
    assert.deepEqual(rowsOf(v), ['waiting', 'later'], 'a list of the tags in use, as soon as # is typed');
    input.type('Buy milk #wa', typed);
    assert.deepEqual(rowsOf(v), ['waiting', 'new:wa'], 'narrowed; the word typed as a new tag is last');
    assert.ok(input.key('ArrowDown'), 'the arrow keys move in the list');
    assert.ok(input.key('ArrowUp'));
    assert.equal(v.title('a'), 'A', 'nothing is written while typing');
    input.key('Enter');
    assert.equal(input.read(), 'Buy milk', 'the picked word leaves the title');
    assert.deepEqual(rowsOf(v), [], 'the list closed');
    assert.ok(v.host.typing, 'Enter picked: the title is still open');
    assert.deepEqual(v.preview()?.tags, ['waiting'], 'the map is laid out with the tag at once');
    assert.equal(tagsOf(v, 'a'), undefined, 'the file has it when the edit ends');
    input.key('Enter');
    assert.equal(v.title('a'), 'Buy milk');
    assert.deepEqual(tagsOf(v, 'a'), ['waiting']);
    v.host.undo();
    assert.equal(v.title('a'), 'A');
    assert.equal(tagsOf(v, 'a'), undefined, 'one undo takes the words and the tag back');
    assert.ok(!v.host.canUndo);
  }

  // A new word, Tab and a click pick too; the same tag twice is one.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('#urgent', typed);
    assert.deepEqual(rowsOf(v), ['new:urgent']);
    input.key('Tab');
    assert.equal(input.read(), '');
    input.type('x #', typed);
    const [list] = v.container.children.slice(1);
    assert.ok(list.children[0].send('mousedown'), 'a press on a row keeps the focus in the text box');
    list.children[0].send('click');
    assert.equal(input.read(), 'x', 'a click picks');
    input.type('x #urgent', typed);
    input.key('Enter');
    input.key('Enter');
    assert.equal(v.title('a'), 'x');
    assert.deepEqual(tagsOf(v, 'a'), ['urgent', 'waiting'], 'urgent picked twice is one tag');
  }

  // A priority: one row; Tab picks it; the central Node takes none.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('Do it !1', typed);
    assert.deepEqual(rowsOf(v), ['p1']);
    input.key('Tab');
    assert.equal(input.read(), 'Do it');
    assert.equal(v.preview()?.priority, 1);
    input.key('Enter');
    assert.deepEqual(marks(v, 'a'), [{ markerId: 'priority-1' }]);
    v.host.undo();
    assert.equal(marks(v, 'a'), undefined);
    assert.equal(v.title('a'), 'A');
    v.editing.start(v.box('root'));
    v.open().type('Root !1', typed);
    assert.deepEqual(rowsOf(v), [], 'the central Node takes no priority: the words stay');
    v.open().key('Escape');
    // …and it takes tags.
    v.editing.start(v.box('root'));
    v.open().type('Root #wa', typed);
    assert.deepEqual(rowsOf(v), ['waiting', 'new:wa']);
    v.open().key('Escape'); // closes the list
    v.open().key('Escape'); // drops the edit
  }

  // A space or Esc keeps the word as text.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('#wa', typed);
    input.type('#wa ', typed);
    assert.deepEqual(rowsOf(v), [], 'a space ends it');
    input.type('#wa', typed);
    assert.equal(rowsOf(v).length, 2, 'open again');
    assert.ok(input.key('Escape'));
    assert.deepEqual(rowsOf(v), [], 'Esc closes the list');
    assert.ok(v.host.typing, '…and only the list: the title is still open');
    assert.equal(input.read(), '#wa');
    input.key('Enter');
    assert.equal(v.title('a'), '#wa', 'the word stays as text');
    assert.equal(tagsOf(v, 'a'), undefined);
  }

  // Backspace right after a pick brings the typed word back; Esc drops the picks with the edit.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('Buy #wa', typed);
    input.key('Enter');
    assert.equal(input.read(), 'Buy');
    assert.ok(input.key('Backspace'), 'taken');
    assert.equal(input.read(), 'Buy #wa');
    assert.equal(v.preview()?.tags, undefined, 'the pick is gone');
    assert.deepEqual(rowsOf(v), [], 'and the list does not open again');
    input.type('Buy #wa', typed);
    input.key('Enter');
    input.key('Escape');
    assert.equal(v.title('a'), 'A');
    assert.equal(tagsOf(v, 'a'), undefined);
    assert.ok(!v.host.canUndo);
  }

  // The word may have grown since the list was drawn (no input event reached it): the whole word goes.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('#w', typed);
    input.value = '#wait';
    input.selectionStart = input.selectionEnd = 5;
    input.key('Enter');
    assert.equal(input.read(), '', 'nothing of the word is left in the title');
    input.key('Escape');
  }

  // A tag the Node has already: the word leaves, and no second chip is made.
  {
    const v = make();
    v.editing.start(v.box('b'));
    const input = v.open();
    input.type('B #wa', typed);
    input.key('Enter');
    assert.equal(input.read(), 'B');
    assert.equal(v.preview()?.tags, undefined, 'no second chip');
    input.key('Enter');
    assert.deepEqual(tagsOf(v, 'b'), ['waiting', 'later']);
  }

  // Not typed by a hand, nor a letter's neighbour, nor while a word is being composed.
  {
    const v = make();
    v.editing.start(v.box('a'));
    const input = v.open();
    input.type('#wa', { inputType: 'insertFromPaste' });
    assert.deepEqual(rowsOf(v), [], 'pasted text starts nothing');
    input.type('me#wa', typed);
    assert.deepEqual(rowsOf(v), [], 'an address is no tag');
    input.type('好的 ＃等', { inputType: 'insertCompositionText', isComposing: true });
    assert.deepEqual(rowsOf(v), [], 'a Chinese word still being built: not yet');
    input.type('好的 ＃wa', { inputType: 'insertCompositionText', isComposing: true });
    assert.deepEqual(rowsOf(v), ['waiting', 'new:wa'], "a phone keyboard calls English words composed too: the list follows them");
    input.send('compositionend');
    assert.deepEqual(rowsOf(v), ['waiting', 'new:wa'], 'composed: the full-width sign works');
    input.key('Enter', { isComposing: true });
    assert.ok(v.host.typing, 'Enter of the input method is not a pick');
    input.type('！２', typed);
    assert.deepEqual(rowsOf(v), ['p2'], 'a full-width priority');
    input.key('Enter');
    assert.equal(v.preview()?.priority, 2);
    input.key('Escape');
  }
}

// ---------------------------------------------------------------- a note on a phone: its note page types (P2)

{
  const v = make({ mobile: true });
  v.editing.start(v.box('n'));
  assert.deepEqual(v.log, ['page n'], 'a note on a phone opens in its page for typing');
  assert.equal(v.container.children.length, 0, 'no text box on the map');
  assert.equal(v.page.made.length, 0);
  assert.equal(v.preview(), null, 'the map is not typing');
  // The page lends its editor: Obsidian's keys reach it, and anything that needs the map ends it.
  const keys: unknown[] = [];
  const lines: string[] = [];
  const ended: boolean[] = [];
  const pageEditor = {
    linkBoxOpen: false,
    key: (k: KeyboardEvent) => { keys.push(k); return true; },
    insertLines: (t: string) => { lines.push(t); },
  };
  v.editing.pageTyping({ id: 'n', editor: pageEditor as never, end: (save) => { ended.push(save); v.editing.pageTyping(null); } });
  assert.ok(v.host.typing, 'typing in the page is an open edit');
  assert.equal(v.editing.editorKey({} as KeyboardEvent), false, 'the note editor\'s keys go to the page\'s editor');
  assert.equal(keys.length, 1);
  assert.equal(v.editing.insert('n', '![[pic.png]]'), true, 'an attachment line goes in at the page\'s caret');
  assert.equal(v.editing.insert('a', 'x'), false, '…only for the note being typed in');
  assert.deepEqual(lines, ['![[pic.png]]']);
  v.host.undo(); // something needs the map: the page's typing ends first, keeping the text
  assert.deepEqual(ended, [true]);
  assert.ok(!v.host.typing);
  assert.equal(v.editing.editor, null);
  // What the page typed is written as one undo step.
  v.editing.typed('n', 'First line\nsecond\nthird', 'First line\nsecond', true, { x: v.box('n').x, y: v.box('n').y });
  assert.equal(noteText(findTopic(v.root, 'n')!), 'First line\nsecond\nthird', 'the page\'s text is kept');
  v.host.undo();
  assert.equal(noteText(findTopic(v.root, 'n')!), 'First line\nsecond', 'one undo step');
  v.editing.typed('n', 'First line\nsecond', 'First line\nsecond', true, null);
  v.editing.typed('n', 'Dropped', 'First line\nsecond', false, null);
  assert.equal(noteText(findTopic(v.root, 'n')!), 'First line\nsecond', 'typing dropped writes nothing');
}

// A note left empty goes away (one undo step brings it back).
{
  const v = make({ mobile: true });
  v.editing.typed('n', '  ', 'First line\nsecond', true, null);
  assert.deepEqual(v.notes(), []);
  v.host.undo();
  assert.deepEqual(v.notes(), ['n']);
}

// A note whose only words were picked as tags is not emptied away: its words stay as typed (I3).
{
  const v = make({ mobile: true });
  v.editing.typed('n', '', 'First line\nsecond', true, null, { tags: ['wait', 'home'], priority: 1 });
  assert.deepEqual(v.notes(), ['n'], 'the note stays');
  assert.equal(noteText(findTopic(v.root, 'n')!), '#wait #home', 'with the words that were picked');
  assert.equal(findTopic(v.root, 'n')!.labels, undefined, 'and no tag: the words are text again');
  // A note with words keeps its picks as tags; one undo takes the words and the tags back.
  const w = make({ mobile: true });
  w.editing.typed('n', 'First line', 'First line\nsecond', true, null, { tags: ['wait'], priority: 1 });
  assert.deepEqual(findTopic(w.root, 'n')!.labels, ['wait'], 'the picks are the note box\'s tags');
  assert.equal(findTopic(w.root, 'n')!.markers, undefined, 'a note box takes no priority');
  w.host.undo();
  assert.equal(noteText(findTopic(w.root, 'n')!), 'First line\nsecond', 'one undo gives the words back');
  assert.equal(findTopic(w.root, 'n')!.labels, undefined, '…and takes the tag off');
}

// NP4: the note of a Node, typed in the hover window (desktop) or the note page (phone). Only the note changes: the
// title stays, the Node is never a note box, and a note typed empty takes the note away but never deletes the Node.
{
  const v = make();
  const a = (): ReturnType<typeof findTopic> => findTopic(v.root, 'a');
  v.host.setNodeNote('a', 'Old');
  assert.equal(noteOf(a()!), 'Old', 'a Node can be given a note');
  assert.equal(a()!.title, 'A', 'its title is as it was');
  assert.equal(a()![NOTE_FLAG], undefined, 'it did not become a note box (no note flag)');
  v.host.undo();
  assert.equal(noteOf(a()!), '', 'one undo step takes the note away');
  v.host.setNodeNote('a', 'Old');

  v.editing.nodeNoteTyped('a', 'Old\n- more\n- lines', 'Old', true);
  assert.equal(noteOf(a()!), 'Old\n- more\n- lines', 'what was typed is the note');
  assert.equal(a()!.title, 'A');
  v.host.undo();
  assert.equal(noteOf(a()!), 'Old', 'the whole edit is one undo step');

  v.editing.nodeNoteTyped('a', 'Dropped', 'Old', false);
  assert.equal(noteOf(a()!), 'Old', 'typing dropped writes nothing');
  const steps = v.log.length;
  v.editing.nodeNoteTyped('a', 'Old', 'Old', true);
  assert.equal(noteOf(a()!), 'Old');
  assert.ok(!v.log.includes('save') || v.log.slice(steps).every((l) => l !== 'save'), 'an unchanged note is not saved again');

  v.editing.nodeNoteTyped('a', '  \n', 'Old', true);
  assert.ok(a(), 'a note typed empty does not delete the Node');
  assert.equal(a()!.title, 'A');
  assert.equal(noteOf(a()!), '', 'it only takes the note away');
  v.host.undo();
  assert.equal(noteOf(a()!), 'Old', 'one undo step brings it back');
  assert.deepEqual(v.notes(), ['n'], 'no note box was made or lost');
}

// A hardware keyboard seen in the page or on the map; a finger brings the soft keyboard back.
{
  const v = make({ mobile: true });
  assert.equal(v.editing.hardware, false);
  v.editing.hardwareKey();
  assert.equal(v.editing.hardware, true);
  v.editing.softKey();
  assert.equal(v.editing.hardware, false);
}

// Phone, soft keyboard up: Enter is a line break in a title until a hardware key was seen.
{
  const v = make({ mobile: true, keyboard: true });
  v.editing.start(v.box('a'));
  let input = v.open();
  assert.equal(input.inputMode, '');
  input.setSelectionRange(1, 1);
  input.key('Enter');
  assert.equal(input.read(), 'A\n');
  assert.ok(v.host.typing);
  input.key('x'); // a key with a code: a hardware keyboard
  input.key('Enter');
  assert.ok(!v.host.typing, 'Enter now ends the edit');
  v.editing.start(v.box('b'));
  input = v.open();
  assert.equal(input.inputMode, 'none', 'the next box opens without the soft keyboard');
  input.send('pointerdown', { pointerType: 'touch' });
  assert.equal(input.inputMode, '', 'a finger on the box brings it back');
  v.host.finishEditing?.(false);
  v.editing.hardwareKey(); // seen on the map
  v.editing.start(v.box('b'));
  assert.equal(v.open().inputMode, 'none');
}

// ---------------------------------------------------------------- the new note of a double tap (phone: typed in its page)

{
  const v = make({ mobile: true });
  v.host.selected = 'a';
  v.editing.newNoteAt({ x: 400, y: 200 });
  const made = v.notes().filter((id) => id !== 'n');
  assert.equal(made.length, 1, 'the note is in the sheet while it is typed in');
  assert.equal(v.host.selected, made[0]);
  assert.ok(v.log.includes(`page ${made[0]}`), 'it opens in its page for typing');
  assert.ok(!v.host.canUndo, 'nothing is recorded until something is typed');
  // Left empty: it was never there.
  v.editing.typed(made[0], '', '', true, { x: v.box(made[0]).x, y: v.box(made[0]).y });
  assert.deepEqual(v.notes(), ['n']);
  assert.deepEqual(v.host.selectedIds, ['a'], 'the selection is back');
  assert.ok(!v.host.canUndo);
  assert.equal(v.container.children.length, 0);
}
{
  const v = make({ mobile: true });
  v.editing.newNoteAt({ x: 400, y: 200 });
  const id = v.notes().find((x) => x !== 'n')!;
  const corner = { x: v.box(id).x, y: v.box(id).y };
  v.editing.typed(id, 'Idea', '', true, corner);
  assert.equal(noteText(findTopic(v.root, id)!), 'Idea');
  assert.deepEqual({ x: v.box(id).x, y: v.box(id).y }, corner, 'the note keeps its top-left corner');
  v.host.undo();
  assert.deepEqual(v.notes(), ['n'], 'one undo step back to before the note');
  assert.ok(!v.host.canUndo);
}
// Dropped typing drops a new note with it.
{
  const v = make({ mobile: true });
  v.editing.newNoteAt({ x: 400, y: 200 });
  const id = v.notes().find((x) => x !== 'n')!;
  v.editing.typed(id, 'Gone', '', false, { x: 0, y: 0 });
  assert.deepEqual(v.notes(), ['n']);
}

// ---------------------------------------------------------------- a picture pasted into a title
// A screenshot pasted while a Node's title is typed in goes into the title as its embed line (where PR 86 draws it); it
// never empties the title (the owner's recording: "Child Node" was selected, the paste left the box empty and no picture).

(async () => {
  const settled = (): Promise<void> => new Promise((r) => setImmediate(r));
  const png = { name: 'image.png', type: 'image/png', size: 10 } as unknown as File;
  const asked: File[][] = [];
  const v = make({ pastePictures: async (files) => { asked.push(files); return ['![[Pasted image 1.png|300x169]]']; } });
  v.editing.start(v.box('a'));
  const input = v.open();
  assert.deepEqual([input.selectionStart, input.selectionEnd], [0, 1], 'the title opens selected');
  const data = (files: File[], text = '') => ({ clipboardData: { files, getData: () => text } });
  // Words: the browser pastes them as ever.
  assert.ok(!input.send('paste', data([], 'words')), 'text is left to the browser');
  // A picture: taken by the editor, the selected title is replaced by the picture's line.
  assert.ok(input.send('paste', data([png])), 'a picture is taken over');
  assert.equal(input.read(), 'A', 'nothing changes until the file is saved');
  await settled();
  assert.equal(asked.length, 1);
  assert.equal(input.read(), '![[Pasted image 1.png|300x169]]', 'the picture takes the place of the selected words');
  assert.equal(v.preview()?.text, '![[Pasted image 1.png|300x169]]', 'the map is laid out with it');
  assert.ok(v.host.typing, 'the title stays open');
  // Words beside the picture (what Word and web pages carry): the words win, as in a note.
  asked.length = 0;
  assert.ok(!input.send('paste', data([png], 'some words')), 'a picture with words is the words');
  assert.equal(asked.length, 0);
  // At the caret, not over the whole title.
  input.setSelectionRange(0, 0);
  input.send('paste', data([png]));
  await settled();
  assert.equal(input.read(), '![[Pasted image 1.png|300x169]]![[Pasted image 1.png|300x169]]');
  input.key('Enter');
  assert.equal(v.title('a'), '![[Pasted image 1.png|300x169]]![[Pasted image 1.png|300x169]]');
})().catch((e) => { console.error(e); process.exit(1); });

// ---------------------------------------------------------------- the typing bar hands the text box on

{
  const v = make({ mobile: true });
  v.host.selected = 'a';
  v.editing.start(v.box('a'));
  const input = v.open();
  input.type('A2');
  v.editing.handOver(() => v.host.change(() => addChild(v.root, 'a'), true));
  assert.equal(v.title('a'), 'A2', 'the title being typed is kept');
  assert.equal(v.open(), input, 'the same text box, so the keyboard stays up');
  assert.equal(v.page.made.length, 1);
  assert.notEqual(v.preview()?.id, 'a');
  assert.equal(v.preview()?.id, v.host.selected, 'the new Node is being typed in');
  assert.equal(v.container.focused, 0, 'the focus never left the box');
  // Nothing was added: the box closes properly.
  v.editing.handOver(() => {});
  assert.equal(v.container.children.length, 0);
  assert.equal(v.container.focused, 1);
  assert.ok(!v.host.typing);
}

// A board's card editor opened while the map's text box is still open: the box closing late (it lost the focus to the
// card) must not take the card's close action away.
{
  const v = make();
  v.editing.start(v.box('a'));
  const input = v.open();
  let cardClosed = 0;
  const cardFinish = (): void => { cardClosed++; };
  v.host.finishEditing = cardFinish; // the card's editor took over (LocalBoards.write)
  input.send('blur');
  assert.equal(v.host.finishEditing, cardFinish as never, 'the card keeps its close action');
  assert.equal(cardClosed, 0);
  v.host.finishEditing = null;
}

// ---------------------------------------------------------------- keys from Obsidian's keymap, a lent editor

{
  const v = make();
  const e = {} as KeyboardEvent;
  assert.deepEqual([v.editing.enterKey(e), v.editing.tabKey(e, false), v.editing.editorKey(e)], [true, true, true], 'not typing: the keys are left to Obsidian');
  const keys: unknown[] = [];
  const lines: string[] = [];
  let used = true;
  const card = {
    linkBoxOpen: false,
    key: (k: KeyboardEvent) => { keys.push(k); return used; },
    insertLines: (t: string) => { lines.push(t); },
    view: { coordsAtPos: () => ({ left: 110, top: 220, bottom: 238 }), state: { selection: { head: 3 } } },
  };
  v.editing.lend(card as never); // a board's card opened its note editor
  assert.equal(v.editing.editor, card as never);
  assert.deepEqual([v.editing.enterKey(e), v.editing.tabKey(e, true), v.editing.editorKey(e)], [false, false, false]);
  assert.equal(keys.length, 3, 'each key went to the editor once');
  used = false;
  assert.equal(v.editing.editorKey(e), true, 'a key the editor has no use for goes on to Obsidian');
  card.linkBoxOpen = true;
  keys.length = 0;
  assert.deepEqual([v.editing.enterKey(e), v.editing.tabKey(e, false), v.editing.editorKey(e)], [true, true, true], 'the link box has its own keys');
  assert.equal(keys.length, 0);
  assert.deepEqual(v.editing.caret(), { x: 100, y: 200, w: 0, h: 18 }, 'the caret, in px of the view');
  assert.equal(v.editing.input, null, 'a card is not typing on the map');
  assert.equal(v.editing.insert('n', 'x'), false, 'pasted lines go only into the note that is open');
  assert.deepEqual(lines, []);
  v.editing.lend(null);
  assert.equal(v.editing.editor, null);
  assert.equal(v.editing.caret(), null);
}

// ---------------------------------------------------------------- the rules of the module
{
  const here = 'src';
  assert.ok(existsSync(join(here, 'space', 'editing.ts')), 'run from obsidian-plugin/');
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.ts$/.test(f) && !/\.test\.ts$/.test(f) ? [p] : [];
  });
  const files = sources(here).map((p) => p.split('\\').join('/'));
  assert.ok(files.length > 100, 'the sources were found');
  // Comments may say anything.
  const code = (p: string): string => readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

  // An edit starts and ends by setting the host's close action. On the map only src/space/editing.ts does; the cards
  // of a board and of a Sprint box share one card editor, src/space/cardeditor.ts (they lend it, editing.lend). This list only gets shorter.
  const OPENS = /\bfinishEditing\s*=(?![=>])/;
  assert.ok(OPENS.test('host.finishEditing = finish;') && OPENS.test('this.host.finishEditing = null'));
  assert.ok(!OPENS.test('if (host.finishEditing === null)') && !OPENS.test('finishEditing: () => x') && !OPENS.test('host.finishEditing?.(true)'));
  const openers = files.filter((p) => !p.endsWith('/viewhost.ts') && OPENS.test(code(p))).sort();
  assert.deepEqual(openers, ['src/space/cardeditor.ts', 'src/space/editing.ts'], 'who opens and closes an edit');

  // The view no longer makes an editor of its own.
  const view = code('src/mapscreen.ts') + code('src/view.ts') + files.filter((p) => p.startsWith('src/screen/')).map(code).join('\n'); // the map screen, its parts and its Obsidian shell (S5)
  for (const made of [/new NoteEditor\b/, /createElement\(\s*['"]textarea['"]\s*\)/, /from '\.\/note\/editor'/]) {
    assert.ok(!made.test(view), `the map screen (src/mapscreen.ts, src/screen/, src/view.ts) makes an editor itself (${made}): that is src/space/editing.ts`);
  }

  // Editing never moves the map and waits for nothing by itself: it asks for a reveal with a reason. No Obsidian either.
  const own = code('src/space/editing.ts');
  for (const banned of [/\bsetTimeout\b/, /\bsetInterval\b/, /\brequestAnimationFrame\b/, /from 'obsidian'/, /\.(?:panBy|zoomAt|pinch|jumpTo|fit|reveal)\(/]) {
    assert.ok(!banned.test(own), `src/space/editing.ts has ${banned}`);
  }
  assert.ok(/\.revealSoon\('caret'\)/.test(own) && /\.revealSoon\('editor'\)/.test(own), 'it asks for a reveal with its reason');
}

console.log('space editing ok');
