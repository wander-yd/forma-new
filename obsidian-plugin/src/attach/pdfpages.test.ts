// When PDFs are opened, drawn, closed and dropped (attach/pdfpages.ts), with a stand-in for PDF.js and a clock moved by
// hand. The real PDF.js, with real files, is checked in smoke/pdf-pages.mjs. Run with `npm test`.
import assert from 'node:assert/strict';
import { type PdfAsk, type PdfPaper, type PdfPlace, type PdfShown, PdfPages, pdfPixels, troubleText } from './pdfpages';
import { obsidianPdf, pdfData } from '../obsidian/pdf';

/** Lets everything that waits only for each other run. */
const rest = async (): Promise<void> => { for (let i = 0; i < 5; i++) await new Promise((r) => { setImmediate(r); }); };
const named = (name: string): Error => Object.assign(new Error(name), { name });

interface Setup { phone?: boolean; pages?: Record<string, number>; size?: { w: number; h: number } }
function setup({ phone = false, pages = {}, size = { w: 600, h: 800 } }: Setup = {}) {
  let now = 0;
  const timers = new Set<{ at: number; f: () => void }>();
  /** What happened, in order: "open a", "a3" (page 3 drawn, "a3!" sharp), "cancel a3", "close a". */
  const log: string[] = [];
  const urls = new Set<string>();
  const w = {
    log, urls, open: new Set<string>(), most: 0, given: [] as Record<string, unknown>[], intents: new Set<unknown>(),
    /** How often a file was read. */ reads: 0, slowRead: null as Promise<void> | null, slowClose: null as Promise<void> | null,
    /** Set to make something go wrong or wait: by file, or by file and page. */
    bad: {} as Record<string, Error | 'hang'>, noKit: false, noRead: false as boolean | string, frames: true, apple: false, held: null as Promise<void> | null, heldJpeg: null as Promise<void> | null, wake: [] as (() => void)[],
    pass: async (ms: number): Promise<void> => {
      for (const end = now + ms; ;) {
        await rest();
        const t = [...timers].filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!t) { now = end; return; }
        now = Math.max(now, t.at);
        timers.delete(t);
        t.f();
      }
    },
  };
  const goes = async (key: string): Promise<void> => {
    if (w.held) await w.held;
    const b = w.bad[key];
    if (b === 'hang') await new Promise(() => undefined);
    if (b) throw b as Error;
  };
  const paper: PdfPaper = {
    canvas: (cw, ch) => ({ width: cw, height: ch, getContext: () => ({}), drawn: '' }) as unknown as HTMLCanvasElement,
    picture: async (c) => { if (w.heldJpeg) await w.heldJpeg; const u = `blob:${(c as unknown as { drawn: string }).drawn}#${log.length}`; urls.add(u); return u; },
    drop: (u) => { assert.ok(urls.delete(u), `${u} is dropped once`); },
    later: (ms, f) => { const t = { at: now + ms, f }; timers.add(t); return () => { timers.delete(t); }; },
    frames: async () => w.frames,
    awake: (f) => { if (w.frames) void Promise.resolve().then(f); else w.wake.push(f); },
    apple: () => w.apple,
  };
  const pdf = new PdfPages({
    phone, paper,
    read: async (path) => { w.reads++; if (w.slowRead) await w.slowRead; if (w.noRead === path) await new Promise(() => undefined); if (w.noRead === true) throw new Error('gone'); return new TextEncoder().encode(path); },
    source: async () => {
      if (w.noKit) throw new Error('no PDF.js');
      return { data: 'app://x/lib/pdfjs/', lib: { getDocument: (from) => {
        const file = new TextDecoder().decode(from.data);
        w.given.push(from);
        log.push(`open ${file}`);
        w.open.add(file);
        w.most = Math.max(w.most, w.open.size);
        return {
          destroy: async () => { if (w.slowClose) await w.slowClose; log.push(`close ${file}`); w.open.delete(file); },
          promise: goes(file).then(() => ({
            numPages: pages[file] ?? 9,
            getPage: async (n: number) => ({
              getViewport: ({ scale }: { scale: number }) => ({ width: size.w * scale, height: size.h * scale }),
              cleanup: () => undefined,
              render: (o: Record<string, unknown>) => {
                const canvas = o.canvas as { width: number; drawn: string }, name = `${file}${n}${canvas.width > 800 ? '!' : ''}`;
                w.intents.add(o.intent);
                let stop: (e: Error) => void = () => undefined, off = false;
                const stopped = new Promise<never>((_, fail) => { stop = fail; });
                return {
                  cancel: () => { off = true; log.push(`cancel ${name}`); stop(named('RenderingCancelledException')); },
                  promise: Promise.race([goes(name).then(() => { if (off) return; canvas.drawn = name; log.push(name); }), stopped]),
                };
              },
            }),
          })),
        };
      } } };
    },
  });
  /** A place as a screen has one: it asks again when it is told. */
  const spot = (a: PdfAsk | null): { place: PdfPlace; now: PdfShown; told: number; want(a: PdfAsk | null): PdfShown } => {
    const s = {
      told: 0, last: a, now: null as unknown as PdfShown,
      place: pdf.place(() => { s.told++; s.now = s.place.want(s.last); }),
      want: (next: PdfAsk | null): PdfShown => { s.last = next; return (s.now = s.place.want(next)); },
    };
    s.want(a);
    return s;
  };
  return { ...w, w, pdf, spot };
}
const ask = (path: string, page = 1, more: Partial<PdfAsk> = {}): PdfAsk => ({ path, stamp: '1', bytes: 1000, page, ...more });
const drawn = (s: { now: PdfShown }): string | null => s.now.picture && s.now.picture.url.replace(/^blob:|#.*/g, '');

const tests: Record<string, () => Promise<void>> = {
  'how big a page is drawn': async () => {
    const a4 = { w: 595.28, h: 841.89 };
    assert.deepEqual([pdfPixels(a4, false), pdfPixels(a4, true)], [{ w: 800, h: 1131 }, { w: 1600, h: 2262 }]);
    for (const s of [{ w: 100, h: 90000 }, { w: 90000, h: 100 }, { w: 3000, h: 9000 }, { w: 0.5, h: 0.5 }]) for (const sharp of [false, true]) {
      const px = pdfPixels(s, sharp);
      assert.ok(px.w >= 1 && px.h >= 1 && px.w * px.h <= 4_010_000 && px.h <= 8192 && px.w <= 1600, JSON.stringify([s, px]));
    }
  },

  'a page is drawn once, and the PDF is closed when nobody turns a page': async () => {
    const t = setup(), a = t.spot(ask('a', 3));
    assert.deepEqual(a.now, { picture: null, page: 3, pages: null, size: null, trouble: null }, 'nothing yet');
    await rest();
    assert.deepEqual([drawn(a), a.now.pages, a.now.size, a.told], ['a3', 9, { w: 600, h: 800 }, 1]);
    for (let i = 0; i < 5; i++) a.want(ask('a', 3));
    await t.pass(4000);
    a.want(ask('a', 4));
    await rest();
    await t.pass(4000);
    assert.deepEqual(t.log, ['open a', 'a3', 'a4'], 'turned within a few seconds: still open');
    await t.pass(2000);
    a.want(ask('a', 3));
    await rest();
    assert.deepEqual([t.log, drawn(a)], [['open a', 'a3', 'a4', 'close a'], 'a3'], 'turned back: the picture is still there');
  },

  'what PDF.js is told': async () => {
    const t = setup();
    t.spot(ask('a'));
    await rest();
    const { data, ...o } = t.given[0];
    assert.ok(data);
    assert.deepEqual(o, { isEvalSupported: false, useWorkerFetch: false, verbosity: 0, cMapUrl: 'app://x/lib/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: 'app://x/lib/pdfjs/standard_fonts/', wasmUrl: 'app://x/lib/pdfjs/wasm/' });
    assert.deepEqual([...t.intents], ['display']);
    t.w.frames = false;
    t.spot(ask('a', 2));
    await rest();
    assert.deepEqual([...t.intents], ['display', 'print'], 'a window without frames');
    const iphone = setup({ phone: true });
    iphone.w.apple = true;
    iphone.spot(ask('a'));
    await rest();
    assert.equal(iphone.given[0].isImageDecoderSupported, false, 'on an iPhone it reads JPEGs itself');
  },

  'few are open at a time, each once for all its pages': async () => {
    for (const [phone, most] of [[true, 1], [false, 2]] as const) {
      const t = setup({ phone });
      const all = ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd'].map((f, i) => t.spot(ask(f, 1 + (i >> 2))));
      await rest();
      assert.deepEqual(all.map(drawn), ['a1', 'b1', 'c1', 'd1', 'a2', 'b2', 'c2', 'd2']);
      assert.equal(t.w.most, most, phone ? 'phone' : 'desktop');
      assert.equal(t.log.filter((l) => l.startsWith('open')).length, 4);
      await t.pass(6000);
      assert.equal(t.open.size, 0, 'none is left open');
    }
  },

  'two places on one page share its picture': async () => {
    const t = setup(), a = t.spot(ask('a')), b = t.spot(ask('a'));
    await rest();
    assert.ok(a.now.picture && a.now.picture.url === b.now.picture?.url);
    assert.deepEqual(t.log, ['open a', 'a1']);
  },

  'what covers the screen is drawn first, and sharp whatever the other places hold': async () => {
    const t = setup({ phone: true, pages: { a: 16 } });
    // 16 pages of 800 px fill most of a phone's 60 MB: one more sharp one would not fit beside them.
    Array.from({ length: 16 }, (_, i) => t.spot(ask('a', i + 1)));
    await t.pass(1000);
    const plain = t.spot(ask('b', 1, { sharp: true }));
    await t.pass(1000);
    assert.deepEqual([drawn(plain), t.log.includes('b1!')], ['b1', false], 'no room for it sharp');
    let go = (): void => undefined;
    t.w.held = new Promise((r) => { go = r; });
    const behind = [t.spot(ask('c')), t.spot(ask('d'))];
    const full = t.spot(ask('e', 1, { sharp: true, front: true }));
    await rest();
    t.w.held = null;
    go();
    await rest();
    const at = (name: string): number => t.log.indexOf(name);
    assert.ok(at('e1!') > 0 && at('e1!') < at('d1'), `sharp, and before the blank page asked earlier (${t.log})`);
    assert.deepEqual([drawn(full), behind.map(drawn)], ['e1!', ['c1', 'd1']]);
  },

  'pages passed by are not drawn, and the page before stays in sight': async () => {
    const t = setup({ phone: true }), a = t.spot(ask('a'));
    await rest();
    let go = (): void => undefined;
    t.w.held = new Promise((r) => { go = r; });
    a.want(ask('a', 2));
    await rest();
    for (const n of [3, 4, 5]) assert.deepEqual([a.want(ask('a', n)).picture?.page, a.now.page], [1, n], 'page 1 until the new one is there');
    go();
    t.w.held = null;
    await rest();
    assert.deepEqual([t.log, drawn(a)], [['open a', 'a1', 'cancel a2', 'a5'], 'a5']);
  },

  'a page turned to while the one before becomes a picture does not wait for it': async () => {
    // (A busy Chromium can take 10 s to make a sharp JPEG, and the PDF is not used for that.)
    const t = setup({ phone: true }), full = { sharp: true, front: true }, a = t.spot(ask('a', 1, { front: true }));
    await rest();
    let done = (): void => undefined;
    t.w.heldJpeg = new Promise((r) => { done = r; });
    a.want(ask('a', 1, full));
    await rest();
    t.w.heldJpeg = null;
    a.want(ask('a', 7, full));
    await t.pass(1000);
    assert.deepEqual(t.log, ['open a', 'a1', 'a1!', 'a7', 'a7!']);
    assert.equal(drawn(a), 'a7!');
    done();
    await rest();
    assert.equal(drawn(a), 'a7!', 'the late picture does not take its place');
  },

  'while pages are slow to become pictures: none twice, one more at most and only for full screen, the PDF stays open': async () => {
    const t = setup({ phone: true });
    let done = (): void => undefined;
    t.w.heldJpeg = new Promise((r) => { done = r; });
    const page = (n: number): PdfAsk => ask('a', n, { front: true });
    const a = t.spot(page(1));
    await t.pass(1000);
    const b = t.spot(page(1));
    await t.pass(1000);
    assert.deepEqual(t.log, ['open a', 'a1'], 'the same page for another place is not drawn again');
    const behind = t.spot(ask('a', 5));
    await t.pass(1000);
    assert.deepEqual(t.log, ['open a', 'a1'], 'a page on the space waits its turn');
    behind.want(null);
    a.want(page(2));
    b.want(page(2));
    await t.pass(1000);
    a.want(page(3));
    b.want(page(3));
    await t.pass(1000);
    assert.deepEqual(t.log, ['open a', 'a1', 'a2'], 'a third waits until one of the two is a picture');
    let go = (): void => undefined;
    t.w.held = new Promise((r) => { go = r; });
    done();
    await t.pass(6000);
    assert.deepEqual(t.log, ['open a', 'a1', 'a2'], 'the page being drawn keeps its PDF open');
    go();
    await rest();
    assert.deepEqual([t.log, drawn(a), drawn(b)], [['open a', 'a1', 'a2', 'a3'], 'a3', 'a3']);
  },

  'pressed on and back while the page became a picture: it is shown': async () => {
    const t = setup(), a = t.spot(ask('a'));
    await rest();
    let go = (): void => undefined;
    t.w.heldJpeg = new Promise((r) => { go = r; });
    a.want(ask('a', 2));
    await rest();
    a.want(ask('a', 3));
    a.want(ask('a', 2));
    t.w.heldJpeg = null;
    go();
    await rest();
    assert.deepEqual([drawn(a), t.log], ['a2', ['open a', 'a1', 'a2']]);
  },

  'a PDF that takes long does not hold up the others once it is out of sight': async () => {
    for (const where of ['read', 'open'] as const) {
      const t = setup({ phone: true }), a = t.spot(null);
      if (where === 'read') t.w.noRead = 'a'; else t.w.bad.a = 'hang';
      a.want(ask('a'));
      await rest();
      const b = t.spot(ask('b'));
      a.want(null);
      await t.pass(3000);
      assert.deepEqual([drawn(b), t.open.has('a')], ['b1', false], where);
      t.w.noRead = false; delete t.w.bad.a;
      a.want(ask('a'));
      await rest();
      assert.deepEqual([a.now.trouble, drawn(a)], [null, 'a1'], 'and it is no trouble of the PDF');
    }
  },

  'out of sight: nothing is drawn': async () => {
    const t = setup({ phone: true }), a = t.spot(ask('a')), b = t.spot(ask('b'));
    assert.equal(b.want(null).picture, null);
    a.place.close();
    await t.pass(6000);
    assert.ok(!t.log.some((l) => /^[ab]\d/.test(l)) && t.open.size === 0, t.log.join());
  },

  'a page after the end is the last one': async () => {
    const t = setup({ pages: { a: 4 } }), a = t.spot(ask('a', 50)), b = t.spot(ask('a', -2));
    await rest();
    assert.deepEqual([drawn(a), a.now.page, a.now.pages, drawn(b)], ['a4', 4, 4, 'a1']);
  },

  'sharp comes after the blank places, and only when it fits': async () => {
    const t = setup({ phone: true }), a = t.spot(ask('a', 1, { sharp: true })), b = t.spot(ask('b'));
    await rest();
    assert.deepEqual([t.log.filter((l) => !/open|close/.test(l)), drawn(a), drawn(b)], [['a1', 'b1', 'a1!'], 'a1!', 'b1']);
    assert.deepEqual([a.want(ask('a')).picture?.w, t.log[t.log.length - 1]], [800, 'a1!'], 'zoomed out: the light one again');
    // 1600 x 2133 is 13.7 MB: with 15 other pages in sight (3.4 MB each) there is no room for it on a phone.
    for (let i = 0; i < 15; i++) t.spot(ask(`f${i}`));
    await rest();
    const c = t.spot(ask('c', 1, { sharp: true }));
    await rest();
    assert.equal(drawn(c), 'c1');
  },

  'the pictures looked at longest ago go, those in sight stay': async () => {
    const t = setup({ phone: true, pages: { a: 100 } }), a = t.spot(ask('a', 1)), b = t.spot(ask('a', 2));
    for (let n = 3; n <= 40; n++) { b.want(ask('a', n)); await rest(); }
    // 60 MB holds 18 pages of 800 x 1066.
    assert.equal(t.urls.size, 18);
    assert.ok(t.urls.has(a.now.picture!.url) && t.urls.has(b.now.picture!.url));
    const before = t.log.length;
    b.want(ask('a', 30));
    await rest();
    assert.equal(t.log.length, before, 'page 30 was still there');
    b.want(ask('a', 3));
    await rest();
    assert.deepEqual([drawn(b), t.log.slice(before)], ['a3', ['a3']], 'page 3 is drawn again');
    // More in sight than fits: all are shown all the same, and nothing is drawn over and over.
    const many = Array.from({ length: 30 }, (_, i) => t.spot(ask('a', 50 + i)));
    await rest();
    assert.ok(many.every((s, i) => drawn(s) === `a${50 + i}`));
    const now = t.log.length;
    await t.pass(4000);
    assert.equal(t.log.length, now);
  },

  'a changed file is read again, the old page in sight until then': async () => {
    const t = setup(), a = t.spot(ask('a', 2));
    await rest();
    const old = a.now.picture!.url;
    assert.equal(a.want(ask('a', 2, { stamp: '2' })).picture?.url, old);
    await rest();
    assert.ok(a.now.picture && a.now.picture.url !== old);
    assert.equal(t.log.filter((l) => l === 'open a').length, 2);
    // Half synced: it is damaged now, and fine once the rest has come.
    t.w.bad.a = named('InvalidPDFException');
    a.want(ask('a', 2, { stamp: '3' }));
    await rest();
    assert.deepEqual([a.now.trouble, a.now.picture], ['damaged', null]);
    delete t.w.bad.a;
    a.want(ask('a', 2, { stamp: '4' }));
    await rest();
    assert.deepEqual([a.now.trouble, drawn(a)], [null, 'a2']);
  },

  'a file that goes back to an earlier version': async () => {
    const t = setup({ pages: { a: 3 } }), a = t.spot(ask('a', 2));
    await rest();
    a.want(ask('a', 2, { stamp: '2' }));
    await rest();
    a.want(ask('a', 2, { sharp: true }));
    await rest();
    assert.deepEqual([a.now.pages, a.now.size, drawn(a)], [3, { w: 600, h: 800 }, 'a2!']);
  },

  'drawn for printing while the window had no frames: drawn again as it looks once it has': async () => {
    const t = setup();
    t.w.frames = false;
    const a = t.spot(ask('a', 1, { sharp: true })), b = t.spot(ask('a', 2));
    await rest();
    const first = b.now.picture!.url;
    assert.deepEqual([drawn(a), [...t.intents], t.w.wake.length], ['a1!', ['print'], 1]);
    t.w.frames = true;
    t.w.intents.clear();
    for (const f of t.w.wake.splice(0)) f();
    assert.equal(b.want(ask('a', 2)).picture?.url, first, 'in sight until then');
    await rest();
    assert.deepEqual([drawn(a), drawn(b), [...t.intents]], ['a1!', 'a2', ['display']]);
    assert.ok(b.now.picture!.url !== first && !t.urls.has(first));
    const n = t.log.length;
    await t.pass(4000);
    assert.equal(t.log.length, n, 'once');
  },

  'drawn again while a place turns on: no place is left with a picture that was given back': async () => {
    const t = setup();
    t.w.frames = false;
    const a = t.spot(ask('a')), b = t.spot(ask('a'));
    await rest();
    let go = (): void => undefined;
    t.w.heldJpeg = new Promise((r) => { go = r; });
    t.w.frames = true;
    for (const f of t.w.wake.splice(0)) f();
    await rest();
    b.want(ask('a', 2));
    t.w.held = new Promise(() => undefined); // page 2 takes its time
    t.w.heldJpeg = null;
    go();
    await rest();
    for (const s of [a, b]) assert.ok(s.now.picture && t.urls.has(s.now.picture.url), drawn(s) ?? 'none');
    assert.equal(t.urls.size, 1);
    t.pdf.close();
    assert.equal(t.urls.size, 0);
  },

  'out of sight and straight back while it is read: it is read once': async () => {
    const t = setup({ phone: true }), a = t.spot(null);
    let go = (): void => undefined;
    t.w.slowRead = new Promise((r) => { go = r; });
    a.want(ask('a'));
    await t.pass(500);
    a.want(null);
    await t.pass(200);
    a.want(ask('a'));
    await t.pass(4000);
    go();
    await rest();
    assert.deepEqual([t.w.reads, drawn(a)], [1, 'a1']);
    // Out of sight for good after that: it is still given up.
    t.w.slowRead = new Promise(() => undefined);
    a.want(ask('b'));
    await rest();
    a.want(null); a.want(ask('b')); a.want(null);
    await t.pass(2500);
    a.want(null); a.want(ask('b'));
    await rest();
    a.want(null);
    t.w.slowRead = null;
    a.want(ask('c'));
    await t.pass(2500);
    assert.equal(drawn(a), 'c1');
  },

  'the version before comes back while its page is drawn': async () => {
    const t = setup(), a = t.spot(ask('a'));
    let go = (): void => undefined;
    t.w.heldJpeg = new Promise((r) => { go = r; });
    await rest();
    a.want(ask('a', 1, { stamp: '2' }));
    a.want(ask('a'));
    t.w.heldJpeg = null;
    go();
    await rest();
    assert.deepEqual([drawn(a), a.now.pages, a.now.size], ['a1', 9, { w: 600, h: 800 }]);
  },

  'a password, a damaged file, one that is too big: said once, not tried again': async () => {
    const t = setup({ phone: true });
    t.w.bad.p = named('PasswordException');
    t.w.bad.d = named('InvalidPDFException');
    const p = t.spot(ask('p')), d = t.spot(ask('d')), big = t.spot(ask('big', 1, { bytes: 101 * 1024 * 1024 }));
    assert.equal(big.now.trouble, 'toobig', 'known without reading it');
    await rest();
    assert.deepEqual([p.now.trouble, d.now.trouble, t.open.size], ['password', 'damaged', 0]);
    await t.pass(200_000);
    for (const s of [p, d, big]) s.place.want(null);
    p.want(ask('p')); d.want(ask('d')); big.want(ask('big', 1, { bytes: 101 * 1024 * 1024 }));
    await rest();
    assert.deepEqual([t.log.filter((l) => l.startsWith('open')).length, p.now.trouble, d.now.trouble, big.now.trouble], [2, 'password', 'damaged', 'toobig']);
    assert.equal(troubleText('password'), 'This PDF has a password.');
  },

  'trouble that may pass is tried again after a minute': async () => {
    for (const [what, why] of [['noKit', 'noreader'], ['noRead', 'unread']] as const) {
      const t = setup(), a = t.spot(null);
      t.w[what] = true;
      a.want(ask('a'));
      await rest();
      assert.equal(a.now.trouble, why);
      t.w[what] = false;
      a.want(ask('a'));
      await rest();
      assert.equal(a.now.trouble, why, 'not at every draw');
      await t.pass(61_000);
      a.want(ask('a'));
      await rest();
      assert.deepEqual([a.now.trouble, drawn(a)], [null, 'a1']);
    }
  },

  'a page that is too heavy leaves the other pages of its PDF': async () => {
    const t = setup({ phone: true }), a = t.spot(ask('a'));
    await rest();
    t.w.bad.a2 = 'hang';
    a.want(ask('a', 2));
    await t.pass(61_000);
    assert.equal(a.now.trouble, 'page', 'it did open: only this page is the trouble');
    a.want(ask('a', 3));
    await rest();
    assert.deepEqual([drawn(a), a.now.trouble], ['a3', null]);
    // Its slowness is its own: after it, a phone that is busy for once still gives another page, and opening, a second try.
    for (const slow of ['a5', 'a']) {
      const u = setup({ phone: true }), b = u.spot(null);
      u.w.bad.a4 = 'hang';
      b.want(ask('a', 4));
      await u.pass(61_000);
      assert.equal(b.now.trouble, 'page');
      u.w.bad[slow] = 'hang';
      b.want(ask('a', 5));
      await rest();
      delete u.w.bad[slow];
      await u.pass(31_000);
      assert.deepEqual([drawn(b), b.now.trouble], ['a5', null], `slow once: ${slow}`);
    }
    // Slow once long ago, and other pages drawn since: that is forgotten.
    const v = setup({ phone: true }), c = v.spot(null);
    for (const other of [5, 6]) {
      v.w.bad.a4 = 'hang';
      c.want(ask('a', 4));
      await v.pass(31_000);
      c.want(ask('a', other));
      await v.pass(100);
      assert.deepEqual([drawn(c), c.now.trouble], [`a${other}`, null]);
    }
    c.want(ask('a', 4));
    await rest();
    delete v.w.bad.a4;
    await v.pass(31_000);
    assert.equal(drawn(c), 'a4');
  },

  'a PDF that is still closing counts as open': async () => {
    const t = setup({ phone: true }), a = t.spot(ask('a')), b = t.spot(null);
    let go = (): void => undefined;
    t.w.bad.a = 'hang';
    await rest();
    t.w.slowClose = new Promise((r) => { go = r; });
    a.want(null);
    b.want(ask('b'));
    await t.pass(100);
    assert.deepEqual(t.log, ['open a'], 'b waits for a to be gone');
    go();
    await rest();
    assert.deepEqual([t.log, t.w.most], [['open a', 'close a', 'open b', 'b1'], 1]);
    t.w.slowClose = new Promise(() => undefined); // one that never closes holds the next up for a second only
    b.want(null);
    await t.pass(6000);
    a.want(ask('c'));
    await t.pass(1500);
    assert.equal(drawn(a), 'c1');
  },

  'slow once: one more try; twice: it says so, and the others are not held up': async () => {
    const t = setup({ phone: true });
    t.w.bad.a = 'hang';
    const a = t.spot(ask('a'));
    await rest();
    const b = t.spot(ask('b'));
    await t.pass(31_000);
    assert.deepEqual([a.now.trouble, drawn(b)], [null, 'b1']);
    await t.pass(31_000);
    assert.deepEqual([a.now.trouble, t.log.filter((l) => l === 'open a').length, t.open.size], ['slow', 2, 0]);
    // The phone slept in the middle of a page: the second try brings it.
    t.w.bad.c2 = 'hang';
    const c = t.spot(ask('c', 2));
    await rest();
    delete t.w.bad.c2;
    await t.pass(31_000);
    assert.equal(drawn(c), 'c2');
  },

  'a page that cannot be drawn is trouble of that page only': async () => {
    const t = setup();
    t.w.bad.a2 = new Error('bad image');
    t.w.bad['a3!'] = new Error('no memory');
    const a = t.spot(ask('a', 2));
    await rest();
    assert.deepEqual([a.now.trouble, a.now.pages], ['page', 9]);
    a.want(ask('a', 3, { sharp: true }));
    await rest();
    assert.deepEqual([a.now.trouble, drawn(a)], [null, 'a3'], 'not sharp: the light one stays');
    const n = t.log.length;
    a.want(ask('a', 3));
    a.want(ask('a', 3, { sharp: true }));
    await rest();
    assert.equal(t.log.length, n, 'and it is not tried at every zoom');
    delete t.w.bad['a3!'];
    await t.pass(61_000);
    a.want(ask('a', 3, { sharp: true }));
    await rest();
    assert.equal(drawn(a), 'a3!', 'but again after a minute');
  },

  'closed in the middle: every PDF is closed, every picture given back, nobody is told': async () => {
    const t = setup(), a = t.spot(ask('a')), b = t.spot(ask('b'));
    await rest();
    let go = (): void => undefined;
    t.w.held = new Promise((r) => { go = r; });
    a.want(ask('a', 2)); b.want(ask('c'));
    await rest();
    const told = a.told + b.told;
    t.pdf.close();
    go();
    await t.pass(100_000);
    assert.deepEqual([t.open.size, t.urls.size, a.told + b.told], [0, 0, told]);
    assert.equal(a.want(ask('a', 3)).picture, null);
    await rest();
    assert.equal(t.open.size, 0);
  },

  'PDF.js from Obsidian, and where its tables are': async () => {
    const page = 'app://obsidian.md/index.html', here = 'app://obsidian.md/lib/pdfjs/';
    for (const src of [undefined, '', 'blob:app://obsidian.md/123', 'lib/pdfjs/pdf.worker.min.js', '/lib/pdfjs/build/pdf.worker.min.mjs', 'app://obsidian.md/lib/pdfjs/pdf.worker.min.mjs?x']) assert.equal(pdfData(src, page), here, src);
    assert.equal(pdfData('lib/pdfjs/pdf.worker.min.js', 'http://localhost/'), 'http://localhost/lib/pdfjs/', 'a phone');
    const lib = { getDocument: () => undefined, GlobalWorkerOptions: { workerSrc: 'lib/pdfjs/pdf.worker.min.js' } };
    assert.deepEqual(await obsidianPdf(async () => lib, () => page)(), { lib, data: here });
    await assert.rejects(obsidianPdf(async () => undefined, () => page)());
  },
};

let done = false;
process.on('exit', () => { if (!done) { console.error('not ok - PDF pages: a check never ended'); process.exitCode = 1; } });
void (async () => {
  for (const [name, run] of Object.entries(tests)) {
    try { await run(); } catch (e) { console.error(`not ok - PDF pages: ${name}\n`, e); process.exitCode = 1; }
  }
  done = true;
  console.log(`PDF pages: ${Object.keys(tests).length} checks done`);
})();
