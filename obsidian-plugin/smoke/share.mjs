// The pictures of a shared copy (docs/design/share-link.md, S1; src/share/pictures.ts), saved again by a real browser:
// where a photo was taken and what was cropped away are not in the file. (The words and Nodes: src/share/copy.test.ts.)
// WebKit runs the parts named "phone" only: Safari writes EXIF into its JPEGs by itself.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

export async function shareChecks({ part, open, same }) {
  /** A photo as a phone saves it: lying on its side (400 x 200 points, turned a quarter: 200 x 400), with a place, and words at its end. */
  const photo = (m) => m(async () => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 200;
    const x = c.getContext('2d');
    x.fillStyle = '#f00'; x.fillRect(0, 0, 200, 200); // (upright: the upper half)
    x.fillStyle = '#00f'; x.fillRect(200, 0, 200, 200);
    const plain = new Uint8Array(await (await new Promise((done) => c.toBlob(done, 'image/jpeg', 0.95))).arrayBuffer());
    const ascii = (s) => [...s].map((ch) => ch.charCodeAt(0));
    // EXIF: one entry, orientation 6 (turn a quarter to the right); then what a camera adds.
    const body = [...ascii('Exif'), 0, 0, ...ascii('MM'), 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, ...ascii('SECRET gps 1.3521 N')];
    const exif = [0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
    return [...plain.slice(0, 2), ...exif, ...plain.slice(2), ...ascii('SECRET at the end')];
  });
  /** Its size, some points of it, and which segments or chunks the file has. */
  const look = (m, bytes) => m(async (b) => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(b)]));
    const c = document.createElement('canvas');
    c.width = bitmap.width; c.height = bitmap.height;
    const x = c.getContext('2d');
    x.drawImage(bitmap, 0, 0);
    const at = (fx, fy) => { const [r, g, bl, a] = x.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data; return a < 128 ? 'none' : r > 180 && bl < 90 ? 'red' : bl > 180 && r < 90 ? 'blue' : `${r},${g},${bl}`; };
    const text = b.map((v) => String.fromCharCode(v)).join('');
    return { w: c.width, h: c.height, top: at(0.5, 0.1), bottom: at(0.5, 0.9), extra: ['SECRET', 'Exif', 'ICC_PROFILE', 'tEXt', 'eXIf', 'http'].filter((s) => text.includes(s)) };
  }, bytes);
  const shared = (m, name, path, crop, bytes) => m(([n, p, c, b]) => map.sharedPicture(n, p, c, b), [name, path, crop, bytes]);

  await part('shared pictures hold only what is seen (phone)', async () => {
    const { page, m } = await open(true);
    const from = await photo(m);
    const whole = await shared(m, '1.jpg', 'a/photo.JPG', null, from);
    same(await look(m, whole), { w: 200, h: 400, top: 'red', bottom: 'blue', extra: [] }, 'a photo stands upright and has no place in it');
    const cut = await shared(m, '2.jpg', 'a/photo.jpg', { l: 0, t: 0.5, r: 0, b: 0 }, from);
    same(await look(m, cut), { w: 200, h: 200, top: 'blue', bottom: 'blue', extra: [] }, 'what was cropped away is not in the file');

    const big = await m(async () => { const c = document.createElement('canvas'); c.width = 3000; c.height = 600; return [...new Uint8Array(await (await new Promise((done) => c.toBlob(done))).arrayBuffer())]; });
    const small = await look(m, await shared(m, '3.png', 'big.webp', null, big));
    same([small.w, small.h, small.top], [2560, 512, 'none'], 'a large picture is made smaller, and see-through stays so');

    const clear = await m(async () => { const c = document.createElement('canvas'); c.width = 20; c.height = 20; return [...new Uint8Array(await (await new Promise((done) => c.toBlob(done))).arrayBuffer())]; });
    same((await look(m, await shared(m, '6.jpg', 'logo.jpg', null, clear))).top, '255,255,255', 'a see-through picture that is called a photo gets a white back, not a black one');

    const svg = [...'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><!-- SECRET --><rect width="40" height="20" fill="#f00"/></svg>'].map((c) => c.charCodeAt(0));
    same(await look(m, await shared(m, '4.png', 'logo.svg', null, svg)), { w: 1600, h: 800, top: 'red', bottom: 'red', extra: [] }, 'a drawing becomes points, sharp enough to look at closely');

    same(await shared(m, '5.png', 'no-picture.png', null, [1, 2, 3, 4]), null, 'what the browser cannot read does not go');
    await page.close();
  });

  // Every device and the friend's browser must read what another one sealed: Node's own cipher here, the browser's there.
  await part('sealing for a share is the same in every browser (phone)', async () => {
    const { page, m } = await open(true);
    const main = randomBytes(32), id = 'AAAAAAAAAAAAAAAAAAAAAA', what = 'head/1';
    const key = Buffer.from(['link/' + id, 'seal'].reduce((from, name) => new Uint8Array(hkdfSync('sha256', from, '', `forma share 1/${name}`, 32)), main));
    const iv = randomBytes(12), to = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(`${id}/${what}`));
    const sealed = Buffer.concat([iv, to.update('Kyoto 京都'), to.final(), to.getAuthTag()]);
    const got = await m(([k, i, w, b]) => map.reseal(k, i, w, b), [[...main], id, what, [...sealed]]);
    same(got.words, 'Kyoto 京都', 'the browser opens what was sealed elsewhere');
    const again = Buffer.from(got.again), from = createDecipheriv('aes-256-gcm', key, again.subarray(0, 12)).setAAD(Buffer.from(`${id}/${what}`)).setAuthTag(again.subarray(-16));
    same(from.update(again.subarray(12, -16), undefined, 'utf8') + from.final('utf8'), 'Kyoto 京都', 'and what it seals is opened elsewhere');
    await page.close();
  });
}
