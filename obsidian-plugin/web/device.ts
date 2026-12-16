// What the web page decides about the device. No page here, so a test can check it.

/** A phone: the main input is touch and the shorter side of the screen is narrow (the browser's name is not looked at, blind spot 15). */
export function isPhoneScreen(coarsePointer: boolean, width: number, height: number): boolean {
  return coarsePointer && Math.min(width, height) < 800;
}

/** The height the page can use: the visual viewport's (the keyboard being up shrinks it), else the window's. Whole pixels. */
export function visibleHeight(visual: { height: number } | null | undefined, windowHeight: number): number {
  return visual && visual.height > 0 ? Math.floor(visual.height) : windowHeight;
}
