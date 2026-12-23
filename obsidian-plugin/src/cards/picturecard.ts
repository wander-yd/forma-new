// A picture card (F3b): a Node that is only a picture, drawn on a board as the picture itself. It sits in a cell like
// any card and has no status controls of its own: a picture is no task. The size is the one the Node's line stores,
// so the board is measured before the file has loaded; the card is never wider than its cell.
import type { RawTopic } from '../xmind';
import { type Embed, cropOf, isCropped } from '../attach/free';
import { type Pictures, missingText, shownAs } from '../attach/shown';
import { pictureSize } from '../attach/size';
import { fk } from './dom';

const NONE: Pictures = { url: () => null, natural: () => null };

/** Draws picture [e] of Node [t] in [parent]: the picture, or a grey card with its name when the vault has no such file. */
export function drawPicture(parent: HTMLElement, t: RawTopic, e: Embed, pictures: Pictures = NONE): HTMLElement {
  const crop = cropOf(t);
  const shown = shownAs(e, pictures), size = pictureSize(e, pictures.natural(e.target), 'space', crop);
  const box = fk(parent, 'pic');
  box.style.width = size.w + 'px';
  box.title = shown.file;
  if (shown.kind !== 'picture') {
    // The words need room: the shape is only a least height, so a long name is never cut off.
    box.style.minHeight = size.h + 'px';
    box.classList.add('fk-pic-missing');
    box.textContent = missingText(shown.file);
    return box;
  }
  box.style.aspectRatio = `${size.w} / ${size.h}`;
  const img = parent.ownerDocument.createElement('img');
  img.className = 'fk-pimg';
  img.src = shown.url;
  img.alt = shown.file;
  img.draggable = false;
  img.dataset.embed = e.target;
  // Cropped (formaFile.crop): the whole picture is drawn larger than the box, and the box shows the part that is left.
  if (isCropped(crop)) {
    const w = 1 - crop.l - crop.r, h = 1 - crop.t - crop.b;
    Object.assign(img.style, { position: 'absolute', width: 100 / w + '%', height: 100 / h + '%', left: -100 * crop.l / w + '%', top: -100 * crop.t / h + '%' });
  }
  box.appendChild(img);
  return box;
}
