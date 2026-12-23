// The one answer to "what does this attachment show": the picture, the card of a video, audio, PDF or other file, the
// grey card of a file the vault does not have, or a link to a note. Every place that draws an attachment asks here (a
// note, a Node's title, the space, a board's card) and only decides how that looks there. Plain functions, no page.
//
// Which file a link means depends on the file the text is in, so everything here takes a [Pictures]: the vault's files
// as seen from one file (vault/pictures.ts). The text of another file (a card behind a door) is asked with that file's.

import { baseName, fileKind } from './embed';
import { cardDetail, cardIcon, isCard, playKind } from './card';
import { type Stored, hasSize } from './size';

/**
 * What is known about the attachments of the texts of one file (the view's: it asks the vault, and learns sizes as
 * pictures load). Without it (tests, a note outside a map) an attachment shows as a link to its file.
 */
export interface Pictures {
  /** Where the file can be loaded from, or null when the vault has no such file. */
  url(target: string): string | null;
  /** The size the picture turned out to have, once it has loaded. */
  natural(target: string): { w: number; h: number } | null;
  /** The file's size in bytes, or null when the vault has no such file (the card of a video, audio, PDF or other file). */
  info?(target: string): { size: number } | null;
  /**
   * The first frame of a video, as a picture's address (null: none can be had), or the promise of it while it is read.
   * Where this is here, a video in a note or a Node's title is drawn as its frame with a ▶; else as a card.
   */
  frame?: (target: string) => Frame;
}

export type Frame = string | null | Promise<string | null>;

/** The attachments of the texts of the open file, and of another one ([of] its path; null: the open one). */
export interface PicturesOf extends Pictures { of(path: string | null): Pictures }

/** An attachment as written: its link, and its own words when it has any. */
export interface Attached extends Stored { target: string; alias?: string }

/** [file]: the file's own name. [name]: the words it has in its line, else the file's name. */
export type Shown = { file: string; name: string } & (
  | { kind: 'picture'; url: string }
  /** [play]: plays in place; null: opens. */
  | { kind: 'card'; icon: string; detail: string; play: 'video' | 'audio' | null }
  | { kind: 'missing' }
  /** Another note (![[Plan.md]]): never a file card. A link today; a note shown in the space hooks in here. */
  | { kind: 'note' });

export function shownAs(e: Attached, pics: Pictures): Shown {
  const file = baseName(e.target), base = { file, name: e.alias ?? file };
  if (fileKind(e.target) === 'image') {
    const url = pics.url(e.target);
    return url === null ? { ...base, kind: 'missing' } : { ...base, kind: 'picture', url };
  }
  if (!isCard(e.target)) return { ...base, kind: 'note' };
  const info = pics.info ? pics.info(e.target) : { size: null };
  return info === null ? { ...base, kind: 'missing' }
    : { ...base, kind: 'card', icon: cardIcon(e.target), detail: cardDetail(e.target, info.size), play: playKind(e.target) };
}

/** The words of the grey card of a file the vault does not have. */
export const missingText = (name: string): string => `Missing: ${name}`;

/**
 * What besides the text decides how [list] is drawn and measured: which files the vault has, and the sizes learned for
 * the pictures whose line does not say. What was drawn is kept while this stays the same. '' when there is none.
 */
export function shownKey(list: readonly Attached[], pics: Pictures | undefined): string {
  if (!pics) return '';
  return list.filter((e) => fileKind(e.target) !== 'note').map((e) => {
    // A video drawn as its frame also takes its shape from the file.
    if (pics.frame && fileKind(e.target) === 'video') {
      const info = pics.info ? pics.info(e.target) : { size: null }, n = pics.natural(e.target);
      return info === null ? '0' : `v:${info.size ?? ''}${n ? `:${n.w}x${n.h}` : ''}`;
    }
    if (isCard(e.target)) {
      const info = pics.info ? pics.info(e.target) : { size: null };
      return info === null ? '0' : `1:${info.size ?? ''}`;
    }
    const n = hasSize(e) ? null : pics.natural(e.target);
    return `${pics.url(e.target) === null ? 0 : 1}${n ? `:${n.w}x${n.h}` : ''}`;
  }).join('|');
}
