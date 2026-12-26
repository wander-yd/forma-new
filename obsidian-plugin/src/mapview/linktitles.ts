// A web address just pasted anywhere in the map view takes its page's title (src/linktitle.ts). The paste is announced on
// the view (an event): from the map's own paste, from a note editor (a note box, card or title), or the browser's paste in
// a title's text box. The address is on screen at once; when the title comes it replaces it where it still is, as one undo
// step of its own. Nothing is changed when the address was edited, undone, or its file is no longer the one shown.

import { linkTitlesOn, bareAt, loneAddress, titleOf, titled, titledLink } from '../linktitle';
import { PASTED_ADDRESS, type PastedAddress, announceAddress } from '../note/pasteaddress';
import { isNoteAt, noteOf, noteText, setNote, setNoteText } from '../note';
import { isPage } from '../page';
import { walk } from '../paste';
import type { RawTopic } from '../xmind';
import type { MapHost } from './host';

/** How long a title waits for typing to end: an hour of half seconds. */
const MAX_WAITS = 7200;

const after = (ms: number): Promise<null> => new Promise((ok) => window.setTimeout(() => ok(null), ms));

export class LinkTitles {
  constructor(private host: MapHost) {
    const el = host.contentEl;
    el.addEventListener(PASTED_ADDRESS, (e) => {
      const { url, put } = (e as CustomEvent<PastedAddress>).detail;
      void this.watch(url, put);
    });
    // Before anything else sees it: a card's editor keeps its events to itself.
    el.addEventListener('paste', (e) => {
      const input = e.target as HTMLTextAreaElement | null;
      // Not the link of an attachment (.fn-source): what is pasted there is a file's address, kept as it is. Nor the words
      // of a flowchart (.fn-flow-text), where a link would show as its Markdown.
      if (!input || !input.instanceOf?.(HTMLTextAreaElement) || input.closest('.fn-source, .fn-flow-text')) return;
      const url = loneAddress(e.clipboardData?.getData('text/plain') ?? '');
      const where = input.selectionStart;
      if (url) announceAddress(el, url, (title) => putInBox(input, url, titledLink(title, url), where));
    }, true);
  }

  private async watch(url: string, put?: (title: string) => boolean): Promise<void> {
    const view = this.host.view, fetch = this.host.platform.fetchPage;
    if (!fetch || !view.doc || !linkTitlesOn()) return;
    const path = view.ownPath;
    const before = this.counts(url); // as it was before this paste is written into the file
    const title = await titleOf(fetch, url, after);
    // Where it was pasted is still open for typing: the editor changes its own text (and its own Ctrl+Z).
    if (!title || put?.(title)) return;
    // Not while the file is being typed in: an open editor would write its old text back over the title, and a note just
    // made would get into the title's undo step. It waits for the typing to end.
    for (let i = 0; view.fileTyping && i < MAX_WAITS; i++) await after(500);
    if (view.fileTyping || !view.doc || view.ownPath !== path) return;
    const now = this.counts(url);
    // As many as were pasted, the last ones: an address that was there before stays as it was.
    const added = new Map([...now].map(([id, n]) => [id, n - (before.get(id) ?? 0)] as const).filter(([, n]) => n > 0));
    const ids = [...added.keys()];
    if (ids.length === 0) return;
    const link = titledLink(title, url);
    view.change(() => {
      const root = view.doc!.sheets[0].rootTopic;
      for (const t of walk(root)) {
        const n = added.get(t.id);
        if (!n) continue;
        const text = titled(noteText(t), url, link, n);
        if (isNoteAt(root, t.id)) setNoteText(t, text);
        else {
          // A Node: its title and its note apart (the note's copies come last).
          const inNote = Math.min(n, bareAt(noteOf(t), url).length);
          if (inNote) setNote(t, titled(noteOf(t), url, link, inNote));
          if (n > inNote) t.title = titled(t.title ?? '', url, link, n - inNote);
        }
      }
      return ids[0];
    }, false, true);
  }

  /** How often each Node or note has [url] as a bare address. A page's title is its file's name: left out. */
  private counts(url: string): Map<string, number> {
    const out = new Map<string, number>();
    const root = this.host.view.doc?.sheets[0].rootTopic;
    if (!root) return out;
    for (const t of walk(root) as Iterable<RawTopic>) {
      if (t === root && isPage(root)) continue;
      const n = bareAt(noteText(t), url).length;
      if (n) out.set(t.id, n);
    }
    return out;
  }
}

/** The address in a title's text box becomes [link], where the box is still open and has it. */
function putInBox(input: HTMLTextAreaElement, url: string, link: string, where: number): boolean {
  if (!input.isConnected) return false;
  // The one pasted: the nearest to where the paste went in.
  const at = bareAt(input.value, url).sort((a, b) => Math.abs(a.from - where) - Math.abs(b.from - where))[0];
  if (!at) return false;
  const doc = input.ownerDocument;
  const from = input.selectionStart, to = input.selectionEnd;
  const moved = (p: number): number => (p >= at.to ? p + link.length - (at.to - at.from) : p > at.from ? at.from + link.length : p);
  input.setSelectionRange(at.from, at.to);
  // execCommand keeps the box's own Ctrl+Z (it gives the address back); it needs the box to have the keyboard.
  if (doc.activeElement !== input || !doc.execCommand('insertText', false, link)) {
    input.setRangeText(link, at.from, at.to);
    input.dispatchEvent(new Event('input'));
  }
  input.setSelectionRange(moved(from), moved(to));
  return true;
}
