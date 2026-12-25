// The pictures of a clean copy (docs/design/share-link.md §3): each is drawn on a canvas and saved again, so nothing of
// its file is left but what is seen. Where a photo was taken is gone, and so is the part that was cropped away. Needs
// the page (an image and a canvas): not a calculation file. Nothing is sent.

import { NO_CROP } from '../attach/crop';
import { canvasBlob, pictureCanvas } from '../pictureclip';
import type { Size } from '../attach/imagesize';
import { barePicture } from './bare';
import type { PictureFrom } from './copy';

/** The long side of a picture is at most this many points: sharp at twice its size on a screen, and small enough to send. */
export const LONG_SIDE = 2560;
/** A drawing (SVG) has no points of its own: it is drawn at least this large, so that it stays sharp when looked at closely. */
const DRAWING_SIDE = 1600;

/** [part] made no longer than [LONG_SIDE] on its long side, in the same shape. */
export function sharedSize(part: Size, drawing = false): Size {
  const long = Math.max(part.w, part.h), to = Math.min(LONG_SIDE, drawing ? Math.max(long, DRAWING_SIDE) : long);
  return to === long ? part : { w: Math.max(1, Math.round((part.w * to) / long)), h: Math.max(1, Math.round((part.h * to) / long)) };
}

/**
 * The file of [picture] as it goes into the copy, made from the [bytes] of the one in the vault; null when the browser
 * cannot read it: then it is not sent, whatever is in it.
 */
export async function sharedPicture(picture: PictureFrom, bytes: Uint8Array): Promise<Uint8Array | null> {
  const drawing = /\.svg$/i.test(picture.path), jpeg = /\.jpg$/.test(picture.name);
  // (The browser looks at the bytes for the kind of a picture; a drawing has to be called one.)
  const canvas = await pictureCanvas(bytes, drawing ? 'image/svg+xml' : 'image/png', picture.crop ?? NO_CROP, (s) => sharedSize(s, drawing));
  const ctx = jpeg && canvas ? canvas.getContext('2d') : null;
  // (A JPEG has nothing see-through; a PNG called .jpg may have: white behind it, or it would be black.)
  if (ctx && canvas) { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  const blob = canvas && await canvasBlob(canvas, jpeg ? 'image/jpeg' : 'image/png', jpeg ? 0.9 : undefined);
  return blob && barePicture(new Uint8Array(await blob.arrayBuffer()));
}
