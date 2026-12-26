// A ```mermaid block shown as a diagram (docs/design/flowchart.md, M1), drawn by the real Pele as Obsidian 1.15 has it
// (fake-obsidian.ts loadMermaid): in a note box, fitted to its width; a mistake shows the code and the line; in the
// editor the code opens under the diagram; full screen on a desktop and on the phone's note page.
export async function diagramChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(450);
  const GOOD = '```mermaid\nflowchart LR\n  A[Start of the whole thing] --> B{Is it all right?}\n  B -->|Yes| C([Done and dusted])\n```';
  const BAD = '```mermaid\nflowchart LR\n  A --> B[\n```';

  /** What a note box draws: the diagram's size beside the box's inner width, and the words of the box. */
  const drawn = (page, id) => page.evaluate((i) => {
    const g = document.querySelector(`[data-id="${i}"]`);
    const fo = g?.querySelector('foreignObject.fn-fo');
    const svg = fo?.querySelector('.fn-diagram > svg');
    const r = svg?.getBoundingClientRect(), f = fo?.getBoundingClientRect();
    return {
      svg: r ? { w: r.width, h: r.height, right: r.right, bottom: r.bottom } : null,
      box: f ? { w: f.width, h: f.height, right: f.right, bottom: f.bottom } : null,
      why: fo?.querySelector('.fn-diagram-why')?.textContent ?? null,
      code: !!fo?.querySelector('pre'),
    };
  }, id);

  await part('diagrams in note boxes', async () => {
    const { page, m, at } = await open(false);
    const [wide, narrow, bad] = await m(([good, broken]) => map.addNotes([
      { text: good, x: 0, y: 1000 },
      { text: good, x: 0, y: 1300, width: 160 },
      { text: broken, x: 0, y: 1500 },
    ]), [GOOD, BAD]);
    await m(() => map.look(-20, 960, 1));
    await settle(page);

    const a = await drawn(page, wide), b = await drawn(page, narrow), c = await drawn(page, bad);
    ok(a.svg && a.svg.w > 300, `diagram: drawn, wider than a line of words may be (${a.svg?.w})`);
    ok(a.svg && a.svg.right <= a.box.right + 1 && a.svg.bottom <= a.box.bottom + 1, 'diagram: inside its box');
    ok(a.svg && a.box.w - a.svg.w < 4 && a.box.h - a.svg.h < 12, `diagram: the box fits it (${JSON.stringify(a)})`);
    ok(b.svg && b.svg.w <= b.box.w + 1 && b.svg.w < 160, `diagram: in a narrow box it is made to fit (${b.svg?.w})`);
    ok(b.svg && Math.abs(b.svg.w / b.svg.h - a.svg.w / a.svg.h) < 0.2, 'diagram: …keeping its shape');
    ok(c.svg === null && c.code, 'diagram: a mistake shows the code');
    same(c.why, 'Diagram error on line 2', 'diagram: …and which line');

    // Editing: the diagram stays, the code opens under it from the button, and what is typed is drawn.
    const box = await m(([i]) => map.noteBox(i), [wide]);
    const mid = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    await page.mouse.dblclick(box.left + 4, mid.y);
    await settle(page);
    const ed = () => page.evaluate(() => {
      const e = document.querySelector('.fn-editor .fn-diagram-edit');
      const shown = (s) => { const el = e?.querySelector(s); return !!el && el.getBoundingClientRect().height > 0; };
      return e ? { svg: shown('.fn-diagram > svg'), code: shown('pre'), tools: shown('.fn-diagram-tools button'), words: e.querySelector('.fn-diagram > svg')?.textContent ?? '' } : null;
    });
    let s = await ed();
    ok(s && s.svg, 'diagram: the editor shows it too');
    const press = async (sel) => {
      const r = await page.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel);
      await page.mouse.click(r.x, r.y);
      await settle(page);
    };
    await press('.fn-editor .fn-diagram > svg');
    s = await ed();
    ok(s && s.tools, 'diagram: a press on it shows Code and Full screen');
    await press('.fn-editor [data-diagram="code"]');
    s = await ed();
    ok(s && s.code && s.svg, 'diagram: Code opens the code, the diagram stays');
    const fits = await page.evaluate((i) => {
      const code = document.querySelector('.fn-editor .fn-diagram-edit > pre').getBoundingClientRect();
      return code.bottom - map.noteBox(i).bottom;
    }, wide);
    ok(fits <= 1, `diagram: the box grows with the code (${fits} px over)`);
    // The caret is at the end of the code.
    await page.keyboard.press('Enter');
    await page.keyboard.type('  C --> Zebra');
    await settle(page);
    s = await ed();
    ok(s && s.words.includes('Zebra'), 'diagram: what is typed in the code is drawn');

    await press('.fn-editor .fn-diagram > svg');
    await press('.fn-editor [data-diagram="full"]');
    const full = () => page.evaluate(() => {
      const v = document.querySelector('[data-picture-view]'), svg = v?.querySelector('svg');
      return svg ? { w: svg.getBoundingClientRect().width, view: v.getBoundingClientRect().width } : null;
    });
    const f = await full();
    ok(f && f.w > a.svg.w && f.w <= f.view, `diagram: full screen is bigger, and fits (${JSON.stringify(f)})`);
    await page.keyboard.press('Escape');
    await settle(page);
    ok(await full() === null, 'diagram: Escape closes it');
    await page.close();
  });

  await part('a diagram in the note window', async () => {
    const { page, m } = await open(false);
    await m((t) => map.setNoteOf('A1', t), GOOD);
    await settle(page);
    // Nothing on the map has drawn a diagram: the window is the first to ask for the drawer.
    const icon = await m(() => map.noteMark('A1'));
    await page.mouse.move(icon.x + icon.w / 2, icon.y + icon.h / 2, { steps: 3 });
    await settle(page);
    const rect = (q) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.height > 0 ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, q);
    const press = async (q) => { const p = await rect(q); if (p) { await page.mouse.click(p.x, p.y); await settle(page); } return p; };
    ok(await press('.fn-preview .fn-diagram > svg'), 'diagram: the note window shows it');
    ok(await press('.fn-editor .fn-diagram > svg'), 'diagram: a click there types in the window');
    ok(await press('.fn-editor [data-diagram="full"]'), 'diagram: …where a press has Full screen');
    ok(await rect('[data-picture-view] svg') && !await rect('.fn-editor'), 'diagram: …which ends the typing and shows it');
    await page.close();
  });

  await part('diagrams on the note page (phone)', async () => {
    const { page, m, at } = await open(true);
    const [id] = await m(([good]) => map.addNotes([{ text: `Plan\n${good}`, x: 0, y: 1000 }]), [GOOD]);
    await m(() => map.look(-10, 950, 0.6));
    await settle(page);
    ok((await drawn(page, id)).svg !== null, 'diagram (phone): drawn on the map');
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    await tap(await at('note:Plan'));
    await tap(await at('note:Plan'));
    const on = await page.evaluate(() => {
      const svg = document.querySelector('[data-note-page] .fn-diagram > svg');
      if (!svg) return null;
      const r = svg.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, right: r.right };
    });
    ok(on && on.right <= 411, `diagram (phone): on the note page, no wider than the phone (${on?.right})`);
    if (on) await tap(on);
    const full = await page.evaluate(() => {
      const v = document.querySelector('[data-picture-view]'), svg = v?.querySelector('svg');
      return svg ? { w: svg.getBoundingClientRect().width, view: v.getBoundingClientRect().width } : null;
    });
    ok(full && full.w <= full.view, 'diagram (phone): a tap opens it full screen');
    same(await m(() => map.editing()), null, 'diagram (phone): …and nothing is typed in');
    await page.close();
  });
}
