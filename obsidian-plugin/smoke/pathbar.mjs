// The top bar's path (docs/design/top-bar-display.md, TB1; src/space/pathbar.ts, src/mapview/branchtabs.ts, pathmenu.ts): ⌂ then
// the Nodes down to what is looked at; each step is clickable, each › lists what is inside that level, the last step's ▾ lists
// its level, Alt+↑ goes up one level only and leaves the file only at its top, and a path too long folds into "…".
// Real mouse, keys and touch in the real view.
export async function pathBarChecks({ part, open, ok, same }) {
  const ON = () => { try { localStorage.setItem('forma-branch-tabs', 'on'); } catch { /* none */ } };
  const DEEP = [
    { id: 'w', title: 'W', kids: [{ id: 'wa', title: 'a', kids: [{ id: 'wa1', title: 'a1', kids: [{ id: 'wa1x', title: 'a1x' }] }, { id: 'wa2', title: 'a2' }] }, { id: 'wb', title: 'b' }] },
    { id: 'h', title: 'H', kids: [{ id: 'h1', title: 'h1' }] },
  ];
  const labels = (ui) => ui.steps.map((s) => s.label);

  await part('path bar: › lists what is inside, the level row goes in, Alt+↑ goes up one level (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const ui = () => m(() => map.pathUi());
    const menu = () => m(() => map.pathMenu());
    const drawn = async () => (await m(() => map.drawnNames())).sort();
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    const level = async (words) => click(await m(([w]) => map.barPoint(w, 'level'), [words]));
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma')); await settle();
    same(labels(await ui()), ['⌂'], 'all shown, not from a door: ⌂ alone');
    same((await m(() => map.branchBar())).levels, ['W', 'H'], 'the level row: the main branches');
    // Level W, then the › after ⌂: the main branches, W is the one the path goes through.
    await level('W');
    let u = await ui();
    same(labels(u), ['⌂', 'W'], 'the path: ⌂ › W');
    ok(u.steps[0].drop && !u.steps[1].drop, 'a › after ⌂, none after the last step (the level row shows what is inside it)');
    ok(u.steps[1].pull, 'the last step has a ▾: who else is at its level');
    same((await m(() => map.branchBar())).levels, ['a', 'b'], 'the level row now lists what is inside W');
    await click(u.steps[0].drop);
    let l = await menu();
    same(l.items.map((i) => [i.label, i.detail, i.current]), [['W', '2', true], ['H', '1', false]], 'after ⌂: the main branches (how many inside), the path\'s own marked');
    same(l.filter, false, 'a short list has no filter box');
    await click(l.items[1]);
    same(await menu(), null, 'a choice closes the list');
    same(await drawn(), ['H', 'Top', 'h1'], 'H is shown alone');
    // Down through the level row: W › a › a1 › a1x, one click at a time.
    await click((await ui()).steps[0]);
    await level('W'); await level('a'); await level('a1'); await level('a1x');
    u = await ui();
    same(labels(u), ['⌂', 'W', 'a', 'a1', 'a1x'], 'the path goes down to a1x');
    ok(u.steps[4].last && !u.steps[4].drop && !u.steps[4].pull, 'a leaf alone at its level: no ▾, and the level row is empty');
    same((await m(() => map.branchBar())).levels, [], 'a leaf has nothing inside');
    // The › after a middle step lists its children, the way through marked.
    await click(u.steps[2].drop);
    l = await menu();
    same(l.items.map((i) => [i.label, i.current]), [['a1', true], ['a2', false]], 'after a: its children');
    await page.keyboard.press('Escape'); await settle();
    // Alt+↑ one level at a time (there is no ↑ button).
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(labels(await ui()), ['⌂', 'W', 'a', 'a1'], 'Alt+↑ goes to the parent');
    await page.keyboard.press('Alt+ArrowUp'); await page.keyboard.press('Alt+ArrowUp'); await page.keyboard.press('Alt+ArrowUp'); await settle();
    same([labels(await ui()), (await drawn()).length], [['⌂'], 9], 'three more: the whole file');
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    ok((await m(() => map.notices())).some((t) => t.includes('no file has a door')), 'at the top of the file with no door above: it says so and stays');
    same(await m(() => map.currentPath()), 'Deep.forma');
    await page.close();
  });

  await part('path bar: a floating Node is a level button, a long ▾ list has a filter (desktop)', async () => {
    const { page, m } = await open(false, ON);
    const settle = () => page.waitForTimeout(450);
    const click = async (p) => { await page.mouse.click(p.x, p.y); await settle(); };
    await m(() => map.addFloating(Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, title: `Float ${i}`, position: { x: i * 200, y: 700 } }))));
    await settle();
    await page.setViewportSize({ width: 1800, height: 800 }); await settle();
    await click(await m(() => map.barPoint('Float 0', 'level')));
    let u = await m(() => map.pathUi());
    same(labels(u), ['⌂', 'Float 0'], 'a floating Node: ⌂ › Float 0, no Floating step');
    await click(u.steps[1]);
    const l = await m(() => map.pathMenu());
    same([l.items.length > 12, l.filter], [true, true], 'its ▾ lists every one at its level, and a filter box over ten');
    await page.keyboard.type('float 7'); await settle();
    same((await m(() => map.pathMenu())).items.map((i) => i.label), ['Float 7'], 'typing filters');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => map.drawnNames()).then((n) => n.sort()), ['Central', 'Float 7'], 'Enter shows that one alone');
    same(labels(await m(() => map.pathUi())), ['⌂', 'Float 7'], 'still one step under ⌂');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(labels(await m(() => map.pathUi())), ['⌂'], 'Alt+↑ goes up to ⌂');
    // Esc closes a list.
    await click(await m(() => map.barPoint('Float 1', 'level')));
    u = await m(() => map.pathUi());
    await click(u.steps[0].drop);
    ok(await m(() => map.pathMenu()), 'a list opens');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.pathMenu()), null, 'Esc closes it');
    await page.setViewportSize({ width: 1200, height: 800 }); await settle();
    await page.close();
  });

  await part('path bar: a door file starts at ⌂, Alt+↑ crosses the door at the top of the file (desktop)', async () => {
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
    same(labels(u), ['⌂'], 'the path starts in this file: no file above is a step (Obsidian shows the file)');
    same((await m(() => map.branchBar())).levels, ['Dr J', 'Dr Y'], 'the level row: this file\'s branches');
    await click(await m(() => map.barPoint('Dr J', 'level')));
    same(labels(await m(() => map.pathUi())), ['⌂', 'Dr J'], 'looking at Dr J');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same([await m(() => map.currentPath()), labels(await m(() => map.pathUi()))], [RA, ['⌂']], 'the first Alt+↑ stays in the file: one level only');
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
    same([labels(u)[0], labels(u).slice(-1)[0]], ['⌂', 'Fourth level words'], 'the first and the last step stay');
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

  // ---- the phone: ⌂, the path and ☰ in one 44 px row; real touch (CDP) ----
  await part('path bar: one row on a phone, tap the last step for its list (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const ui = () => m(() => map.pathUi());
    const sheet = () => m(() => map.pathSheet());
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const last = async () => { const u = await ui(); return u.steps[u.steps.length - 1]; };
    await m((d) => map.putTree('Deep.forma', d), DEEP);
    await m(() => map.openPath('Deep.forma')); await settle();
    same(labels(await ui()), ['⌂'], '⌂ alone to start with');
    // ⌂ alone opens the list of the file's level: what is inside it.
    await tap(await last());
    let s = await sheet();
    same(s.items.map((i) => [i.head, i.label, i.detail]), [['Inside', 'W', '2'], ['Inside', 'H', '1']], '⌂ lists the main branches');
    await tap(s.items[0]);
    let u = await ui();
    same(labels(u), ['⌂', 'W'], 'the path: ⌂ › W');
    ok(u.steps.every((st) => st.drop === null), 'a phone has no › buttons (too small), and no ↑ button');
    // The row: 44 px, and clear of the round buttons and the note page.
    const row = await m(() => { const r = document.querySelector('.fn-fpath').getBoundingClientRect(); const q = document.querySelector('.fn-fhome').getBoundingClientRect(), s = document.querySelector('.fn-fdisplay').getBoundingClientRect(); return { h: r.height, home: [q.width, q.height], display: [s.width, s.height] }; });
    ok(row.h >= 44 && row.h <= 46 && row.home[0] >= 44 && row.home[1] >= 44 && row.display[0] >= 44 && row.display[1] >= 44, `one 44 px row; ⌂ and ☰ are touch targets (${JSON.stringify(row)})`);
    ok(!(await m(() => !!document.querySelector('.fn-fgoup'))), 'there is no ↑ button');
    const bx = await m(() => map.barBox());
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    ok(bx.bar && bx.others.every((o) => !hit(bx.bar, o)), `the bar overlaps nothing (${JSON.stringify(bx)})`);
    // Tap the last step: what is inside it, and who else is at its level.
    await tap(await last());
    s = await sheet();
    same(s.items.map((i) => [i.head, i.label, i.detail, i.current]), [['Inside', 'a', '2', false], ['Inside', 'b', '', false], ['Same level', 'W', '2', true], ['Same level', 'H', '1', false]], 'the sheet: inside W, and the main branches with W marked');
    ok(s.items.every((i) => i.h >= 48), `every line is 48 px or more (${s.items.map((i) => i.h)})`);
    await tap(s.items[0]);
    same(await sheet(), null, 'a choice closes the sheet');
    same(labels(await ui()), ['⌂', 'W', 'a'], 'a: ⌂ › W › a');
    await tap(await last()); await tap((await sheet()).items[0]);
    same(labels(await ui()), ['⌂', 'W', 'a', 'a1'], 'down once more: a1');
    // A leaf has nobody inside, but its level has other Nodes.
    await tap(await last()); s = await sheet();
    same(s.items.map((i) => [i.head, i.label]), [['Inside', 'a1x'], ['Same level', 'a1'], ['Same level', 'a2']], 'a1: a1x inside; a1 and a2 at its level');
    await tap(s.items[2]);
    same(labels(await ui()), ['⌂', 'W', 'a', 'a2'], 'a tap on a2 goes to it');
    await tap(await last());
    same((await sheet()).items.map((i) => i.label), ['a1', 'a2'], 'a2 has nothing inside: only its level is listed');
    await tap({ x: 20, y: 120 }); // the dark part above the sheet
    same(await sheet(), null, 'a tap outside closes the sheet');
    same(labels(await ui()), ['⌂', 'W', 'a', 'a2'], 'and goes nowhere');
    // A tap on a step goes up to it; ⌂ goes to all.
    u = await ui();
    await tap(u.steps[2]);
    same(labels(await ui()), ['⌂', 'W', 'a'], 'a tap on a step goes there');
    await tap((await ui()).steps[0]);
    same([labels(await ui()), (await m(() => map.drawnNames())).length], [['⌂'], 9], 'a tap on ⌂ goes to all');
    await page.close();
  });

  await part('path bar: a door file on a phone starts at ⌂ (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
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
    same(u.steps.map((s) => s.label), ['⌂'], 'the path starts at ⌂: no file above');
    ok(u.steps.every((s) => s.h >= 44), 'every step is 44 px high');
    await tap(u.steps[0]);
    let s = await m(() => map.pathSheet());
    same(s.items.map((i) => [i.head, i.label]), [['Inside', 'Dr J'], ['Inside', 'Dr Y']], 'inside this file: its branches');
    await tap(s.items[0]);
    u = await m(() => map.pathUi());
    same(u.steps.map((x) => x.label), ['⌂', 'Dr J'], '⌂ › Dr J');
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
    // ⌂'s list has the note; a tap on it looks at it alone.
    await tap(await m(() => map.pathUi().steps[0]));
    const s0 = await m(() => map.pathSheet());
    await tap(s0.items.find((i) => i.label === 'Shopping'));
    const N = 'note:Shopping';
    ok((await m(() => map.drawnNames())).includes(N), 'the note is drawn');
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

  await part('path bar: a long path scrolls on a phone, the last step stays in sight and ⌂ at the left (phone)', async () => {
    const { page, m } = await open(true, ON);
    const settle = () => page.waitForTimeout(450);
    const LONG = [{ id: 'l1', title: 'First level words', kids: [{ id: 'l2', title: 'Second level words', kids: [{ id: 'l3', title: 'Third level words', kids: [{ id: 'l4', title: 'Fourth level words', kids: [{ id: 'l5', title: 'Fifth level words' }] }] }] }] }, { id: 'o', title: 'Other' }];
    await m((d) => map.putTree('Long.forma', d), LONG);
    await m(() => map.openPath('Long.forma')); await settle();
    // Down to the deepest Node through the last step's sheet, five times.
    for (let i = 0; i < 5; i++) {
      const u = await m(() => map.pathUi());
      const l = u.steps[u.steps.length - 1];
      await page.touchscreen.tap(l.x, l.y); await settle();
      const s = await m(() => map.pathSheet());
      const inside = s.items.find((x) => x.head === 'Inside');
      await page.touchscreen.tap(inside.x, inside.y); await settle();
    }
    const u = await m(() => map.pathUi());
    same(u.steps.length, 6, 'six steps: ⌂ and the five levels');
    const w = await m(() => ({ vw: innerWidth, scroll: document.querySelector('.fn-fpath').scrollLeft }));
    const lastStep = u.steps[u.steps.length - 1];
    ok(w.scroll > 0, `the row scrolled to the end (${w.scroll})`);
    ok(lastStep.x + 20 <= w.vw && lastStep.x > 0, `the last step is in sight (${Math.round(lastStep.x)} of ${w.vw})`);
    ok(u.steps[0].x > 0 && u.steps[0].x < 100, `⌂ stays at the left (${Math.round(u.steps[0].x)})`);
    ok(u.display && u.display.x > w.vw - 80, `☰ stays at the right (${u.display && Math.round(u.display.x)})`);
    await page.close();
  });
}
