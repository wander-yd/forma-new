// The card a file that is not a picture is drawn as in a note (attachments A2): an icon, the name, and the type and
// size under it. A PDF or any other file opens on a click; a video or audio file plays in place. Plain functions: the
// markup is in note/html.ts, the player in mapview/playerlayer.ts.

import { baseName, fileKind } from './embed';
import { formatSize } from './store';
import type { Size } from './imagesize';

/** The default size of the card of a video, audio, PDF or other file on the space (free.ts). */
export const CARD_SIZE: Size = { w: 260, h: 64 };

/** Is [target] drawn as a card? Everything but pictures (shown as pictures) and notes (a link, until internal links). */
export function isCard(target: string): boolean {
  const k = fileKind(target);
  return k === 'video' || k === 'audio' || k === 'pdf' || k === 'file';
}

/** 'video' or 'audio' for a file that plays in place; null for one that opens. */
export function playKind(target: string): 'video' | 'audio' | null {
  const k = fileKind(target);
  return k === 'video' || k === 'audio' ? k : null;
}

export function cardIcon(target: string): string {
  switch (fileKind(target)) {
    case 'video': return '🎬';
    case 'audio': return '🎵';
    case 'pdf': return '📄';
    default: return '📎';
  }
}

/** The line under the name: the type in capitals ("PDF"), then the size when the file is known. */
export function cardDetail(target: string, size: number | null): string {
  const name = baseName(target);
  const dot = name.lastIndexOf('.');
  const type = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toUpperCase() : 'File';
  return size === null ? type : `${type} · ${formatSize(size)}`;
}

/** The narrowest player that still has usable controls, in px. */
const MIN_PLAYER_W = 240;
const AUDIO_H = 44; // a touch target (rule 13)

/** The size of the player that opens over [card] (its size on screen): as wide as the card, a video 16:9, audio a bar. */
export function playerSize(kind: 'video' | 'audio', card: { w: number; h: number }): { w: number; h: number } {
  const w = Math.max(MIN_PLAYER_W, Math.round(card.w));
  return kind === 'audio' ? { w, h: AUDIO_H } : { w, h: Math.round((w * 9) / 16) };
}
