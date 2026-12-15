// Clipboard content and commands shared by all modes. Placement and the options UI belong to the mode.
import type { ViewHost } from './viewhost';
import { type Clip, clipHtml, clipPictureTargets, copyTopics, cut, isPasteMode, outlineText, textToClipAs, TopicClipboard, type TextPasteMode } from './paste';
import type { ClipPicture } from './attach/clippicture';
import { MAX_HTML, htmlToMarkdown, pastedMarkdown } from './note/pasted';
import { deleteTopics } from './edit';
import { topLevel } from './selection';
import { findTopic } from './xmind';
import { linkTextFor } from './note/linkcopy';
import { allLineIds, ensureLineId, lineLinkText, locateLine } from './note/lines';
import type { LineClaim } from './note/linkindex';
import { noteText } from './note/model';
import { copyLinkText } from './note/wikilink';
import { randomId } from './core/ids';

/** Shared by every open map, like a real clipboard. */
const clipboard = new TopicClipboard();

const DEFAULT_KEY = 'forma-paste-default';

/**
 * Puts [text] on the system clipboard, and [html] beside it when there is any (a note, formatted for other apps).
 * [image] is the picture itself when the copy is one PNG (the clipboard takes only PNG as an image): apps that paste
 * pictures and not HTML (chat, Paint) get it.
 */
async function writeClipboard(text: string, html: string | null = null, image: Uint8Array | null = null): Promise<void> {
  try {
    if (html !== null && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      const types: Record<string, Blob> = {
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      };
      if (image) types['image/png'] = new Blob([new Uint8Array(image)], { type: 'image/png' });
      try {
        await navigator.clipboard.write([new ClipboardItem(types)]);
        return;
      } catch (e) {
        if (!image) throw e;
        delete types['image/png']; // a clipboard that refuses the picture still takes the text and HTML
        await navigator.clipboard.write([new ClipboardItem(types)]);
        return;
      }
    }
  } catch {
    // No rich clipboard here (some phones): the text alone below.
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // No system clipboard access: the in-memory copy still works here.
  }
}

/** The clipboard's text and HTML. The HTML is asked for as copied (Chrome 120+), since the cleaned-up one loses Word's lists. */
async function readRich(): Promise<{ text: string; html: string } | null> {
  const read = navigator.clipboard.read?.bind(navigator.clipboard) as ((o?: { unsanitized?: string[] }) => Promise<ClipboardItems>) | undefined;
  if (!read) return null;
  let items: ClipboardItems;
  try {
    items = await read({ unsanitized: ['text/html'] });
  } catch {
    items = await read();
  }
  let text = '', html = '';
  for (const item of items) {
    if (!text && item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
    if (!html && item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
  }
  return text || html ? { text, html } : null;
}

/** What is on the system clipboard: as note text, and as the plain text it came with. */
export interface Pasted {
  /**
   * For a note (Markdown): the formatted copy of OneNote, Word or a web page read as Markdown (note/pasted.ts), else
   * the plain text. Null when the clipboard can't be read (then our own copy is used).
   */
  text: string | null;
  /** The plain text, for Nodes in a map (one line each: Markdown symbols would show in their titles). */
  plain: string | null;
}

async function readClipboard(): Promise<Pasted> {
  try {
    const rich = await readRich();
    if (rich) {
      const text = pastedMarkdown(rich.html, rich.text) ?? (rich.text || (rich.html.length > MAX_HTML ? '' : htmlToMarkdown(rich.html)));
      return { text, plain: rich.text || text };
    }
  } catch {
    // No rich clipboard access: the plain text below.
  }
  try {
    const text = await navigator.clipboard.readText();
    return { text, plain: text };
  } catch {
    return { text: null, plain: null }; // fall back to our own copy
  }
}

export class ViewClipboard {
  constructor(
    private readonly host: ViewHost,
    private readonly notice: (message: string) => void,
    private readonly filePath: () => string | null = () => null,
    private readonly readPicture?: (target: string) => Promise<ClipPicture | null>,
  ) {
    host.bus.on('command', (c) => {
      switch (c.do) {
        case 'copy': void this.copy(); break;
        case 'cut': void this.cut(); break;
        case 'copy-outline':
          if (host.doc) void writeClipboard(outlineText(host.doc.sheets[0], host.selectedIds));
          break;
        case 'copy-link': void this.copyLink(); break;
        case 'copy-line-link': void this.copyLineLink(c.id, c.index); break;
      }
    });
  }

  private async copy(): Promise<void> {
    const { doc, selected, selectedIds } = this.host;
    if (!selected || !doc) return;
    const clip = copyTopics(doc.sheets[0], selectedIds);
    if (clip.topics.length === 0) return;
    const text = clipboard.put(clip);
    const rich = await this.richCopy(clip);
    await writeClipboard(text, rich.html, rich.image);
    this.notice('Copied');
  }

  /**
   * What other apps get besides the text: the HTML (formatted notes, and the pictures of the copy as images, read from
   * their files) and, when the copy is one PNG picture, that picture as an image.
   */
  private async richCopy(clip: Clip): Promise<{ html: string | null; image: Uint8Array | null }> {
    const targets = this.readPicture ? clipPictureTargets(clip) : [];
    const read = this.readPicture;
    const got = new Map<string, ClipPicture>();
    if (read && targets.length > 0) {
      await Promise.all(targets.map(async (t) => {
        try {
          const p = await read(t);
          if (p) got.set(t, p);
        } catch {
          // A picture that cannot be read stays a name in the HTML.
        }
      }));
    }
    const html = clipHtml(clip, got.size > 0 ? (t) => got.get(t) ?? null : undefined);
    const only = targets.length === 1 ? got.get(targets[0]) : undefined;
    return { html, image: only && only.mime === 'image/png' ? only.bytes : null };
  }

  /** A link to the selected note box or node, as text: pasted into a note it becomes a link (Obsidian reads it too). */
  private async copyLink(): Promise<void> {
    const { doc, selected } = this.host;
    const t = doc && selected ? findTopic(doc.sheets[0].rootTopic, selected) : null;
    if (!t) return;
    await writeClipboard(linkTextFor(this.filePath(), t));
    this.notice('Link copied');
  }

  /**
   * A link was made to a line that had no id: the line gets [c].lid (in the open editor if the note is typed in, else in
   * its text: one undo step). The line is found by its words if the note changed since the search; when it is gone, or has
   * an id by now, the link cannot work and a notice says so.
   */
  claimLine(c: LineClaim): void {
    const root = this.host.doc?.sheets[0].rootTopic;
    const t = root ? findTopic(root, c.note) : null;
    if (!root || !t) { this.notice('Forma: that line is gone, the link will not work'); return; }
    const taken = allLineIds(root);
    taken.delete(c.lid);
    const typing = this.host.lineInEditor(c.note, -1, new Set(), randomId); // (no line -1: only the text typed so far)
    const index = locateLine(typing ? typing.text : noteText(t), c.index, c.words);
    let lid: string | null = null;
    if (index >= 0) {
      const now = this.host.lineInEditor(c.note, index, taken, () => c.lid);
      if (now) lid = now.lid;
      else {
        const made = ensureLineId(t, index, taken, () => c.lid);
        lid = made?.lid ?? null;
        if (made?.text != null) this.host.setNoteBody(c.note, made.text);
      }
    }
    if (lid !== c.lid) this.notice('Forma: that line changed, the link will not work');
  }

  /**
   * A link to one line of note [id] (block [index]): the line gets an id the first time (written into the note: one
   * undo step, or an edit of the open editor), then the link is on the clipboard like Copy link's.
   */
  private async copyLineLink(id: string, index: number): Promise<void> {
    const { doc } = this.host;
    const t = doc ? findTopic(doc.sheets[0].rootTopic, id) : null;
    if (!doc || !t) return;
    const taken = allLineIds(doc.sheets[0].rootTopic);
    let lid: string | null;
    let text: string;
    const typing = this.host.lineInEditor(id, index, taken);
    if (typing) ({ lid, text } = typing);
    else {
      const made = ensureLineId(t, index, taken, randomId);
      lid = made?.lid ?? null;
      text = made?.text ?? noteText(t);
      if (made?.text != null) this.host.setNoteBody(id, made.text);
    }
    if (lid === null) { this.notice('That line cannot be linked'); return; }
    await writeClipboard(copyLinkText(this.filePath(), lid, lineLinkText(text, index)));
    this.notice('Link copied');
  }

  private async cut(): Promise<void> {
    const h = this.host;
    const doc = h.doc;
    if (!h.selected || !doc) return;
    const ids = topLevel(doc.sheets[0].rootTopic, h.selectedIds); // never the root
    if (ids.length === 0) return;
    let text = '';
    let copied: Clip | null = null;
    h.change(() => {
      const root = doc.sheets[0].rootTopic;
      const next = deleteTopics(structuredClone(root), ids); // where the selection goes
      const clip = cut(doc.sheets[0], ids);
      if (clip.topics.length === 0) return null;
      text = clipboard.put(clip);
      copied = clip;
      return next;
    });
    if (text && copied) {
      const rich = await this.richCopy(copied);
      await writeClipboard(text, rich.html, rich.image);
    }
  }

  read(): Promise<Pasted> { return readClipboard(); }

  setDefault(mode: TextPasteMode): void {
    window.localStorage.setItem(DEFAULT_KEY, mode);
  }

  /** What a plain paste on empty space does with text from another app ("Set as default paste"). */
  defaultMode(): TextPasteMode {
    const v = window.localStorage.getItem(DEFAULT_KEY);
    return isPasteMode(v) ? v : 'note';
  }

  /** Decode once, leaving the destination and paste options to the caller. */
  decode(text: string | null, blank: boolean, split = false, mode?: TextPasteMode) {
    const external = blank && !clipboard.isOwn(text) && !!text && text.trim() !== '';
    const how: TextPasteMode = split ? 'separate' : mode ?? this.defaultMode();
    const clip = external ? textToClipAs(text!, how) : clipboard.get(text, blank, split);
    return { external, how, clip };
  }
}
