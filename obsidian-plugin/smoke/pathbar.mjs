// The path bar (docs/design/path-bar.md, PB1; src/space/pathbar.ts, src/mapview/branchtabs.ts, pathmenu.ts): one row from the
// files above through the central Node, Floating and the Nodes inside; each step is clickable, each › lists what is inside
// that level, ↑ and Alt+↑ go up one level only and leave the file only at its top, and a path too long folds into "…".
// Real mouse and keys in the real view (desktop; the phone's row is PB2).
export async function pathBarChecks({ part, open, ok, same }) {
  const ON = () => { try { localStorage.setItem('forma-branch-tabs', 'on'); } catch { /* none */ } };
  const DEEP = [
    { id: 'w', title: 'W', kids: [{ id: 'wa', title: 'a', kids: [{ id: 'wa1', title: 'a1', kids: [{ id: 'wa1x', title: 'a1x' }] }, { id: 'wa2', title: 'a2' }] }, { id: 'wb', title: 'b' }] },
    { id: 'h', title: 'H', kids: [{ id: 'h1', title: 'h1' }] },
  ];
  const labels = (ui) => ui.steps.map((s) => s.label);

  await part('path bar: › lists what is inside, ↑ and Alt+↑ go up one level (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const ui = () => m(() => map.pathUi());
    const menu = () => m(() => map.pathMenu());
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma')); await settle();
    same(labels(await ui()), [], 'all shown, not from a door: no path');
    // Tab W, then the › after the central Node: the main branches, W is the one the path goes through.
    const tab = await m(() => map.barPoint('W', 'tab')); await click(tab);
    let u = await ui();
    same(labels(u), ['Top', 'W'], 'the path: Top › W');
    ok(u.up && u.steps[0].drop && u.steps[1].drop, 'a ↑ button and a › after each step');
    await click(u.steps[0].drop);
    let l = await menu();
    same(l.items.map((i) => [i.label, i.detail, i.current]), [['W', '2', true], ['H', '1', false]], 'after the central Node: the main branches (how many inside), the path\'s own marked');
    same(l.filter, false, 'a short list has no filter box');
    await click(l.items[1]);
    same(await menu(), null, 'a choice closes the list');
    same(await drawn(), ['H', 'Top', 'h1'], 'H is shown alone');
    // Down through ›: W › a › a1 › a1x, one › at a time.
    await click((await m(() => map.pathUi())).steps[0].drop);
    await click((await menu()).items[0]);
    for (const [step, pick] of [[1, 0], [2, 0], [3, 0]]) {
      u = await ui();
      await click(u.steps[step].drop);
      l = await menu();
      await click(l.items[pick]);
    }
    u = await ui();
    same(labels(u), ['Top', 'W', 'a', 'a1', 'a1x'], 'the path goes down to a1x');
    ok(u.steps[4].last && !u.steps[4].drop, 'the last step is not a button and a leaf has no ›');
    // ↑ one level at a time.
    await click(u.up);
    same(labels(await ui()), ['Top', 'W', 'a', 'a1'], '↑ goes to the parent');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(labels(await ui()), ['Top', 'W', 'a'], 'Alt+↑ is the same');
    await page.keyboard.press('Alt+ArrowUp'); await page.keyboard.press('Alt+ArrowUp'); await settle();
    same([labels(await ui()), (await drawn()).length], [[], 9], 'two more: the main branch, then the whole file (no path then)');
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    ok((await m(() => map.notices())).some((t) => t.includes('no file has a door')), 'at the top of the file with no door above: it says so and stays');
    same(await m(() => map.currentPath()), 'Deep.forma');
    await page.close();
  });

  await part('path bar: Floating step, a long list has a filter (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    await m(() => map.addFloating(Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, title: `Float ${i}`, position: { x: i * 200, y: 700 } }))));
    await settle();
    await click(await m(() => map.barPoint('Floating', 'tab')));
    let u = await m(() => map.pathUi());
    same(labels(u), ['Central', 'Floating'], 'Floating: Central › Floating');
    await click(u.steps[1].drop);
    const l = await m(() => map.pathMenu());
    same([l.items.length, l.filter], [13, true], 'every floating object, and a filter box over ten');
    await page.keyboard.type('float 7'); await settle();
    same((await m(() => map.pathMenu())).items.map((i) => i.label), ['Float 7'], 'typing filters');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.drawnNames()).then((n) => n.sort()), ['Central', 'Float 7'], 'Enter shows that one alone');
    same(labels(await m(() => map.pathUi())), ['Central', 'Floating', 'Float 7'], 'under Floating in the path');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(labels(await m(() => map.pathUi())), ['Central', 'Floating'], 'Alt+↑ goes up to Floating');
    // Esc closes a list.
    u = await m(() => map.pathUi());
    await click(u.steps[0].drop);
    ok(await m(() => map.pathMenu()), 'a list opens');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.pathMenu()), null, 'Esc closes it');
    await page.close();
  });

  await part('path bar: ↑ across a door file, one level at a time (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    const RA = 'Areas/RA.forma';
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]), [RA]);
    await m(([p, r]) => { map.makeDoor('b', p, r); map.selectIds([]); }, [RA, `root-${RA}`]);
    await settle(); await settle();
    const mark = await m(() => map.doorMark('b'));
    await click(mark);
    same(await m(() => map.currentPath()), RA, 'the door opens its file');
    let u = await m(() => map.pathUi());
    same([labels(u)[0], u.steps.map((s) => s.file)], ['Central', [true, false]], 'the file above leads the path, then this file\'s central Node');
    // Into Dr J through the › after this file's central Node.
    await click(u.steps[1].drop);
    const l = await m(() => map.pathMenu());
    same(l.items.map((i) => i.label), ['Dr J', 'Dr Y'], 'the branches of this file');
    await click(l.items[0]);
    u = await m(() => map.pathUi());
    same(labels(u).slice(-1), ['Dr J'], 'looking at Dr J');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same([await m(() => map.currentPath()), (await m(() => map.pathUi())).steps.length], [RA, 2], 'the first Alt+↑ stays in the file (its whole map: the file above, then its central Node): one level only');
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'only at the top of the file does it go to the file above');
    same(await m(() => map.selectedIds()), ['b'], 'the door is selected');
    await page.close();
  });

  await part('path bar: a long path folds into "…" (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    const LONG = [{ id: 'l1', title: 'First level words', kids: [{ id: 'l2', title: 'Second level words', kids: [{ id: 'l3', title: 'Third level words', kids: [{ id: 'l4', title: 'Fourth level words', kids: [{ id: 'l5', title: 'Fifth level words' }] }] }] }] }, { id: 'o', title: 'Other' }];
    await m((d) => map.putTree('Long.forma', d), LONG);
    await m(() => map.openPath('Long.forma')); await settle();
    await page.setViewportSize({ width: 560, height: 800 }); await settle();
    await m(() => map.select(['Fourth level words']));
    await m(() => map.focus());
    await page.keyboard.press('Control+;'); await settle();
    let u = await m(() => map.pathUi());
    ok(u.dots, `a narrow bar folds the middle into "…" (${JSON.stringify(labels(u))})`);
    same([labels(u)[0], labels(u).slice(-1)[0]], ['Top', 'Fourth level words'], 'the first and the last step stay');
    ok(u.steps.every((s) => s.x > 0), 'every step shown is in sight');
    await click(u.dots);
    const l = await m(() => map.pathMenu());
    ok(l.items.length >= 1 && l.items.every((i) => i.label.endsWith('words')), `"…" lists the steps in between (${JSON.stringify(l.items.map((i) => i.label))})`);
    await click(l.items[0]);
    same(labels(await m(() => map.pathUi())).slice(-1)[0], l.items[0].label, 'a choice goes there');
    await page.setViewportSize({ width: 1200, height: 800 }); await settle();
    u = await m(() => map.pathUi());
    ok(!u.dots, 'wide enough again: nothing folds');
    await page.close();
  });

  // ---- the phone (PB2): the same path in one 44 px row; real touch (CDP) ----
  await part('path bar: one row on a phone, tap the last step for its list, long-press ↑ for the levels above (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const ui = () => m(() => map.pathUi());
    const sheet = () => m(() => map.pathSheet());
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const hold = async (p, ms) => { await touch('touchStart', p); await page.waitForTimeout(ms); await touch('touchEnd'); await settle(); };
    const last = async () => { const u = await ui(); return u.steps[u.steps.length - 1]; };
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma')); await settle();
    await tap(await m(() => map.barPoint('W', 'tab')));
    let u = await ui();
    same(labels(u), ['Top', 'W'], 'the path: Top › W');
    ok(u.up && u.steps[0].drop === null && u.steps[1].drop === null, 'a phone has a ↑ button and no › buttons (too small)');
    // The row: 44 px, and clear of the round buttons and the note page.
    const row = await m(() => { const r = document.querySelector('.fn-fpath').getBoundingClientRect(); const q = document.querySelector('.fn-fgoup').getBoundingClientRect(), s = document.querySelector('.fn-fstep').getBoundingClientRect(); return { h: r.height, up: [q.width, q.height], step: s.height }; });
    ok(row.h >= 44 && row.h <= 46 && row.up[0] >= 44 && row.up[1] >= 44 && row.step >= 44, `the path row is one 44 px row, ↑ and the steps are touch targets (${JSON.stringify(row)})`);
    const bx = await m(() => map.barBox());
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    ok(bx.bar && bx.others.every((o) => !hit(bx.bar, o)), `the bar overlaps nothing (${JSON.stringify(bx)})`);
    // Tap the last step: what is inside it, and who else is at its level.
    await tap(await last());
    let s = await sheet();
    same(s.items.map((i) => [i.head, i.label, i.detail, i.current]), [['Inside', 'a', '2', false], ['Inside', 'b', '', false], ['Same level', 'W', '2', true], ['Same level', 'H', '1', false]], 'the sheet: inside W, and the main branches with W marked');
    ok(s.items.every((i) => i.h >= 48), `every line is 48 px or more (${s.items.map((i) => i.h)})`);
    await tap(s.items[0]);
    same(await sheet(), null, 'a choice closes the sheet');
    same(labels(await ui()), ['Top', 'W', 'a'], 'a: Top › W › a');
    await tap(await last()); await tap((await sheet()).items[0]);
    same(labels(await ui()), ['Top', 'W', 'a', 'a1'], 'down once more: a1');
    // A leaf has nobody inside, but its level has other Nodes.
    await tap(await last()); s = await sheet();
    same(s.items.map((i) => [i.head, i.label]), [['Inside', 'a1x'], ['Same level', 'a1'], ['Same level', 'a2']], 'a1: a1x inside; a1 and a2 at its level');
    await tap(s.items[2]);
    same(labels(await ui()), ['Top', 'W', 'a', 'a2'], 'a tap on a2 goes to it');
    u = await ui();
    ok(u.steps[3].last, 'the last step is in sight');
    await tap(await last());
    same((await sheet()).items.map((i) => i.label), ['a1', 'a2'], 'a2 has nothing inside: only its level is listed');
    await tap({ x: 20, y: 120 }); // the dark part above the sheet
    same(await sheet(), null, 'a tap outside closes the sheet');
    same(labels(await ui()), ['Top', 'W', 'a', 'a2'], 'and goes nowhere');
    // ↑ is one level.
    await tap(u.up);
    same(labels(await ui()), ['Top', 'W', 'a'], 'a tap on ↑ goes up one level only');
    same(await sheet(), null, 'a short tap opens no list');
    // A long press on ↑ lists the levels above, shown when the finger lifts; a jump goes straight there.
    await tap(await last()); await tap((await sheet()).items[0]); // a1
    u = await ui();
    await touch('touchStart', u.up); await page.waitForTimeout(400);
    same(await sheet(), null, 'held: the list shows when the finger lifts');
    await touch('touchEnd'); await settle();
    s = await sheet();
    same(s.items.map((i) => [i.head, i.label]), [['Up to', 'a'], ['Up to', 'W'], ['Up to', 'Top']], 'the levels above, the nearest first');
    // The click that ends the press may reach the sheet's dark part late: with no press of its own there, it closes nothing.
    await m(() => document.querySelector('.fn-psback').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    ok(await sheet(), 'a click with no press on the dark part leaves the sheet open');
    same(labels(await ui()), ['Top', 'W', 'a', 'a1'], 'the long press did not also go up');
    await tap(s.items[1]);
    same(labels(await ui()), ['Top', 'W'], 'a tap on W jumps there');
    // Held, then dragged away before lifting: no list.
    u = await ui();
    await touch('touchStart', u.up); await page.waitForTimeout(400);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: u.up.x + 60, y: u.up.y + 120, id: 1 }] });
    await touch('touchEnd'); await settle();
    same(await sheet(), null, 'held, then dragged away: no list');
    // A finger that moves away before 300 ms is not a long press; one that lifts early is a tap.
    u = await ui();
    await hold(u.up, 150);
    same([await sheet(), labels(await ui())], [null, []], 'lifted at 150 ms: a tap, up to the whole file');
    await page.close();
  });

  await part('path bar: a long press on ↑ crosses a door file (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const RA = 'Areas/RA.forma';
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]), [RA]);
    await m(([p, r]) => { map.makeDoor('b', p, r); map.selectIds([]); }, [RA, `root-${RA}`]);
    await settle(); await settle();
    const mark = await m(() => map.doorMark('b'));
    await tap(mark); // the first tap selects the Node
    const mark2 = await m(() => map.doorMark('b'));
    await page.touchscreen.tap(mark2.x - mark2.w / 2 + 2, mark2.y + mark2.h / 2 + 3); await settle();
    same(await m(() => map.currentPath()), RA, 'the door opens its file');
    let u = await m(() => map.pathUi());
    same(u.steps.map((s) => s.file), [true, false], 'the file above leads the path, then this file\'s central Node');
    ok(u.steps.every((s) => s.h >= 44), 'every step is 44 px high');
    const lastStep = u.steps[u.steps.length - 1];
    await tap(lastStep);
    let s = await m(() => map.pathSheet());
    same(s.items.map((i) => [i.head, i.label]), [['Inside', 'Dr J'], ['Inside', 'Dr Y']], 'inside this file: its branches; nobody else at its level');
    await tap(s.items[0]);
    u = await m(() => map.pathUi());
    same(u.steps.length, 3, 'file above, central Node, Dr J');
    await touch('touchStart', u.up); await page.waitForTimeout(400); await touch('touchEnd'); await settle();
    s = await m(() => map.pathSheet());
    same(s.items.map((i) => [i.label, i.detail]), [['RA', ''], ['Central', 'File']], 'the way up: this file\'s central Node, then the file above (marked File)');
    if (process.env.PB_SHOT) await page.screenshot({ path: process.env.PB_SHOT });
    await tap(s.items[1]);
    same(await m(() => map.currentPath()), 'Map.forma', 'a tap on the file goes back through the door');
    same(await m(() => map.selectedIds()), ['b'], 'the door is selected');
    await page.close();
  });

  await part('path bar: clear of the note page, and its sheet shows over it (phone)', async () => {
    const { page, m, at } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma')); await settle();
    await m(() => map.addNotes([{ text: 'Shopping\nmilk', x: 0, y: 500 }]));
    await settle();
    await tap(await m(() => map.barPoint('Floating', 'tab')));
    const N = 'note:Shopping';
    ok((await m(() => map.drawnNames())).includes(N), 'the note is drawn under Floating');
    await tap(await at(N)); await tap(await at(N));
    ok((await m(() => map.notePage())) !== null, 'the note page is open');
    const bx = await m(() => map.barBox());
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    ok(bx.bar && bx.others.length > 0 && bx.others.every((o) => !hit(bx.bar, o)), `the bar and the page do not overlap (${JSON.stringify(bx)})`);
    await tap(await m(() => { const u = map.pathUi(); return u.steps[u.steps.length - 1]; }));
    const s = await m(() => map.pathSheet());
    ok(s && s.items.length > 0, 'the sheet opens with the page up');
    const over = await m((p) => document.elementFromPoint(p.x, p.y)?.closest('.fn-psrow') !== null, s.items[0]);
    ok(over, 'and its lines are over the page (a tap meets them)');
    await tap(s.items[0]);
    same(await m(() => map.pathSheet()), null, 'a choice closes it');
    await page.close();
  });

  await part('path bar: a long path scrolls on a phone, the last step and ↑ stay in sight (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const LONG = [{ id: 'l1', title: 'First level words', kids: [{ id: 'l2', title: 'Second level words', kids: [{ id: 'l3', title: 'Third level words', kids: [{ id: 'l4', title: 'Fourth level words', kids: [{ id: 'l5', title: 'Fifth level words' }] }] }] }] }, { id: 'o', title: 'Other' }];
    await m((d) => map.putTree('Long.forma', d), LONG);
    await m(() => map.openPath('Long.forma')); await settle();
    await page.touchscreen.tap(...(await m(() => { const p = map.barPoint('First level words', 'tab'); return [p.x, p.y]; }))); await settle();
    // Down to the deepest Node through the last step's sheet, four times.
    for (let i = 0; i < 4; i++) {
      const u = await m(() => map.pathUi());
      const l = u.steps[u.steps.length - 1];
      await page.touchscreen.tap(l.x, l.y); await settle();
      const s = await m(() => map.pathSheet());
      const inside = s.items.find((x) => x.head === 'Inside');
      await page.touchscreen.tap(inside.x, inside.y); await settle();
    }
    const u = await m(() => map.pathUi());
    same(u.steps.length, 6, 'six steps: Top and the five levels');
    const w = await m(() => ({ vw: innerWidth, scroll: document.querySelector('.fn-fpath').scrollLeft }));
    const lastStep = u.steps[u.steps.length - 1];
    ok(w.scroll > 0, `the row scrolled to the end (${w.scroll})`);
    ok(lastStep.x + 20 <= w.vw && lastStep.x > 0, `the last step is in sight (${Math.round(lastStep.x)} of ${w.vw})`);
    ok(u.up.x > 0 && u.up.x < 100, `↑ stays at the left (${Math.round(u.up.x)})`);
    await page.close();
  });
}
