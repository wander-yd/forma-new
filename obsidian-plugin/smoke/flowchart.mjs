// A flowchart made and changed by clicking on a desktop (docs/design/flowchart.md, M4; src/note/pm/flow-view.ts), drawn by the real
// Pele: New flowchart on empty space; a click selects a step, Tab and Enter add one, a double click or Space types; Shape, the
// dot, Connect, lines and their words, Delete; each its own undo step; on a phone a tap is still full screen. Real mouse and keys. What
// each edit does to the code is a unit test (src/note/flow/).
export async function flowchartChecks({ part, open, ok, same }) {
  const CHART = '```mermaid\nflowchart TD\n  A["Draft"] --> B{"Approved?"}\n  B -->|"Yes"| C["Interview"]\n  C --> D(["Write up"])\n```';

  const desk = async (init) => {
    const o = await open(false, init), { page, m } = o;
    const settle = () => page.waitForTimeout(450);
    /** Where a step (by its words), or the words of a line, is on the screen: in the editor, or on the map. */
    const where = (words) => page.evaluate((w) => {
      const root = document.querySelector('.fn-editor') ?? document;
      const g = [...root.querySelectorAll('.pele-nodes > g, .pele-edge-labels > g')].find((e) => [...e.querySelectorAll('text, tspan')].some((t) => t.textContent === w));
      const r = g?.getBoundingClientRect();
      return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    }, words);
    const click = async (words) => { const p = await where(words); await page.mouse.click(p.x, p.y); await settle(); };
    const key = async (...keys) => { for (const k of keys) await page.keyboard.press(k); await settle(); };
    const type = async (text) => { await page.keyboard.type(text); await settle(); };
    const button = async (id) => {
      const p = await page.evaluate((i) => { const r = document.querySelector(`.fn-editor [data-diagram="${i}"]`)?.getBoundingClientRect(); return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, id);
      if (!p) return false;
      await page.mouse.click(p.x, p.y); await settle();
      return true;
    };
    /** The buttons that show. */
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.fn-editor .fn-diagram-tools > button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.dataset.diagram));
    /** The code in the editor, new steps' random names as n1, n2, … */
    const code = () => page.evaluate(() => {
      const names = new Map();
      return document.querySelector('.fn-editor pre code').textContent.replace(/\bs[\da-z]{5}\b/g, (id) => { if (!names.has(id)) names.set(id, `n${names.size + 1}`); return names.get(id); });
    });
    const typing = () => page.evaluate(() => document.activeElement?.matches('.fn-flow-text > textarea') ? document.activeElement.value : null);
    const dot = () => page.evaluate(() => { const r = document.querySelector('.fn-flow-dot')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
    const chart = async (text = CHART) => {
      const [id] = await m(([t]) => map.addNotes([{ text: t, x: 0, y: 1000 }]), [text]);
      await m(() => map.look(-300, 900, 1)); await settle();
      return id;
    };
    return { ...o, settle, where, click, key, type, button, bar, code, typing, dot, chart };
  };

  await part('flowchart: New flowchart, Tab, Enter and typing (desktop)', async () => {
    const { page, m, key, type, code, typing, settle, bar } = await desk();
    const count = () => m(() => map.addedTexts().length), before = await count();
    await m(() => map.look(-300, 900, 1)); await settle();
    await page.mouse.click(500, 250, { button: 'right' }); await settle();
    await m(() => map.pick(['New flowchart'])); await settle();
    same(await typing(), 'New step', 'new: its first step is typed at once');
    const near = await page.evaluate(() => { const r = document.querySelector('.fn-editor .fn-diagram > svg').getBoundingClientRect(); return [r.left - 500, r.top - 250]; });
    ok(near.every((d) => Math.abs(d) < 20), `new: where the space was pressed (${near})`);
    await type('Draft questions'); await key('Tab');
    same(await typing(), 'New step', 'Tab while typing: the next step, typed at once');
    await type('Ask Mr Lee'); await key('Enter');
    same(await typing(), null, 'Enter ends the typing');
    same(await code(), 'flowchart TD\n  n1["Draft questions"]\n  n1 --> n2["Ask Mr Lee"]', 'the code: a line for each');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], 'the step is selected, with its buttons');
    await key('Enter'); await type('Ask Ann'); await key('Enter');
    same(await code(), 'flowchart TD\n  n1["Draft questions"]\n  n1 --> n2["Ask Mr Lee"]\n  n1 --> n3["Ask Ann"]', 'Enter: another way from the same step');
    // A step and its words are one undo step.
    await key('Control+z');
    same(await code(), 'flowchart TD\n  n1["Draft questions"]\n  n1 --> n2["Ask Mr Lee"]', 'Undo takes away the step with its words');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], '…and the one before is selected');
    await key('Control+Shift+z');
    ok((await code()).endsWith('n1 --> n3["Ask Ann"]'), 'Redo brings both back');
    await key('Escape');
    same(await bar(), [], 'Escape: nothing is selected, the note is still typed in');
    ok(await page.evaluate(() => !!document.querySelector('.fn-editor')), 'Escape: …');
    await key('Escape');
    ok(await page.evaluate(() => !document.querySelector('.fn-editor')), 'Escape again: the note is closed');
    ok(await count() === before + 1 && (await m(() => map.addedTexts().at(-1))).includes('Ask Ann'), 'the note is on the space');
    await key('Control+z');
    same(await count(), before, 'Undo takes the flowchart away');
    await page.close();
  });

  await part('flowchart: shape, words, lines and Delete (desktop)', async () => {
    const { page, m, where, click, key, type, button, bar, code, typing, chart, settle } = await desk();
    const id = await chart();
    // A click on a step of the note as it lies there selects it; the code stays closed.
    await click('Interview');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], 'a click on a step on the space selects it');
    ok(await page.evaluate(() => document.querySelector('.fn-editor pre').getBoundingClientRect().height === 0), 'its code stays closed');
    await button('shape'); await button('shape-end');
    ok((await code()).includes('C(["Interview"])'), 'Shape: Start / End');
    const shape = () => page.evaluate(() => [...document.querySelectorAll('.fn-editor [data-diagram^="shape-"][aria-pressed="true"]')].map((b) => b.textContent));
    same(await shape(), ['Start / End'], '…and the list says so');
    await key('Control+z');
    same(await shape(), ['Step'], '…also after an undo');
    await key('Control+Shift+z');
    await page.waitForTimeout(600);
    const p = await where('Interview');
    await page.mouse.click(p.x, p.y, { clickCount: 2 }); await settle();
    same(await typing(), 'Interview', 'a double click types its words');
    await type('Ask 12 people (or "more")');
    // A press on another step writes the words and selects that one.
    await click('Draft');
    ok((await code()).includes('C(["Ask 12 people (or #quot;more#quot;)"])'), 'a press elsewhere keeps the words');
    await key(' ');
    same(await typing(), 'Draft', 'Space types the words of the selected step');
    await type('xx'); await key('Escape');
    ok((await code()).includes('A["Draft"]'), 'Escape drops them');
    // A line: its words, then Delete.
    await click('Yes');
    same(await bar(), ['text', 'delete-line'], 'a click on the words of a line selects it');
    await button('text'); await type('OK'); await key('Enter');
    ok((await code()).includes('B -->|"OK"| C'), 'its words are typed');
    await key('Delete');
    ok(!(await code()).includes('OK') && (await code()).includes('Ask 12 people'), 'Delete takes the line away, both steps stay');
    await key('Control+z');
    // A step between two: the ones beside it are joined.
    await click('Ask 12 people (or "more")'); await key('Delete');
    same(await code(), 'flowchart TD\n  A["Draft"] --> B{"Approved?"}\n  B -->|"OK"| D\n  D(["Write up"])', 'Delete: the steps before and after are joined');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], '…and the one before is selected');
    await key('Tab', 'Escape');
    ok((await code()).endsWith('B --> n1["New step"]'), 'Escape while a new step is typed keeps it as it was made');
    await button('more'); await button('turn');
    ok((await code()).startsWith('flowchart LR'), '⋯: Left to right');
    await key('Escape', 'Escape');
    const text = await m(([i]) => map.noteTextOf(i), [id]);
    ok(text.startsWith('```mermaid\nflowchart LR') && text.endsWith('\n```'), 'closed: the note has the code');
    await page.close();
  });

  await part('flowchart: the dot and Connect (desktop)', async () => {
    const { page, where, click, key, button, code, typing, dot, chart, settle, bar } = await desk();
    await chart();
    const drag = async (to, drop = true) => {
      const from = await dot();
      await page.mouse.move(from.x, from.y); await page.mouse.down();
      await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 4 });
      if (drop) { await page.mouse.up(); await settle(); }
    };
    await click('Write up');
    const was = await code();
    await drag(await where('Draft'), false);
    await page.keyboard.press('Escape'); await page.mouse.up(); await settle();
    same(await code(), was, 'dot: Escape while it is pulled changes nothing');
    await drag(await where('Draft'));
    same(await code(), `${was}\n  D --> A`, 'dot: pulled to another step, a line');
    same(await bar(), ['text', 'delete-line'], '…which is selected');
    await click('Interview');
    const box = await where('Interview');
    await drag({ x: box.right + 90, y: box.bottom + 40 });
    same(await typing(), 'New step', 'dot: let go on empty space, a new step');
    await key('Escape');
    ok((await code()).endsWith('C --> n1["New step"]'), '…after the one it was pulled from');
    await click('Approved?'); await button('connect'); await click('Write up');
    ok((await code()).endsWith('B -->|"No"| D'), 'Connect, then the other step: a line (the second out of a decision says No)');
    await click('Draft'); await button('connect'); await key('Escape'); await click('Interview');
    ok((await code()).endsWith('B -->|"No"| D'), 'Connect, then Escape: nothing');
    // Longer than the view: the step made last stays in sight, with its buttons.
    await click('Draft');
    for (let i = 0; i < 9; i++) await key('Tab');
    await key('Escape');
    const seen = await page.evaluate(() => {
      const step = document.querySelector('.fn-flow-dot').getBoundingClientRect(), b = document.querySelector('.fn-editor [data-diagram="next"]').getBoundingClientRect();
      const chart = document.querySelector('.fn-editor .fn-diagram > svg').getBoundingClientRect();
      return { chart: chart.height, step: step.top > 0 && step.bottom < innerHeight, bar: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.dataset.diagram };
    });
    ok(seen.chart > 800 && seen.step && seen.bar === 'next', `a tall flowchart: the new step and its buttons are in sight (${JSON.stringify(seen)})`);
    // The keys do not reach the map, nor its clipboard.
    const n = await page.evaluate(() => map.addedTexts().length);
    await key('Control+v', 'x', 'ArrowUp');
    same(await page.evaluate(() => map.addedTexts().length), n, 'keys stay in the flowchart');
    await page.close();
  });

  await part('flowchart: what cannot be clicked opens its code (desktop)', async () => {
    const { page, m, click, key, bar, code, chart, button, settle } = await desk();
    await chart('```mermaid\nflowchart TD\n  A["Go <b>now</b>"] --> B["Two"]\n```\n\n```mermaid\npie\n  "Cats": 3\n  "Dogs": 5\n```');
    await click('Two'); await key('Shift+Tab'); // (nothing)
    const at = await page.evaluate(() => { const r = [...document.querySelectorAll('.fn-editor .pele-nodes > g')][0].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.click(at.x, at.y); await settle();
    await key(' ');
    ok(await page.evaluate(() => document.querySelector('.fn-editor pre').getBoundingClientRect().height > 0), 'words with bold in them: the code opens');
    ok((await m(() => map.notices())).some((n) => n.includes('formatting')), '…and says why');
    ok((await code()).includes('<b>now</b>'), '…and nothing is lost');
    const pie = await page.evaluate(() => { const r = [...document.querySelectorAll('.fn-editor .fn-diagram')].at(-1).querySelector('svg').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.click(pie.x, pie.y); await settle();
    same(await bar(), ['code', 'full', 'copy', 'more'], 'another kind of diagram: its buttons as before');
    await page.close();
  });

  await part('flowchart: a second one in the note, a pasted address (desktop)', async () => {
    const { page, m, click, key, bar, code, chart, typing, settle } = await desk();
    await chart(`${CHART}\n\n\`\`\`mermaid\nflowchart TD\n  X["One"] --> Y["Other"]\n\`\`\``);
    await click('One');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], 'a click on a step of the second one selects it');
    await click('Other'); await key('Tab', 'Escape');
    ok((await page.evaluate(() => [...document.querySelectorAll('.fn-editor pre code')].at(-1).textContent)).includes('Y --> '), '…that one, and no other');
    ok(!(await code()).includes('New step'), '…the first is as it was');
    // The title of a pasted address is for notes: here it would be typed as Markdown.
    const url = 'https://example.com/form';
    await m((u) => map.webPage(u, 'Example form', true), url);
    await click('One'); await key(' ');
    // As the browser pastes: the event, then the words.
    await page.evaluate((u) => {
      const data = new DataTransfer();
      data.setData('text/plain', u);
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, url);
    await page.keyboard.insertText(url); await m(() => map.webRelease()); await settle();
    same(await typing(), url, 'an address pasted in a step stays an address');
    await page.close();
  });

  await part('flowchart: Escape in quick capture (desktop)', async () => {
    const { page, m, click, key, type, code, typing, settle, bar } = await desk();
    const isOpen = async () => (await m(() => map.capturePanel())).open;
    await m((t) => map.openCapture([], false, t), `The study\n${CHART}`); await settle();
    await click('Interview'); await key(' '); await type('xx'); await key('Escape');
    same([await isOpen(), await typing(), (await code()).includes('C["Interview"]')], [true, null, true], 'Escape drops the words, the panel stays');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'more'], '…and the step is still selected');
    await key('Escape');
    same([await isOpen(), await bar()], [true, []], 'Escape again: nothing is selected, the panel stays');
    await click('Draft'); await key(' '); await type('Plan'); await key('Control+Enter');
    ok((await m(() => map.topicNote('The study')))?.includes('A["Plan"]'), 'Ctrl+Enter saves, with the words being typed');
    await page.close();
  });

  // A tablet, or a computer whose main pointer is a finger: the note stays as it was, and Full screen is where a flowchart is changed.
  await part('flowchart: a touch screen (desktop)', async () => {
    const { page, m, click, button, chart, settle, bar } = await desk(() => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q) => q === '(pointer: coarse)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q);
    });
    await chart();
    await page.mouse.click(700, 200, { button: 'right' }); await settle();
    ok((await m(() => map.menu())).some((i) => i.title === 'New flowchart'), 'touch: New flowchart');
    await m(() => map.closeMenu()); await settle();
    await click('Interview'); await click('Interview'); // (the note opens; then a press on its diagram)
    same((await bar()).filter((b) => ['text', 'next', 'shape'].includes(b)), [], 'touch: a press in the note selects no step');
    ok(await button('full'), 'touch: Full screen');
    ok(await page.evaluate(() => !!document.querySelector('.fn-flows') && !document.querySelector('.fn-editor')), 'touch: …is where the flowchart is changed, and the note is closed');
    await page.close();
  });

  const phone = async () => {
    const o = await open(true), { page, m } = o;
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    /** The middle of the first element [sel] finds that is on screen. */
    const centre = (sel) => page.evaluate((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, sel);
    const press = async (id) => { const p = await centre(`.fn-flows [data-flow="${id}"]`); if (p) await tap(p); return !!p; };
    /** A tap on the step, or the words of a line, that say [words], full screen. */
    const spot = (words) => page.evaluate((w) => {
      const g = [...document.querySelectorAll('.fn-flows .pele-nodes > g, .fn-flows .pele-edge-labels > g')].find((e) => [...e.querySelectorAll('text, tspan')].some((t) => t.textContent === w));
      const r = g.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, words);
    const onChart = async (words) => tap(await spot(words));
    const twice = async (words) => { const p = await spot(words); await page.touchscreen.tap(p.x, p.y); await tap(p); };
    /** The buttons of the bar that show, and are they all whole, in reach and at least 44 px? */
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.fn-flows-bar > button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => {
      const r = b.getBoundingClientRect(), whole = r.width >= 44 && r.height >= 44 && r.right <= innerWidth && r.left >= 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      return whole ? b.dataset.flow : `${b.dataset.flow} (cut)`;
    }));
    const typing = () => page.evaluate(() => document.activeElement?.matches('.fn-flows .fn-flow-text > textarea') ? document.activeElement.value : null);
    /** The text of note [id], new steps' random names as n1, n2, … */
    const words = async (id) => {
      const names = new Map();
      return (await m(([i]) => map.noteTextOf(i), [id]))?.replace(/\bs[\da-z]{5}\b/g, (n) => { if (!names.has(n)) names.set(n, `n${names.size + 1}`); return names.get(n); });
    };
    const screen = () => page.evaluate(() => !!document.querySelector('.fn-flows'));
    return { ...o, settle, tap, centre, press, onChart, twice, bar, typing, words, screen };
  };

  await part('flowchart: tap to change it full screen (phone)', async () => {
    const { page, m, at, tap, centre, press, onChart, twice, bar, typing, words, screen } = await phone();
    const [id] = await m(([t]) => map.addNotes([{ text: `Plan\n${t}`, x: 0, y: 1000 }]), [CHART]);
    await m(() => map.look(-10, 950, 0.6));
    await tap(await at('note:Plan'));
    await tap(await at('note:Plan'));
    await tap(await centre('[data-note-page] .fn-diagram > svg'));
    ok(await screen(), 'a tap on the flowchart: full screen');
    same(await bar(), [], 'nothing selected: no buttons');
    await page.keyboard.press('Control+x'); await page.keyboard.press('Delete');
    same(await words(id), `Plan\n${CHART}`, 'keys do not reach the note box under it');
    await onChart('Interview');
    same(await bar(), ['text', 'next', 'shape', 'connect', 'delete'], 'a step: its buttons, 44 px');
    await press('next');
    same(await typing(), 'New step', 'Next step: typed at once');
    await page.keyboard.type('Book a room');
    same(await bar(), ['done', 'next'], 'while typing: Done and Next step');
    await press('done');
    same(await words(id), `Plan\n${CHART.replace('\n```', '\n  C --> n1["Book a room"]\n```')}`, 'the note has the step');
    await press('undo');
    same(await words(id), `Plan\n${CHART}`, '↶ takes away the step with its words');
    await onChart('Approved?');
    await press('shape'); await press('shape-step');
    ok((await words(id)).includes('B["Approved?"]'), 'Shape: the decision is a step now');
    await press('connect');
    await onChart('Write up');
    ok((await words(id)).includes('B --> D'), 'Connect, then a tap on the other step');
    await onChart('Yes');
    same(await bar(), ['text', 'delete'], 'a line: Text and Delete');
    await press('delete');
    ok(!(await words(id)).includes('Yes'), 'Delete takes the line away');
    // Words typed and never said Done to are written when the screen closes.
    await twice('Write up');
    same(await typing(), 'Write up', 'a second tap on a step types its words');
    ok(await page.evaluate(() => document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === 'Write up'.length), '…all of them picked');
    await page.keyboard.type('Send it');
    await press('close');
    ok(!await screen() && (await words(id)).includes('D(["Send it"])'), '✕: back on the note page, with the words written');
    ok(await page.evaluate(() => [...document.querySelectorAll('[data-note-page] .fn-diagram text, [data-note-page] .fn-diagram tspan')].some((t) => t.textContent === 'Send it')), '…which shows them');
    await page.close();
  });

  await part('flowchart: one finger moves it, two make it larger (phone)', async () => {
    const { page, m, at, tap, centre, bar, words, screen, settle } = await phone();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ ...p, id: i + 1 })) });
    const [id] = await m(([t]) => map.addNotes([{ text: `Plan\n${t}`, x: 0, y: 1000 }]), [CHART]);
    await m(() => map.look(-10, 950, 0.6));
    await tap(await at('note:Plan'));
    await tap(await at('note:Plan'));
    await tap(await centre('[data-note-page] .fn-diagram > svg'));
    ok(await screen(), 'full screen');
    const box = () => page.evaluate(() => { const r = document.querySelector('.fn-flows .fn-diagram > svg').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
    const was = await box();
    // A drag that begins on a step moves the chart and selects nothing.
    const from = { x: was.x + was.w / 2, y: was.y + 20 };
    await touch('touchStart', from);
    for (const d of [20, 40, 60]) await touch('touchMove', { x: from.x + d, y: from.y + d });
    await touch('touchEnd'); await settle();
    const moved = await box();
    ok(Math.abs(moved.x - was.x - 60) < 2 && Math.abs(moved.y - was.y - 60) < 2, `one finger: the chart moved with it (${moved.x - was.x}, ${moved.y - was.y})`);
    same(await bar(), [], '…and nothing is selected');
    const mid = { x: 200, y: 400 }, pair = (d) => [{ x: mid.x - d, y: mid.y }, { x: mid.x + d, y: mid.y }];
    await touch('touchStart', pair(40)[0]); await touch('touchStart', ...pair(40));
    for (const d of [55, 70, 80]) await touch('touchMove', ...pair(d));
    await touch('touchEnd'); await settle();
    const larger = await box();
    ok(larger.w / moved.w > 1.7 && larger.w / moved.w < 2.3, `two fingers apart: twice as large (${larger.w / moved.w})`);
    same(await bar(), [], '…and still nothing is selected');
    same(await words(id), `Plan\n${CHART}`, 'the note is as it was');
    await page.close();
  });

  await part('flowchart: New flowchart, Code and other diagrams (phone)', async () => {
    const { page, m, tap, centre, press, typing, words, screen } = await phone();
    await m(() => map.look(-300, 900, 1));
    await tap({ x: 200, y: 300 });
    const pick = await page.evaluate(() => { const r = [...document.querySelectorAll('button')].find((b) => b.textContent === 'New flowchart' && b.getBoundingClientRect().width)?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
    ok(!!pick, 'a tap on empty space offers New flowchart');
    await tap(pick);
    same(await typing(), 'New step', 'its first step is typed, full screen');
    await page.keyboard.type('Draft'); await press('done');
    const [id] = await m(() => map.selectedIds());
    same(await words(id), '```mermaid\nflowchart TD\n  n1["Draft"]\n```', 'the note box is on the space');
    await press('more'); await press('code');
    ok(!await screen() && await page.evaluate(() => !!document.querySelector('[data-note-page] .fn-editor .fn-diagram-edit.fn-in')), '⋮ → Code: the note opens in its code');
    await page.close();
  });

  await part('flowchart: another kind of diagram (phone)', async () => {
    const { page, m, at, tap, centre, screen } = await phone();
    await m(() => map.addNotes([{ text: 'Talk\n```mermaid\nsequenceDiagram\n  A->>B: hi\n```', x: 0, y: 1000 }]));
    await m(() => map.look(-10, 950, 0.6));
    await tap(await at('note:Talk'));
    await tap(await at('note:Talk'));
    await tap(await centre('[data-note-page] .fn-diagram > svg'));
    ok(!await screen() && await page.evaluate(() => !!document.querySelector('[data-picture-view] svg')), 'full screen, to look at');
    await tap(await centre('[data-picture-view] [data-pic="code"]'));
    ok(await page.evaluate(() => !document.querySelector('[data-picture-view]') && !!document.querySelector('[data-note-page] .fn-editor .fn-diagram-edit.fn-in')), 'Code: the note opens in its code');
    await page.close();
  });
}
