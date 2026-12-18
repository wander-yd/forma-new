// A Forma space as a page (docs/design/page-space.md, PG1), driven with the real mouse, keyboard and touch: the title
// at the top left with the file's name in grey and the date, the page opening there at 100%, typing the title, Tab and
// Enter on it adding nothing, its own small menu, Back to top, a Node dropped on the title floating; and an old map
// opening exactly as before (fitted, not written).
export async function pageSpaceChecks({ part, open, ok, same }) {
  const near = (a, b, d = 2) => Math.abs(a - b) <= d;

  await part('page: a new page opens at its title (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450); // past the double-click time and the menu's tap guard
    await m(() => map.putPage('Plans/Untitled 3.forma', '', [{ id: 'n1', title: 'N1', x: 120, y: 200 }, { id: 'n2', title: 'N2', x: -200, y: 420 }, { id: 'n3', title: 'N3', x: 2400, y: 2600 }]));
    await m(() => map.openPath('Plans/Untitled 3.forma'));
    await settle();
    // The format bar floats over the top of the space: the title is just below it.
    const bar = await m(() => document.querySelector('.fn-top').getBoundingClientRect().bottom);
    const vp = await m(() => map.viewport());
    same([vp.tx, vp.ty, vp.scale], [48, bar + 32, 1], 'it opens with the title at the top left, below the format bar, at 100%');
    let t = await m(() => map.pageTitle());
    ok(!!t, 'the title is drawn');
    same([t.words, t.grey], ['Untitled 3', true], 'an empty title shows the file name in grey');
    ok(t.date.includes('2026'), `the date it was made is under the line (${t.date})`);
    same(await m(() => map.recentreLabel()), 'Back to top', 'Recentre is Back to top on a page');
    same(await m(() => map.tabTitle(1)), 'Untitled 3', 'the tab is the file name only');
    const n1 = await m(() => map.laidOut('N1'));
    ok(near(n1.left + (n1.right - n1.left) / 2, 48 + 120) && near(n1.top + (n1.bottom - n1.top) / 2, bar + 32 + 200), `a Node sits at its place, measured from the title's top-left corner (${JSON.stringify(n1)})`);

    // Click the title and type: the text box over it, Enter ends it and saves the title.
    const title = { x: t.box.left + 30, y: (t.box.top + t.box.bottom) / 2 };
    await page.mouse.click(title.x, title.y);
    await settle();
    same(await m(() => map.selected()), [''], 'a click selects the title');
    const tree = await m(() => map.pageTree());
    await m(() => map.focus());
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.pageTree()), tree, 'Tab and Enter on the title add nothing');
    await page.keyboard.press('F2');
    await settle();
    same(await m(() => map.editing()), '', 'F2 opens the title in the text box (plain words)');
    ok(await m(() => map.noteEditorOpen()) === false, 'not the note editor');
    await page.keyboard.type('Design 2.0');
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.rootTitle()), 'Design 2.0', 'Enter saves the title');
    same(await m(() => map.editing()), null, 'and ends the typing');
    t = await m(() => map.pageTitle());
    same([t.words, t.grey], ['Design 2.0', false], 'the title is drawn in its words');
    same(await m(() => map.pageTree()), tree, 'typing the title made no Node');

    // Right-click on the title: Rename and Copy link only.
    await page.mouse.move(title.x, title.y, { steps: 2 });
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [title.x, title.y]);
    same((await m(() => map.menu())).map((i) => i.title), ['Rename', 'Copy link'], 'the title\'s menu');
    await m(() => map.closeMenu());

    // A Node dragged onto the title floats there (the title takes no child).
    const from = await m(() => map.point('N1'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 20, from.y - 40, { steps: 4 });
    await page.mouse.move(title.x + 60, title.y, { steps: 8 });
    await page.mouse.up();
    await settle();
    const after = JSON.parse(await m(() => map.pageTree()));
    same(after.attached, [], 'the title has no child after the drop');
    ok(after.detached.some(([name]) => name === 'N1'), 'N1 still floats on the page');

    // Back to top, from far away.
    await m(() => map.centreAt(2000, 2000, 0.5));
    await m(() => map.clickButton('Back to top'));
    await settle();
    const back = await m(() => map.viewport());
    ok(near(back.scale, 1) && near(back.tx, 48) && near(back.ty, bar + 32), `Back to top: the title at the top left, 100% (${JSON.stringify(back)})`);

    // Show this only on a Node far down the page: the view goes to that Node, not back to the title.
    await m(() => map.select(['N3'])); await m(() => map.focus());
    await page.keyboard.press('Control+;'); await settle();
    same((await m(() => map.drawnNames())).sort(), ['Design 2.0', 'N3'], 'only the title and N3 are shown');
    const looked = await m(() => map.viewport());
    ok(looked.scale < 0.9, `what is shown is fitted, as on a mind map, not the title at 100% (${JSON.stringify(looked)})`);
    const n3 = await m(() => map.point('N3'));
    const size = await m(() => ({ w: innerWidth, h: innerHeight }));
    ok(n3.x > 0 && n3.x < size.w && n3.y > 0 && n3.y < size.h, `Show this only brings the far Node into view (${JSON.stringify(n3)})`);
    await page.keyboard.press('Control+;'); await settle();
    await page.close();
  });

  await part('page: a new page opens at its title (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Trip.forma', 'Trip', [{ id: 'n1', title: 'Pack', x: 100, y: 160 }]));
    await m(() => map.openPath('Trip.forma'));
    await settle();
    const vp = await m(() => map.viewport());
    same([vp.tx, vp.ty, vp.scale], [16, 16, 1], 'a phone opens a page at its top left, at 100%');
    const t = await m(() => map.pageTitle());
    same([t.words, t.grey], ['Trip', false], 'the title');
    ok(t.date.includes('2026'), 'with its date');
    // A tap on the title selects it; its dark menu offers Rename, not Cut or Delete.
    await page.touchscreen.tap(t.box.left + 20, (t.box.top + t.box.bottom) / 2);
    await settle();
    same(await m(() => map.selected()), ['Trip'], 'a tap selects the title');
    same(await m(() => map.addBar()), [false, false], 'the round + and child buttons are off on the title');
    await page.close();
  });

  // The page title and the file name are the same, both ways (PG2): typing the title renames the file (even one named by
  // hand), with the characters a file cannot take cleaned out of the name only; renaming the file in the file list
  // changes the title.
  await part('page: title and file name stay the same (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Mine.forma', 'Trip', [{ id: 'n1', title: 'Pack', x: 100, y: 160 }]));
    await m(() => map.openPath('Mine.forma'));
    await settle();
    const t = await m(() => map.pageTitle());
    await page.mouse.click(t.box.left + 20, (t.box.top + t.box.bottom) / 2);
    await settle();
    await m(() => map.focus());
    await page.keyboard.press('F2');
    await settle();
    await page.keyboard.press('Control+a');
    await page.keyboard.type('Rome/Plan');
    await page.keyboard.press('Enter');
    await settle();
    await m(() => map.settled());
    same([...await m(() => map.filesNamed('Rome')), ...await m(() => map.filesNamed('Mine'))], ['Rome Plan.forma'], 'the file takes the title, cleaned');
    same(await m(() => map.rootTitle()), 'Rome/Plan', 'the title keeps what was typed');
    await m(() => map.renameFileTo('Rome Plan.forma', 'Holiday.forma'));
    await m(() => map.settled());
    await settle();
    same(await m(() => map.rootTitle()), 'Holiday', 'renaming the file changes the title');
    same((await m(() => map.pageTitle())).words, 'Holiday', 'and it is drawn');
    same((await m(() => map.fileTitles('Holiday.forma')))[0], 'Holiday', 'and saved');
    same([...await m(() => map.filesNamed('Holiday')), ...await m(() => map.filesNamed('Rome'))], ['Holiday.forma'], 'no rename back');
    await page.close();
  });

  await part('page: an old map opens as before (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putTree('Old.forma', [{ id: 'a', title: 'A', kids: [{ id: 'a1' }] }, { id: 'b', title: 'B' }]));
    const before = await m(() => map.fileText('Old.forma'));
    const writes = await m(() => map.writes());
    await m(() => map.openPath('Old.forma'));
    await settle();
    await m(() => map.settled());
    same(await m(() => map.pageTitle()), null, 'no page title on a mind map');
    same(await m(() => map.recentreLabel()), 'Recentre', 'Recentre stays');
    const vp = await m(() => map.viewport());
    ok(!(vp.tx === 48 && vp.ty === 32 && vp.scale === 1), 'it opens fitted, as before');
    same(await m(() => map.writes()), writes, 'opening wrote nothing');
    ok((await m(() => map.fileText('Old.forma'))) === before, 'the file is byte for byte the same');
    await page.close();
  });
}
