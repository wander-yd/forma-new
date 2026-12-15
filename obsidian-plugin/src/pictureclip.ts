// A picture as the PNG that goes on the system clipboard (the only picture type every browser lets a page write).
// Needs the page (an image and a canvas): not a calculation file.

import { type Crop, isCropped } from './attach/free';

/** [bytes] of a picture file of [type] as a PNG, cut to [crop] (the part of the picture that is shown); null when it cannot be read. */
export async function pictureBlob(bytes: Uint8Array, type: string, crop: Crop): Promise<Blob | null> {
  const source = new Blob([bytes.slice()], { type });
  if (type === 'image/png' && !isCropped(crop)) return source;
  const url = URL.createObjectURL(source);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return null;
    const sx = Math.round(w * crop.l), sy = Math.round(h * crop.t);
    const sw = Math.max(1, Math.round(w * (1 - crop.l - crop.r))), sh = Math.max(1, Math.round(h * (1 - crop.t - crop.b)));
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext('2d')?.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
