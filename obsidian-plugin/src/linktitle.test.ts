// A pasted address takes the page's title (src/linktitle.ts).
import assert from 'node:assert/strict';
import type { PageFetch, WebPage } from './core/platform';
import { bareAt, fetchable, loneAddress, pageTitle, titleOf, titled, titledLink } from './linktitle';
import { readInline } from './note/markdown';

const U = 'https://github.com/wander-yd/forma';

assert.equal(loneAddress(`  ${U}\n`), U);
assert.equal(loneAddress(`see ${U}`), null);
assert.equal(loneAddress(`${U}\n${U}`), null);
assert.equal(loneAddress('mailto:a@b.com'), null);

assert.ok(fetchable(U));
assert.ok(fetchable('https://zh.wikipedia.org/wiki/%E4%B8%AD'));
for (const no of [
  'http://localhost:3000/x', 'http://router/', 'http://nas.local/', 'http://x.home.arpa', 'http://127.0.0.1/', 'http://127.1/', 'http://0x7f000001/',
  'http://10.1.2.3/', 'http://192.168.1.1/', 'http://172.20.0.1/', 'http://169.254.169.254/latest', 'http://100.64.0.1', 'http://[::1]/',
  'http://user:pw@example.com/', 'https://example.com/a.pdf', 'https://example.com/v.MP4?x=1', 'ftp://example.com/',
]) assert.ok(!fetchable(no), no);
assert.ok(fetchable('http://172.32.0.1/'));

const page = (html: string | Uint8Array, type = 'text/html; charset=utf-8', status = 200): WebPage =>
  ({ status, type, length: 0, bytes: typeof html === 'string' ? new TextEncoder().encode(html) : html });

assert.equal(pageTitle(page('<html><head><title>\n  Forma &ndash; GitHub &amp; more &#x4E2D;\n</title></head>')), 'Forma – GitHub & more 中');
assert.equal(pageTitle(page('<!-- <title>no</title> --><script>"<title>no</title>"</script><title>Yes</title>')), 'Yes');
assert.equal(pageTitle(page('<meta property="og:title" content="It\'s here">')), "It's here");
assert.equal(pageTitle(page('<title>  </title>')), null);
assert.equal(pageTitle(page('<title>[PR] a | b\u202e</title>')), '(PR) a – b');
assert.equal([...pageTitle(page(`<title>${'长'.repeat(400)}</title>`))!].length, 150);
// Chinese pages in their own encodings: named by the header, or by the page itself.
const gbk = new Uint8Array([...new TextEncoder().encode('<title>'), 0xd6, 0xd0, 0xce, 0xc4, ...new TextEncoder().encode('</title>')]);
assert.equal(pageTitle(page(gbk, 'text/html; charset=GBK')), '中文');
const meta = new Uint8Array([...new TextEncoder().encode('<meta charset="gb2312">'), ...gbk]);
assert.equal(pageTitle(page(meta, 'text/html')), '中文');

// The link written reads back as the title and the address, whatever the title holds.
for (const title of ['Forma – GitHub', 'a * b _c_ `d` <e> ~~f~~ == g', '# 1 @x #y !1 ^z', 'x \\ y']) {
  for (const url of [U, 'https://en.wikipedia.org/wiki/A_(b)', 'https://a.com/?q=a_b*c']) {
    const runs = readInline(titledLink(title, url));
    assert.deepEqual(runs.map((r) => [r.text, r.href]), [[title, url]], `${title} ${url}`);
  }
}

assert.deepEqual(bareAt(`${U} and (${U}).\n看${U}`, U).map((a) => a.from), [0, U.length + 6, 2 * U.length + 10]);
assert.deepEqual(bareAt(`[x](${U}) <${U}> ${U}/more ${U}?a=1 ![${U}](${U})`, U), []);
assert.equal(titled(`- a ${U}, b`, U, '[F](u)'), '- a [F](u), b');
// A note editor writes a pasted address as [url](url): that is the address too.
for (const url of [U, 'https://a.com/x_(y)?q=a_b*c']) assert.equal(titled(`x ${titledLink(url, url)} y`, url, 'T'), 'x T y', url);

// Code stays as written; only the last [n] are changed when asked.
assert.equal(titled(`\`\`\`\ncurl ${U}\n\`\`\`\nsee \`${U} x\` ${U}`, U, 'T'), `\`\`\`\ncurl ${U}\n\`\`\`\nsee \`${U} x\` T`);
assert.equal(titled(`${U} ${U}`, U, 'T', 1), `${U} T`);

// Fetching: what is asked, and what comes of each answer.
const asked: string[] = [];
const server = (head: WebPage | Error, get: WebPage | Error): PageFetch => async (_url, method) => {
  asked.push(method);
  const a = method === 'HEAD' ? head : get;
  if (a instanceof Error) throw a;
  return a;
};
const ok = page('<title>T</title>');
void (async () => {
  assert.equal(await titleOf(server(ok, ok), U), 'T');
  assert.equal(await titleOf(server(new Error('no HEAD'), ok), U), 'T');
  assert.equal(await titleOf(server(page('', 'text/html', 405), ok), U), 'T');
  asked.length = 0;
  assert.equal(await titleOf(server(page('', 'application/octet-stream'), ok), U), null);
  assert.equal(await titleOf(server({ ...ok, length: 9e9 }, ok), U), null);
  assert.deepEqual(asked, ['HEAD', 'HEAD']);
  assert.equal(await titleOf(server(ok, page('<title>Not found</title>', 'text/html', 404)), U), null);
  assert.equal(await titleOf(server(new Error('offline'), new Error('offline')), U), null);
  assert.equal(await titleOf(() => new Promise<never>(() => {}), U, async () => null), null); // too slow
  asked.length = 0;
  assert.equal(await titleOf(server(ok, ok), 'http://192.168.0.1/'), null);
  assert.deepEqual(asked, []);
})();
