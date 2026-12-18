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
}
