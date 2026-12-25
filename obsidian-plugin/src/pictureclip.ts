// A picture as the PNG that goes on the system clipboard (the only picture type every browser lets a page write).
// Needs the page (an image and a canvas): not a calculation file.

import { type Crop, isCropped } from './attach/free';
import { type Size, imageSize } from './attach/imagesize';
import type { OutPicture } from './note/tohtml';

/**
 * [bytes] of a picture file of [type], cut to [crop] (the part of the picture that is shown), on a canvas in the size
 * [sized] makes of the part's own; null when it cannot be read. A photo is upright: the browser turns it as its file says.
 */
export async function pictureCanvas(bytes: Uint8Array, type: string, crop: Crop, sized: (part: Size) => Size = (s) => s): Promise<HTMLCanvasElement | null> {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return null;
    const sx = Math.round(w * crop.l), sy = Math.round(h * crop.t);
    const part = { w: Math.max(1, Math.round(w * (1 - crop.l - crop.r))), h: Math.max(1, Math.round(h * (1 - crop.t - crop.b))) }, size = sized(part);
    const canvas = document.createElement('canvas');
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, part.w, part.h, 0, 0, size.w, size.h);
    return canvas;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The file of [canvas] as [type]; null when the page may not have it (a drawing with something from elsewhere in it). */
export async function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  try {
    return await new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  } catch {
    return null;
  }
}

/** [bytes] of a picture file of [type] as a PNG, cut to [crop]; null when it cannot be read. */
export async function pictureBlob(bytes: Uint8Array, type: string, crop: Crop): Promise<Blob | null> {
  if (type === 'image/png' && !isCropped(crop)) return new Blob([bytes.slice()], { type });
  const canvas = await pictureCanvas(bytes, type, crop);
  return canvas && canvasBlob(canvas, 'image/png');
}

/** A picture file bigger than this is not put in the HTML of a copy (the clipboard and the page would stall). */
const MAX_COPY_BYTES = 8_000_000;

/** Types another app's page takes as they are; any other is made a PNG first. */
const AS_IS = new Set(['image/png', 'image/jpeg', 'image/gif']);

/**
 * [bytes] of a picture file of [type], cut to [crop], as a data address for the HTML of a copy (another app cannot
 * read a path in the vault), with its size; null when it cannot be read.
 */
export async function pictureDataUrl(bytes: Uint8Array, type: string, crop: Crop): Promise<OutPicture | null> {
  if (bytes.length > MAX_COPY_BYTES) return null; // too big for a clipboard: it shows as its name
  let out = bytes, mime = type;
  if (!AS_IS.has(type) || isCropped(crop)) {
    const png = await pictureBlob(bytes, type, crop);
    if (!png) return null;
    out = new Uint8Array(await png.arrayBuffer());
    mime = 'image/png';
  }
  let binary = '';
  for (let i = 0; i < out.length; i += 0x8000) binary += String.fromCharCode(...out.subarray(i, i + 0x8000));
  const size = imageSize(out);
  return { src: `data:${mime};base64,${btoa(binary)}`, ...(size ? { w: size.w, h: size.h } : {}) };
}
