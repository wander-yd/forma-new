// Which browser the smoke tests drive. Chromium by default; SMOKE_BROWSER=webkit runs the phone parts on Playwright's WebKit
// (the engine under every browser on an iPhone), which finds drawing and input bugs Chromium hides (see src/note/css.test.ts).
// WebKit has no CDP, so a part that sends touch with Chrome's Input.dispatchTouchEvent skips itself there (NeedsChromium);
// the same part still runs on Chromium. WebKit also sleeps for real instead of moving a page clock ahead: with the clock, its rendering
// (resize and layout callbacks) did not keep step and the Daywheel keyboard test failed with the app working (the same test passes in real time). PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
import { chromium, webkit } from 'playwright';

export const isWebkit = process.env.SMOKE_BROWSER === 'webkit';
if (process.env.SMOKE_BROWSER && !isWebkit && process.env.SMOKE_BROWSER !== 'chromium') throw new Error(`SMOKE_BROWSER must be chromium or webkit, got ${process.env.SMOKE_BROWSER}`);

export const launch = () => (isWebkit ? webkit.launch() : chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {}));

export class NeedsChromium extends Error {
  constructor() { super('needs Chromium (CDP touch)'); this.name = 'NeedsChromium'; }
}

/** On WebKit, makes asking for a CDP session end the part as skipped, not failed. Call on every page; a no-op on Chromium. */
export function limitPage(page) {
  if (isWebkit) page.context().newCDPSession = async () => { throw new NeedsChromium(); };
  return page;
}

/**
 * The page options of a phone: 411 x 917 CSS px, touch. (What the map treats as a phone is the page's `?mobile`, read by smoke/fake-obsidian.ts, not the browser's mobile emulation, so WebKit takes the same phone path.) WebKit gets no `isMobile`: with it Playwright's touchscreen.tap sends nothing at all there
 * (checked in CI: no touch, pointer or click event reaches the page), and without it a tap sends the whole chain a finger does (touch, pointer, mouse, click).
 */
export const phoneOptions = () => ({ viewport: { width: 411, height: 917 }, hasTouch: true, ...(isWebkit ? {} : { isMobile: true }) });

/**
 * Phone parts that fail on WebKit today, each with why. They still run there; a failure is printed as known and does not fail the job, and a part
 * that passes again fails the job until it is taken off this list (so the list cannot go stale). Found by the WebKit job (N8, 2026-12-15).
 * The cause, seen with a probe page in CI (Playwright's WebKit, a tap with touchscreen.tap): a button whose `pointerdown` calls preventDefault()
 * (to keep the keyboard or the focus where it is; src/mapview/ui.ts, clipboard.ts and obsidian/capturepanel.ts do it) gets pointerdown, touchstart,
 * pointerup and touchend, but never a click, so its action never runs; the same button without preventDefault gets the click.
 * Not confirmed on a real iPhone (there it may well work); if it is the same there, the buttons and the lists of those panels do nothing on an iPhone.
 */
export const WEBKIT_KNOWN = {
  'phone': 'the paste options chip does not open (tap, no click: pointerdown preventDefault)',
  'quick capture (phone)': 'a branch in the # list is not picked, Save does nothing (tap, no click: pointerdown preventDefault)',
  'quick capture formatting and files (phone)': 'the capture panel buttons do nothing (tap, no click: pointerdown preventDefault)',
  'phone card menu: Show note': 'a tap on a card of the phone list opens no menu (tap on a card, the menu comes from the tap\'s pointerup; the cause on WebKit is not found yet)',
  'links to notes (phone)': 'the ← back button does nothing (tap, no click: pointerdown preventDefault)',
  'links in a Node title (phone)': 'the typing bar\'s B, I and link buttons do nothing (tap, no click: pointerdown preventDefault, as every typing bar button)',
};
