// Can a passage marked on the phone be found on the computer, and the other way? node marks-test.mjs <obsidian-plugin> <folder with clock.epub, trial-marks.js>
import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { join } from 'node:path';
const [,, SRC, IN] = process.argv; const { chromium } = createRequire(join(SRC, 'package.json'))('playwright');
const br = await chromium.launch(); console.log(br.version());
const p = await br.newPage({ viewport: { width: 1200, height: 800 } }); p.on('pageerror', (e) => console.log('ERR', String(e)));
await p.setContent('<!doctype html><meta charset=utf8><div id=pc style="width:1000px;height:640px"></div><div id=phone style="width:350px"></div>');
await p.addScriptTag({ content: readFileSync(join(IN, 'trial-marks.js'), 'utf8') });
console.log(JSON.stringify(await p.evaluate(async (s) => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = {};
  const k = R.open(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))), v = new R.Pages(document.getElementById('pc'), { cols: 2 });
  const phone = document.getElementById('phone'); const tot = { n: 0, ok: 0, wrong: 0, lost: 0, back: 0, repeated: 0 }; const bad = [];
  for (let c = 0; c < 5; c++) {
    await v.show(k.chapter(c)); const L = M.letters(v.b);
    // The phone: the same chapter without the script text, other line lengths, blanks put in between blocks as a pretty-printed file has.
    phone.replaceChildren(k.chapter(c)); for (const e of phone.querySelectorAll('p,h2')) e.before('\n   ');
    const P = M.letters(phone), sel = getSelection();
    for (let i = 0; i < 200; i++) { const a = Math.floor(rnd() * (P.s.length - 130)), b = a + 4 + Math.floor(rnd() * 110);
      sel.removeAllRanges(); sel.addRange(M.range(P, [a, b])); const said = M.name(phone, sel.getRangeAt(0)); const m = { text: sel.toString(), before: said.before, after: said.after, progression: Math.floor(said.progression * 20) / 20 };
      const q = P.s.slice(a, b), many = L.s.indexOf(q) !== L.s.lastIndexOf(q); tot.n++; if (many) tot.repeated++;
      const f = M.find(L, m); if (!f) { tot.lost++; bad.push(q.slice(0, 30)); } else if (f[0] === a && f[1] === b) tot.ok++; else { tot.wrong++; bad.push([a, b, f, L.s.slice(a - 5, b + 5), m.before.slice(-20), m.after.slice(0, 20)]); }
      const g = M.find(P, M.name(v.b, M.range(L, [a, b]))); if (g && g[0] === a && g[1] === b) tot.back++; } }
  out.tot = tot; out.bad = bad.slice(0, 5);
  // Drawing: pages must not move, and how long it takes.
  phone.remove(); await v.show(k.chapter(1)); v.go(1); const L = M.letters(v.b), pos = () => JSON.stringify([...v.b.querySelectorAll('p')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })), was = pos(), pages = v.b.scrollWidth;
  const st = document.createElement('style'); st.textContent = '::highlight(hy){background:#ffe08a}::highlight(hb){background:#b9dcff}'; v.root.append(st);
  const names = Array.from({ length: 300 }, () => { const a = Math.floor(rnd() * (L.s.length - 80)); return M.name(v.b, M.range(L, [a, a + 8 + Math.floor(rnd() * 60)])); });
  const t0 = performance.now(); const L2 = M.letters(v.b), rs = names.map((m) => M.range(L2, M.find(L2, m))); const t1 = performance.now(); CSS.highlights.set('hy', new Highlight(...rs.slice(0, 200))); CSS.highlights.set('hb', new Highlight(...rs.slice(200))); void v.b.offsetHeight; await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); out.draw = { find300: +(t1 - t0).toFixed(1), paint: +(performance.now() - t1).toFixed(1), moved: was !== pos() || pages !== v.b.scrollWidth, letters: L.s.length };
  // Ruby: what a selection says, and whether it is found.
  const d = document.createElement('div'); d.innerHTML = '<p>他說<ruby>時計<rt>とけい</rt></ruby>壞了，沒有人會修。</p>'; document.body.append(d); const D = M.letters(d), s2 = getSelection(); s2.removeAllRanges(); s2.addRange(M.range(D, [1, 7])); out.ruby = { said: s2.toString(), found: M.findIn(d, { text: s2.toString() })?.toString() };
  // A selection inside the reader's own shadow page.
  const ss = v.root.getSelection?.(); out.shadowSelection = !!ss; return out;
}, readFileSync(join(IN, 'clock.epub')).toString('base64')), null, 1));
await p.screenshot({ path: join(IN, 't.png') }); await br.close();
