// Copying Nodes and note boxes that hold pictures to other apps. The system clipboard gets the words as plain text
// (paste.ts clipToPlain, no ![[...]]) and the words and pictures together as HTML, the pictures as data addresses
// (another app cannot read a path in the vault). Forma's own paste does not read the HTML (it is marked data-forma) and
// the text is what Forma remembers as its copy, so a paste back in Forma is the copy as before. Plain functions: the
// files are read by the view (viewclipboard.ts) and made into data addresses by src/pictureclip.ts.

import type { RawTopic } from '../xmind';
import { attached } from '../xmind';
import { docOf } from '../dockey';
import { noteText } from '../note/model';
import { type Clip, clipHtml, clipNote, clipToPlain, clipToText } from '../paste';
import { readInline, readMarkdown } from '../note/markdown';
import { titlePieces } from '../note/titletext';
import { type OutPicture, blocksToInner, inline, pictureHtml, withOwnText } from '../note/tohtml';
import { fileKind } from './embed';
import { type Crop, NO_CROP, cropOf, isCropped, pictureLine } from './free';

export { outSize } from '../note/tohtml';
export type { OutPicture } from '../note/tohtml';

/** One picture a copy needs: the file [target] means, cut as [crop] says (a Node that is only the picture keeps its crop). */
export interface PictureUse { target: string; crop: Crop; /** The .md the text is in (a note box that shows one), when it is not the map. */ from?: string }

/** The key a picture is kept by while the copy is made (the same file cut two ways is two pictures). */
export function useKey(target: string, crop: Crop, from?: string): string {
  const key = from === undefined ? target : `${from}\0\0${target}`;
  return isCropped(crop) ? `${key}\0${crop.l},${crop.t},${crop.r},${crop.b}` : key;
}

/** The crop of a Node's own (formaFile.crop) for a picture written in its title without a mark: only when the title is that picture alone. */
function cropFor(t: RawTopic, title: string): Crop {
  return pictureLine(title.trim()) ? cropOf(t) : NO_CROP;
}

/** The .md that the Nodes under [t] are in, when its own title is in [file] (undefined: the map's). */
export function inFile(t: RawTopic, file: string | undefined): string | undefined {
  const doc = docOf(t);
  return doc && doc.view !== 'note' ? doc.file : file;
}

const titleOf = (t: RawTopic): string => (t.title ?? '').replace(/\n/g, ' ');

/** Each picture of the copy, once: those written in a Node's title (or its children's) and those in a note box's text. */
export function pictureUses(clip: Clip): PictureUse[] {
  const out = new Map<string, PictureUse>();
  const add = (target: string, crop: Crop, from?: string): void => { const k = useKey(target, crop, from); if (!out.has(k)) out.set(k, { target, crop, ...(from === undefined ? {} : { from }) }); };
  const walk = (t: RawTopic, file: string | undefined): void => {
    const title = titleOf(t);
    for (const p of titlePieces(title) ?? []) if ('picture' in p) add(p.picture.target, p.picture.crop ?? cropFor(t, title), file);
    for (const c of attached(t)) walk(c, inFile(t, file));
  };
  for (const t of clip.topics) {
    if (clipNote(clip, t)) {
      for (const b of readMarkdown(noteText(t)).blocks) if (b.type === 'embed' && fileKind(b.target) === 'image') add(b.target, b.crop ?? NO_CROP, docOf(t)?.file);
    } else walk(t, clip.files?.[t.id]);
  }
  return [...out.values()];
}

/**
 * The copy as HTML with its pictures in: a note box as its formatted blocks (note/tohtml.ts), a Node as a paragraph (its
 * words with the formatting they have on the map, the pictures where they are written), each child indented under it.
 * [pic] gives the picture for a file (named in the text of the .md [from], or of the map) and crop (null: a picture the copy could not read shows as its name).
 */
export function clipRichHtml(clip: Clip, pic: (target: string, crop: Crop, from?: string) => OutPicture | null): string {
  const parts: string[] = [];
  const write = (t: RawTopic, depth: number, file: string | undefined): void => {
    const title = titleOf(t);
    const crop = cropFor(t, title);
    const pieces = titlePieces(title);
    const written = t.title ?? '';
    const blocks = !pieces && written.includes('\n') ? readMarkdown(written).blocks : null;
    if (blocks?.some((b) => b.type === 'table')) parts.push(blocksToInner(blocks)); // a table Node
    else {
      const body = pieces
        ? pieces.map((p) => ('text' in p ? inline(readInline(p.text)) : pictureHtml(p.picture, pic(p.picture.target, p.picture.crop ?? crop, file)))).join('')
        : written.split('\n').map((line) => inline(readInline(line))).join('<br>');
      if (body.trim() !== '') parts.push(depth > 0 ? `<p style="margin-left:${depth * 24}px">${body}</p>` : `<p>${body}</p>`);
    }
    for (const c of attached(t)) write(c, depth + 1, inFile(t, file));
  };
  clip.topics.forEach((t, i) => {
    if (i > 0 && clipNote(clip, t) !== clipNote(clip, clip.topics[i - 1])) parts.push('<p>&nbsp;</p>');
    if (clipNote(clip, t)) {
      if (i > 0 && clipNote(clip, clip.topics[i - 1])) parts.push('<p>&nbsp;</p><p>&nbsp;</p>');
      parts.push(blocksToInner(readMarkdown(noteText(t)).blocks, (target, cut) => pic(target, cut ?? NO_CROP, docOf(t)?.file)));
    } else write(t, 0, clip.files?.[t.id]);
  });
  // The text as written rides on the wrapper: a paste where Forma has no memory of this copy (another window or vault, after
  // a reload) reads it back and keeps the pictures (note/pasted.ts ownText).
  return withOwnText(parts.join(''), clipToText(clip));
}

/**
 * The HTML of a copy that holds no pictures: note boxes formatted (paste.ts clipHtml); Nodes only when their words leave
 * something out (formatting, links, escapes), so a paste back into Forma can have what was written. Else null: text alone.
 */
export function copyHtml(clip: Clip): string | null {
  return clipHtml(clip) ?? (clipToPlain(clip) === clipToText(clip) ? null : clipRichHtml(clip, () => null));
}
