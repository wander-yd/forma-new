// What the line of a free PDF says about how it shows (docs/design/read-pdf.md section 6, step R2). No new field: a line
// with no size, or a size shaped like a card, is the card; any other size shows the page, at that size. "#page=3" in the
// link is the page a device that never turned it starts at. Plain functions.

import { CARD_SIZE } from './card';
import { fileKind } from './embed';
import type { Embed } from '../note/syntax/embed';
import type { Size } from './imagesize';

/** A page is this wide when Show pages makes one, and again after Reset size. */
export const PAGE_WIDTH = 300;
/** A page is never drawn narrower than this: its words would be nothing. */
export const MIN_PAGE_WIDTH = 120;

export const isPdf = (target: string): boolean => fileKind(target) === 'pdf';

/** A height this close to a card's (at that width) is a card. */
export const cardShaped = (w: number, h: number): boolean => Math.abs(h - (w * CARD_SIZE.h) / CARD_SIZE.w) <= 1;

/** Does the line [e] show a page of its PDF (not the card)? */
export function showsPage(e: Embed): boolean {
  return isPdf(e.target) && e.width !== undefined && e.height !== undefined && !cardShaped(e.width, e.height);
}

export const isEpub = (target: string): boolean => /\.epub$/i.test(target);

/** A book's cover is this wide when Show cover makes one, and again after Reset size. */
export const COVER_WIDTH = 200;

/** Does the line [e] show the cover of its book (docs/design/read-books.md)? Written as a page of a PDF is: by its size. */
export function showsCover(e: Embed): boolean {
  return isEpub(e.target) && e.width !== undefined && e.height !== undefined && !cardShaped(e.width, e.height);
}

/** The page the line of [target] starts at: its "#page=N", else 1. */
export function startPage(target: string): number {
  const n = /#(?:[^#]*&)?page=(\d+)/.exec(target)?.[1];
  return Math.max(1, Number(n ?? 1));
}

/** [target] without what follows "#": the file alone. */
export const fileOfTarget = (target: string): string => target.split('#')[0];

/** [target] set to open at page [n] (page 1 needs no words for it). */
export const atPage = (target: string, n: number): string => (n > 1 ? `${fileOfTarget(target)}#page=${n}` : fileOfTarget(target));

/** The size of a page [wide] px wide, in the shape of [page] (any unit); never a card's shape, which would be read as one. */
export function pageBox(page: Size, wide = PAGE_WIDTH): Size {
  const h = Math.max(1, Math.round((wide * page.h) / page.w));
  return { w: wide, h: cardShaped(wide, h) ? h + 2 : h };
}

/** The line of [e] showing its page, [page] in shape. */
export const pageEmbed = (e: Embed, page: Size): Embed => {
  const { w, h } = pageBox(page);
  return { ...e, width: w, height: h };
};

/** The line of [e] as a card again: no size (a "#page=" in the link stays, for the next Show pages). */
export function cardEmbed(e: Embed): Embed {
  const out = { ...e };
  delete out.width;
  delete out.height;
  return out;
}
