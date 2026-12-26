// Clipboard content and commands shared by all modes. Placement and the options UI belong to the mode.
import type { ViewHost } from './viewhost';
import { type Clip, clipNote, clipToText, clipWords, copyTopics, cut, isPasteMode, outlineText, textToClipAs, TopicClipboard, type TextPasteMode } from './paste';
import { MAX_HTML, htmlToMarkdown, ownText, pastedBoxes, pastedMarkdown } from './note/pasted';
import { asDiagramBlock, wholeDiagram } from './note/diagram';
import { PastedPicture, liftPictures } from './note/pastedpictures';
import { deleteTopics } from './edit';
import { topLevel } from './selection';
import { attached, findTopic } from './xmind';
import { linkTextFor } from './note/linkcopy';
import { exactCopy, forgetCopy, rememberCopy, shareText } from './note/share';
import { blocksToInner, withOwnText } from './note/tohtml';
import { readMarkdown } from './note/markdown';
import { allLineIds, ensureLineId, lineLinkText, locateLine } from './note/lines';
import type { LineClaim } from './note/linkindex';
import { noteText, setNoteText } from './note/model';
import { copyLinkText } from './note/wikilink';
import { randomId } from './core/ids';
import { docOf, holdsDoc } from './dockey';
import { wordsOfCopies } from './docsettle';
import { fileWith, titleFile } from './store/fold';
import { pictureToCopy } from './attach/copyout';
import { pictureBlob, pictureDataUrl } from './pictureclip';
import { type OutPicture, clipRichHtml, copyHtml, inFile, pictureUses, useKey } from './attach/richcopy';
import { type Crop, NO_CROP } from './attach/crop';
import type { RawTopic } from './xmind';

/** Shared by every open map, like a real clipboard. */
const clipboard = new TopicClipboard();

const DEFAULT_KEY = 'forma-paste-default';

/**
 * [png] with its failure marked as dealt with: a clipboard may refuse the write (or not exist) before it has looked at
 * the picture, and a picture that cannot be read would then be an unhandled error. Whoever does read it still sees it fail.
 */
function quiet(png: Promise<Blob>): Promise<Blob> {
  png.catch(() => {});
  return png;
}

/**
 * Puts [text] on the system clipboard, and [html] beside it when there is any (a note, formatted for other apps), and
 * [image] (a PNG: a copied picture) as well. The picture is still being made when this is called: the write is asked
 * for at once (a browser only allows it while the key or click that began the copy is fresh) and waits for the
 * picture inside the item (the HTML of a copy with pictures is made the same way, once the files are read). Forma's own
 * paste reads the text, so the picture never gets in its way.
 */
async function writeClipboard(text: string, html: string | Promise<string> | null = null, image: Promise<Blob> | null = null): Promise<boolean> {
  forgetCopy(); // the note editor's last copy is no longer what is on the clipboard
  if ((html !== null || image) && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    // The picture first; a clipboard that refuses it still gets the rest.
    for (const withImage of image ? [true, false] : [false]) {
      try {
        const parts: Record<string, Blob> = { 'text/plain': new Blob([text], { type: 'text/plain' }) };
        if (html !== null) parts['text/html'] = typeof html === 'string' ? new Blob([html], { type: 'text/html' }) : (html.then((h) => new Blob([h], { type: 'text/html' })) as unknown as Blob);
        if (withImage && image) parts['image/png'] = image as unknown as Blob; // (a ClipboardItem takes a promise of a Blob too)
        await navigator.clipboard.write([new ClipboardItem(parts)]);
        return true;
      } catch {
        // No rich clipboard here (some phones): the next try, then the text alone below.
      }
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No system clipboard access: the in-memory copy still works here.
    return false;
  }
}

/**
 * Copies [written], note text made elsewhere (a sheet's table), as a note's own copy goes: its words as plain text, the
 * formatted text for other apps, and [written] itself for a paste back into Forma. False when nothing could be written.
 */
export function copyNoteText(written: string): Promise<boolean> {
  const shared = shareText(written);
  const done = writeClipboard(shared, withOwnText(blocksToInner(readMarkdown(written).blocks), written));
  rememberCopy(shared, written); // (after the write began: it forgets the last one first)
  return done;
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
  /** [text] is several of OneNote's note containers: a plain paste on empty space makes a note of each. */
  boxes?: boolean;
  /** Pictures OneNote wrote into its HTML: [text] has a marker where each stood (note/pastedpictures.ts). */
  pictures?: PastedPicture[];
}

async function readClipboard(copied?: { text: string; html: string }): Promise<Pasted> {
  try {
    const rich = copied ?? await readRich();
    if (rich) {
      const own = ownText(rich.html);
      if (own !== null) return { text: own, plain: own };
      // Pictures make the HTML far too long to read whole, and the plain text has none of them: they come out first.
      const lifted = liftPictures(rich.html);
      if (lifted) {
        const boxes = pastedBoxes(lifted.html);
        return { text: boxes ?? htmlToMarkdown(lifted.html), plain: rich.text, boxes: boxes !== null, pictures: lifted.pictures };
      }
      const boxes = pastedBoxes(rich.html);
      const text = boxes ?? pastedMarkdown(rich.html, rich.text) ?? (rich.text || (rich.html.length > MAX_HTML ? '' : htmlToMarkdown(rich.html)));
      return { text, plain: rich.text || text, boxes: boxes !== null };
    }
  } catch {
    // No rich clipboard access: the plain text below.
  }
  try {
    const read = await navigator.clipboard.readText();
    const text = exactCopy(read) ?? read; // words copied in the note editor: what it wrote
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
    /** The file a picture's link text means in the file at [from] (null: not saved yet): its bytes and type (null when it is not there). */
    private readonly pictureFile: (target: string, from: string | null) => Promise<{ bytes: Uint8Array; type: string } | null> = () => Promise.resolve(null),
  ) {
    host.bus.on('command', (c) => {
      switch (c.do) {
        case 'copy': void this.copy(); break;
        case 'cut': void this.cut(); break;
        case 'copy-outline':
          if (host.doc) void writeClipboard(outlineText(host.doc.sheets[0], host.withContents(host.selectedIds)));
          break;
        case 'copy-link': void this.copyLink(); break;
        case 'copy-line-link': void this.copyLineLink(c.id, c.index); break;
        case 'copy-picture': void this.copyPicture(c.target, c.from, c.crop); break;
      }
    });
  }

  private fromHere(clip: Clip, files: Record<string, string>): Clip {
    return { ...clip, path: this.filePath() ?? undefined, ...(Object.keys(files).length ? { files } : {}) };
  }

  /** The .md files that have the words of the Nodes [ids] (their titles: one that shows a file has its own in the file it is in, or the map). */
  private filesOf(ids: readonly string[]): Record<string, string> {
    const root = this.host.doc!.sheets[0].rootTopic, out: Record<string, string> = {};
    for (const id of ids) { const file = titleFile(root, id); if (file) out[id] = file; }
    return out;
  }

  private async copy(): Promise<void> {
    const { doc, selected, selectedIds } = this.host;
    if (!selected || !doc) return;
    const ids = this.host.withContents(selectedIds);
    const clip = this.fromHere(copyTopics(doc.sheets[0], ids, this.host.drawnPlaces()), this.filesOf(ids));
    if (clip.topics.length === 0) return;
    const words = clipWords(clip), image = this.pictureOf(words);
    const text = clipboard.put(clip, image !== null);
    await writeClipboard(text, image ? null : this.htmlOf(words), image);
    this.notice('Copied');
  }

  /**
   * The PNG to copy with the text when the copy is one picture (a Node that shows only its picture): null for anything
   * else; otherwise a promise that fails when the file cannot be read, then the line goes alone, as before.
   */
  private pictureOf({ topics, files = {} }: Clip): Promise<Blob> | null {
    const pic = pictureToCopy(topics);
    if (!pic) return null;
    return quiet(this.pictureFile(pic.target, (docOf(topics[0])?.view === 'note' ? docOf(topics[0])!.file : files[topics[0].id]) ?? this.filePath()).then(async (file) => {
      const png = file ? await pictureBlob(file.bytes, file.type, pic.crop) : null;
      if (!png) throw new Error('no picture');
      return png;
    }));
  }

  /**
   * The HTML of a copy for other apps: the formatted notes (text only for branches) as always, and when the copy holds
   * pictures, the words and the pictures together with the pictures inside (data addresses). Made once the picture files
   * are read, so it can be a promise; it never fails: a picture that cannot be read shows as its name.
   */
  private htmlOf(clip: Clip): string | Promise<string> | null {
    const uses = pictureUses(clip);
    if (uses.length === 0) return copyHtml(clip);
    const loaded = new Map<string, OutPicture | null>();
    const all = uses.map((u) => this.pictureFile(u.target, u.from ?? this.filePath())
      .then((file) => (file ? pictureDataUrl(file.bytes, file.type, u.crop) : null))
      .catch(() => null)
      .then((pic) => { loaded.set(useKey(u.target, u.crop, u.from), pic); }));
    return Promise.all(all).then(() => clipRichHtml(clip, (target, crop, from) => loaded.get(useKey(target, crop, from)) ?? null));
  }

  /**
   * Copy picture: the one picture [target] names (a picture inside a Node's title or a note box) as a PNG on the system
   * clipboard, alone: the Node or note around it stays where it is. A picture the vault does not have or the page cannot
   * read says so and leaves the clipboard as it was.
   */
  private async copyPicture(target: string, from?: string, crop: Crop = NO_CROP): Promise<void> {
    const failed = (): void => this.notice('Could not copy the picture');
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) { failed(); return; }
    // The write is asked for at once (a browser only allows it while the click that began the copy is fresh) and waits
    // for the picture inside the item.
    const png = quiet(this.pictureFile(target, from ?? this.filePath()).then(async (file) => {
      const blob = file ? await pictureBlob(file.bytes, file.type, crop) : null;
      if (!blob) throw new Error('no picture');
      return blob;
    }));
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png as unknown as Blob })]);
      this.notice('Copied');
    } catch {
      failed();
    }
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
    const ids = topLevel(doc.sheets[0].rootTopic, h.withContents(h.selectedIds)); // never the root
    if (ids.length === 0) return;
    const drawn = h.drawnPlaces();
    let text = '';
    let html: string | Promise<string> | null = null;
    let image: Promise<Blob> | null = null;
    const files = this.filesOf(ids);
    h.change(() => {
      const root = doc.sheets[0].rootTopic;
      const next = deleteTopics(structuredClone(root), ids); // where the selection goes
      const clip = this.fromHere(cut(doc.sheets[0], ids, drawn), files);
      if (clip.topics.length === 0) return null;
      h.cutOut(ids);
      const words = clipWords(clip);
      image = this.pictureOf(words);
      text = clipboard.put(clip, image !== null);
      html = image ? null : this.htmlOf(words);
      return next;
    });
    if (text) await writeClipboard(text, html, image);
  }

  read(copied?: { text: string; html: string }): Promise<Pasted> { return readClipboard(copied); }

  setDefault(mode: TextPasteMode): void {
    window.localStorage.setItem(DEFAULT_KEY, mode);
  }

  /** What a plain paste on empty space does with text from another app ("Set as default paste"). */
  defaultMode(): TextPasteMode {
    const v = window.localStorage.getItem(DEFAULT_KEY);
    return isPasteMode(v) ? v : 'note';
  }

  /**
   * [text], what goes into the note box [into] of this map: a copy made in Forma has each part's links and pictures as
   * they are to be written there (it may come from, or go to, an .md in another folder).
   */
  forNote(text: string, into: RawTopic | null): string {
    const clip = clipboard.isOwn(text) ? clipboard.get(text) : null;
    const to = docOf(into)?.file ?? null;
    if (!clip) return asDiagramBlock(text) ?? text;
    const own = clipWords(clip), words = this.asWords(own, to);
    if (words === own) return text;
    return clipToText({ ...words, relationships: [] });
  }

  /** [clip] with its words as the text of the file [to] (null: this map) has them, for a paste that takes them as text. */
  asWords(clip: Clip, to: string | null): Clip {
    if (to === null && !clip.files && !clip.topics.some((t) => docOf(t) || holdsDoc(t))) return clip; // (from map to map: as it is written)
    // Each text is from one file: a Node's title from the one the Node is in, those under it from the one it shows.
    const topics = structuredClone(clip.topics);
    const each = (change: (text: string, from: string | null) => string): void => {
      const title = (t: RawTopic, from: string | undefined): void => {
        if (t.title) t.title = change(t.title, from ?? clip.path ?? null);
        for (const c of attached(t)) title(c, inFile(t, from));
      };
      for (const t of topics) {
        if (clipNote(clip, t)) setNoteText(t, change(noteText(t), docOf(t)?.file ?? clip.path ?? null));
        else title(t, clip.files?.[t.id]);
      }
    };
    // A link to a line that comes along stays with that line.
    const along = new Map<string | null, string>();
    each((s, from) => { along.set(from, `${along.get(from) ?? ''}${s}\n`); return s; });
    each((s, from) => this.host.movedText(s, from, to, along.get(from)));
    return { ...clip, topics };
  }

  /**
   * [clip] as it is to be pasted under Node [into] (null: on the map itself): the links and pictures of Nodes that come
   * out of an .md, or go into one, are written for where they will be. Between maps they stay as they are written.
   */
  forNodes(clip: Clip, into: string | null): Clip {
    const root = this.host.doc!.sheets[0].rootTopic, to = into === null ? null : fileWith(root, into);
    const from = (t: RawTopic): string | null => clip.files?.[t.id] ?? clip.path ?? null;
    if (clip.path === undefined || (to === null && !clip.files)) return clip; // (text from another app: nobody knows where from)
    const topics = structuredClone(clip.topics), own = topics.map(from);
    for (const file of new Set(own)) {
      if (file === to || (to === null && file === clip.path)) continue;
      const mine = topics.filter((_, i) => own[i] === file), along: string[] = [];
      wordsOfCopies(mine, (s) => { along.push(s); return s; });
      wordsOfCopies(mine, (s) => this.host.movedText(s, file, to, along.join('\n')));
    }
    const made = { ...clip, topics };
    clip.keepIds = false; // (this one is the paste that has them)
    return made;
  }

  /** Decode once, leaving the destination and paste options to the caller. */
  decode(text: string | null, blank: boolean, split = false, mode?: TextPasteMode, boxes = false) {
    const external = blank && !clipboard.isOwn(text) && !!text && text.trim() !== '';
    // Several of OneNote's containers are a note each, unless the default paste is something other than "one note".
    const usual = (): TextPasteMode => { const d = this.defaultMode(); return boxes && d === 'note' ? 'separate' : d; };
    // Mermaid is one note whatever the default is (the paste options still offer the other ways): its code, or the
    // ```mermaid block a web page's code box was read as.
    const how: TextPasteMode = split ? 'separate' : mode ?? (external && (asDiagramBlock(text!) !== null || wholeDiagram(text!) !== null) ? 'note' : usual());
    const clip = external ? textToClipAs(text!, how) : clipboard.get(text, blank, split);
    return { external, how, clip };
  }
}
