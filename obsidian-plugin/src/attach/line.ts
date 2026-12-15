// The line a saved attachment becomes in a note: the embed, with a picture's size stored in it.

import { fileKind } from './embed';
import { writeEmbedLine } from '../note/syntax/embed';
import { imageSize, storedSize } from './imagesize';
import type { Saved } from './store';

/** ![[file]], or for a picture of a known size ![[file|300x169]] (never wider than a note is by default). */
export function attachLine(saved: Saved, bytes: Uint8Array): string {
  if (fileKind(saved.embed.target) !== 'image') return writeEmbedLine(saved.embed);
  const size = storedSize(imageSize(bytes));
  return writeEmbedLine(size ? { ...saved.embed, width: size.w, height: size.h } : saved.embed);
}
