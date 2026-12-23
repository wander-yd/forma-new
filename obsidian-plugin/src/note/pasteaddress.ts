// "A web address was just pasted": said on the element it was pasted into, heard by the map view (mapview/linktitles.ts),
// which asks for the page's title.

export const PASTED_ADDRESS = 'forma-pasted-address';

export interface PastedAddress {
  url: string;
  /** Puts the title where it was pasted, while that is still open for typing; false when it is not (the file is looked at then). */
  put?: (title: string) => boolean;
}

export function announceAddress(on: HTMLElement, url: string, put?: PastedAddress['put']): void {
  on.dispatchEvent(new CustomEvent<PastedAddress>(PASTED_ADDRESS, { bubbles: true, detail: { url, put } }));
}
