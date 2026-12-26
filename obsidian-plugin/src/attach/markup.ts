// An attachment as HTML: its line in a note (the note box, its editor, the phone's note page, the hover window all show
// this), and the inside of a file card, which a free file on the space shows too. What it shows is shown.ts's answer;
// the styles are note/css.ts (.fn-pic, .fn-img, .fn-card, .fn-missing).

import { type HNode, el, pad } from '../note/htree';
import { safeHref } from '../note/href';
import { baseName, fileKind } from './embed';
import { type Attached, type Pictures, type Shown, missingText, shownAs } from './shown';
import { fitWidth, hasSize, pictureSize } from './size';
import { videoBox } from './free';
import { cropData, cropLayout } from './crop';
import { showsPage } from './pdfline';

/** What is inside a file card: the icon, the name, and the type and size under it. */
export function cardBody(s: Extract<Shown, { kind: 'card' }>): HNode[] {
  return [el('span', [s.icon], { class: 'fn-ic' }),
    el('span', [el('span', [s.name], { class: 'fn-cn' }), el('span', [s.detail], { class: 'fn-cd' })], { class: 'fn-cb' })];
}

/**
 * A video at rest: a box in its own shape that the view fills with the first frame (attach/draw.ts fillVideos), and a ▶.
 * A press on the ▶ (data-video-play) plays it where it is, as for a free video on the space.
 */
function videoNode(b: Attached, s: Shown, pics: Pictures, room?: number): HNode {
  const own = videoBox(b, pics.natural(b.target));
  const size = room === undefined ? own : fitWidth(own, room);
  return el('div', [el('span', [], { class: 'fn-vplay', 'data-video-play': '', 'aria-label': 'Play' }), el('span', [s.name], { class: 'fn-vname' })],
    { class: 'fn-video', 'data-play': b.target, 'data-embed': b.target, 'data-video': '', style: `width:${size.w}px;aspect-ratio:${size.w}/${size.h}`,
      // Its shape is not stored: the file is read at once, to lay the text out.
      ...(hasSize(b) ? undefined : { 'data-natural': '1' }) });
}

/**
 * A cropped picture: a box of the size shown (.fn-crop, which is what is measured, picked and pressed), and in it the
 * whole picture, larger than the box and clipped by it. In percent, so a box squeezed into a narrow place keeps its cut.
 */
function croppedPicture(target: string, s: Extract<Shown, { kind: 'picture' }>, crop: NonNullable<Attached['crop']>, size: { w: number; h: number }, learn?: { 'data-natural': string }): HNode {
  const at = cropLayout(crop);
  const img = el('img', [], { class: 'fn-img', src: s.url, alt: s.name, 'data-embed': target, draggable: 'false', ...learn,
    style: `position:absolute;max-width:none;width:${at.width}%;height:${at.height}%;left:${at.left}%;top:${at.top}%` });
  return el('span', [img], { class: 'fn-crop', 'data-embed': target, 'data-crop': cropData(crop), ...learn,
    style: `display:block;position:relative;overflow:hidden;width:${size.w}px;aspect-ratio:${size.w}/${size.h}` });
}

/**
 * A PDF's page in a note or a Node's title (docs/design/read-pdf.md, R4): a white box of the line's size with the file's
 * name, which pages/pdfnotes fill with the page's picture and its "3 / 12". The size is in the line, so the text is laid
 * out before the PDF is opened.
 */
function pageNode(target: string, name: string, size: { w: number; h: number }): HNode {
  return el('div', [el('span', [name], { class: 'fn-pdfname' }), el('span', [], { class: 'fn-pdfn' })],
    { class: 'fn-pdf', 'data-pdf': target, 'data-embed': target, 'data-name': name, style: `width:${size.w}px;aspect-ratio:${size.w}/${size.h}` });
}

/**
 * An attachment line of a note. A picture; a card: PDF and other files are a link that opens the file, video and audio
 * carry data-play, which the view turns into a player over the card (a video with a first frame: videoNode); the gray card of a file the vault does not have;
 * another note, or any attachment without [pics]: its name as a link. [room]: a picture is made no wider than this, whatever
 * its line says (a Node's title); without it a size in the line holds. [pages]: a PDF line that says so shows its page
 * (pdfline.ts showsPage); without it, as on a board or where there is no PDF.js, it is a card.
 */
export function embedNode(b: Attached & { depth: number }, pics?: Pictures, room?: number, pages = false): HNode {
  const line = (kid: HNode, cls = 'fn-p fn-embed'): HNode => el('div', [kid], { class: cls, ...pad(b.depth) });
  const s = pics ? shownAs(b, pics) : null;
  const picture = s?.kind === 'picture' || (s?.kind === 'missing' && fileKind(b.target) === 'image');
  if (s && pics && picture) {
    // The size as stored: with it a note is laid out before its pictures load, and a missing file keeps its place.
    const own = pictureSize(b, pics.natural(b.target), 'text');
    const size = room === undefined ? own : fitWidth(own, room);
    const style = { style: `width:${size.w}px;aspect-ratio:${size.w}/${size.h}` };
    // Its size is not all stored: the canvas learns it when the file loads (Pictures.natural).
    const learn = hasSize(b) ? undefined : { 'data-natural': '1' };
    const inner = s.kind === 'picture'
      ? b.crop ? croppedPicture(b.target, s, b.crop, size, learn)
        : el('img', [], { class: 'fn-img', src: s.url, alt: s.name, 'data-embed': b.target, ...style, ...learn })
      : el('div', [missingText(s.name)], { class: 'fn-missing', 'data-embed': b.target, ...(b.width !== undefined ? style : undefined) });
    // A size in the line is the picture's own: not shrunk to the note, and the note's box grows to hold it (as for a sized table).
    return line(inner, b.width !== undefined && room === undefined ? 'fn-p fn-pic fn-sized' : 'fn-p fn-pic');
  }
  if (s?.kind === 'missing') return line(el('div', [missingText(s.name)], { class: 'fn-missing', 'data-embed': b.target }));
  // A page takes the shape of its line's size, and is never wider than the box it is in (css.ts max-width).
  if (pages && s?.kind === 'card' && showsPage(b)) {
    const own = { w: b.width!, h: b.height! };
    return line(pageNode(b.target, s.name, room === undefined ? own : fitWidth(own, room)), 'fn-p fn-pic');
  }
  const href = safeHref(b.target);
  if (pics?.frame && s?.kind === 'card' && s.play === 'video') return line(videoNode(b, s, pics, room), b.width !== undefined && room === undefined ? 'fn-p fn-pic fn-sized' : 'fn-p fn-pic');
  if (s?.kind === 'card') {
    if (s.play) return line(el('div', cardBody(s), { class: 'fn-card fn-media', 'data-play': b.target, 'data-embed': b.target }));
    return line(href === null ? el('div', cardBody(s), { class: 'fn-card', 'data-embed': b.target })
      : el('a', cardBody(s), { class: 'fn-a fn-card', 'data-href': href, 'data-embed': b.target }));
  }
  const name = `📎 ${b.alias ?? baseName(b.target)}`;
  return el('p', [href === null ? name : el('a', [name], { class: 'fn-a', 'data-href': href })], { class: 'fn-p fn-embed', ...pad(b.depth) });
}
