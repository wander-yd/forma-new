// Choosing files on a phone (P4, docs/design/phone-notes.md section 3): what each of 📷 🖼 📎 asks the system for, and
// that a choice (or none) comes back as a list. A tiny fake of the page stands in for the browser. Run with `npm test`.

import assert from 'node:assert/strict';
import { PICKS, pickFiles } from './pick-files';

// What the three buttons ask the system picker for.
assert.deepEqual(Object.keys(PICKS), ['camera', 'photos', 'files']);
assert.equal(PICKS.camera.capture, 'environment', '📷 opens the camera');
assert.equal(PICKS.camera.accept, 'image/*', '📷 takes a picture');
assert.equal(PICKS.camera.multiple, false, '📷 takes one picture');
assert.equal(PICKS.photos.accept, 'image/*,video/*', '🖼 shows pictures and videos');
assert.equal(PICKS.photos.capture, undefined, '🖼 is the gallery, not the camera');
assert.equal(PICKS.photos.multiple, true, '🖼 takes several');
assert.equal(PICKS.files.accept, '*/*', '📎 shows every file');
assert.equal(PICKS.files.multiple, true, '📎 takes several');

type Handler = () => void;
function fakePage() {
  const input = {
    type: '', accept: '', multiple: false, hidden: false, files: null as unknown as File[] | null,
    attrs: {} as Record<string, string>, on: {} as Record<string, Handler>, removed: false, clicked: false,
    setAttribute(k: string, v: string) { this.attrs[k] = v; },
    addEventListener(name: string, h: Handler) { this.on[name] = h; },
    click() { this.clicked = true; },
    remove() { this.removed = true; },
  };
  const doc = { createElement: () => input, body: { appendChild: () => undefined } };
  return { input, doc: doc as unknown as Document };
}
const file = (name: string): File => ({ name, size: 3 }) as unknown as File;

(async () => {
  // A choice comes back as a list, and the hidden input goes away.
  {
    const { input, doc } = fakePage();
    const got = pickFiles(doc, 'photos');
    assert.ok(input.clicked, 'the system picker is opened');
    assert.equal(input.type, 'file');
    assert.equal(input.accept, 'image/*,video/*');
    assert.equal(input.multiple, true);
    input.files = [file('a.jpg'), file('b.jpg')];
    input.on.change();
    assert.deepEqual((await got).map((f) => f.name), ['a.jpg', 'b.jpg'], 'both files come back');
    assert.ok(input.removed, 'the hidden input is removed');
  }

  // The camera: the capture hint is set.
  {
    const { input, doc } = fakePage();
    const got = pickFiles(doc, 'camera');
    assert.equal(input.attrs.capture, 'environment', 'the camera is asked for');
    input.files = [file('image.jpg')];
    input.on.change();
    assert.equal((await got).length, 1);
  }

  // Cancelled, or nothing chosen: an empty list, never a hang or an error.
  for (const how of ['cancel', 'change'] as const) {
    const { input, doc } = fakePage();
    const got = pickFiles(doc, 'files');
    input.files = [];
    input.on[how]();
    assert.deepEqual(await got, [], `${how} with nothing chosen: no files`);
    assert.ok(input.removed);
  }
  console.log('pick-files ok');
})().catch((e) => { console.error(e); process.exit(1); });
