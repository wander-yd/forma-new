// Which browser the smoke tests drive. Chromium by default; SMOKE_BROWSER=webkit runs the phone parts on Playwright's WebKit
// (the engine under every browser on an iPhone), which finds drawing and input bugs Chromium hides (see src/note/css.test.ts).
// WebKit has no CDP, so a part that sends touch with Chrome's Input.dispatchTouchEvent skips itself there (NeedsChromium);
// the same part still runs on Chromium. PLAYWRIGHT_CHROMIUM=<path> uses a Chromium already on the machine.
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
