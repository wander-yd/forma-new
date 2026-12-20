// What the web page decides about the device (web/device.ts). Run with `npm test`.

import assert from 'node:assert/strict';
import { isPhoneScreen, visibleHeight } from './device';

assert.equal(isPhoneScreen(true, 412, 915), true, 'a phone: touch and a narrow side');
assert.equal(isPhoneScreen(true, 915, 412), true, 'a phone held sideways is still a phone');
assert.equal(isPhoneScreen(false, 412, 915), false, 'a narrow window on a computer is not a phone');
assert.equal(isPhoneScreen(true, 1280, 800), false, 'a tablet or a touch laptop is not');
assert.equal(isPhoneScreen(true, 799, 1500), true);
assert.equal(isPhoneScreen(true, 800, 1500), false);

assert.equal(visibleHeight({ height: 500 }, 900), 500, 'the keyboard is up: what shows is what is left of the screen');
assert.equal(visibleHeight({ height: 880.4 }, 900), 880, 'whole pixels');
assert.equal(visibleHeight(null, 900), 900, 'no visual viewport: the window');
assert.equal(visibleHeight({ height: 0 }, 900), 900, 'a size that is not there is ignored');
console.log('web device ok');
