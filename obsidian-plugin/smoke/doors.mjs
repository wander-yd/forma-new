// Doors (design docs/design/map-levels.md, LV2; src/door.ts, src/mapview/doors.ts): a Node that stands for another Forma
// file. Made from the menu, its mark shows what is inside; a click (or a tap on a selected one) opens the file in the same tab, and the path
// above the space (or Alt+↑) leads back up, to the door it came by. Real mouse, keys and touch in the real view.
export async function doorChecks({ part, open, ok, same }) {
  const RA = 'Areas/RA.forma';
  const RA_ROOT = `root-${RA}`;

  await part('doors: make one, open its file and come back (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]), [RA]);
    // Right-click on B, More, Make it a door to a file…, then the file from the list (typed, Enter).
    const b = await at('B');
    await m(([x, y]) => map.contextMenu(x, y), [b.x, b.y]);
    await m(() => map.pick(['More', 'Make it a door to a file…']));
    await settle();
    await page.keyboard.type('RA');
    await page.keyboard.press('Enter');
    await settle();
    same(await m(() => map.doorOf('b')), { file: RA, id: RA_ROOT }, 'B leads to the RA file');
    same(await m(() => map.selected()), ['RA'], 'the Node takes the file\'s title');
    const mark = await m(() => map.doorMark('b'));
    ok(mark && mark.label === '↘2', `its mark counts what is inside (${JSON.stringify(mark)})`);
    ok(mark.tip.includes('Dr J') && mark.tip.includes('Dr Y'), `the hover shows the first level (${mark.tip})`);

    // A click on the mark opens the file in this tab, at its central Node.
    await page.mouse.click(mark.x, mark.y); await settle();
    same((await m(() => map.openedFiles())).at(-1), { path: RA, sub: `#^${RA_ROOT}`, newTab: false }, 'the file opens in this tab');
    same(await m(() => map.currentPath()), RA);
    same((await m(() => map.pathUi())).steps.map((s) => s.label), [], 'the bar is off here, and no file above is a step of the path (Obsidian shows the file)');
    // Alt+↑ at the top of the file goes back, to the door it came by.
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'up again');
    same(await m(() => map.selectedIds()), ['b'], 'the door is selected');
    // Keys: Alt+↓ opens the selected door, Alt+↑ goes up.
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowDown'); await settle();
    same(await m(() => map.currentPath()), RA, 'Alt+↓ goes in');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'Alt+↑ goes up');
    // Remove door: a plain Node again, with its title.
    const b2 = await at('RA');
    await m(([x, y]) => map.contextMenu(x, y), [b2.x, b2.y]);
    await m(() => map.pick(['More', 'Remove door']));
    await settle();
    same(await m(() => map.doorOf('b')), null, 'no door any more');
    same(await m(() => map.doorMark('b')), null, 'no mark');
    same(await m(() => map.selected()), ['RA'], 'the title stays');
    await page.close();
  });

  await part('doors: a new Node with only a link to a Forma file is a door (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = async () => { await page.waitForTimeout(250); await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }, { id: 'dry', title: 'Dr Y' }]), [RA]);
    /** Tab on A makes a child, open for typing; [text] typed, Enter. Returns its id. */
    const add = async (text) => {
      await m(() => map.selectIds(['a'])); await m(() => map.focus());
      await page.keyboard.press('Tab'); await page.waitForTimeout(150);
      await page.keyboard.type(text); await page.keyboard.press('Enter'); await settle();
      return m(() => map.kidsOf('a').at(-1));
    };
    const door = await add('[[RA]]');
    same(await m((id) => map.doorOf(id), door), { file: RA, id: RA_ROOT }, 'only [[RA]]: a door');
    same(await m((id) => map.titleOfId(id), door), 'RA', 'with the file\'s title');
    ok((await m((id) => map.doorMark(id), door))?.label === '↘2', 'its mark counts what is inside');
    // Ctrl+Z makes it the plain link that was typed, and it stays one.
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle();
    same([await m((id) => map.doorOf(id), door), await m((id) => map.titleOfId(id), door)], [null, '[[RA]]'], 'Ctrl+Z: the plain link');
    const link = await add('Ask [[RA]] on Friday');
    same([await m((id) => map.doorOf(id), link), await m((id) => map.titleOfId(id), link)], [null, 'Ask [[RA]] on Friday'], 'a link in a sentence stays a link');
    await page.close();
  });

  await part('doors: a new Node with only a link to a Forma file is a door (phone)', async () => {
    const { page, m } = await open(true);
    const settle = async () => { await page.waitForTimeout(250); await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }]), [RA]);
    await m(() => map.selectIds(['a'])); await m(() => map.send({ do: 'add-child' })); await settle();
    // The phone's text box; its + button keeps what was typed and opens the next Node in the same text box.
    await page.keyboard.type('[[RA]]');
    await m(() => map.send({ do: 'add-from-editor', child: false })); await settle();
    const [door, next] = await m(() => map.kidsOf('a').slice(-2));
    same(await m((id) => map.doorOf(id), door), { file: RA, id: RA_ROOT }, 'a door, while the next Node is typed in');
    same(await m(() => map.editing()), 'Child Node', 'the next Node is still open for typing');
    await page.keyboard.type('Next'); await m(() => map.send({ do: 'done-editing' })); await settle();
    same([await m((id) => map.titleOfId(id), door), await m((id) => map.titleOfId(id), next)], ['RA', 'Next'], 'each keeps its own title');
    await page.close();
  });

  await part('doors: tap a door, tap back (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }]), [RA]);
    await m(([p, r]) => { map.makeDoor('a', p, r); map.selectIds([]); }, [RA, RA_ROOT]);
    await settle(); await settle(); // the other files are read a moment after a change
    const mark = await m(() => map.doorMark('a'));
    ok(mark && mark.label === '↘1', `the mark shows (${JSON.stringify(mark)})`);
    // As with the page icon: the first tap selects the Node, a tap on the mark of the selected Node opens it.
    await page.touchscreen.tap(mark.x, mark.y); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'the first tap only selects');
    same(await m(() => map.selectedIds()), ['a']);
    const mark2 = await m(() => map.doorMark('a'));
    await page.touchscreen.tap(mark2.x - mark2.w / 2 + 2, mark2.y + mark2.h / 2 + 3); await settle(); // (a finger at the edge of the small pill still counts)
    same(await m(() => map.currentPath()), RA, 'a tap on the mark of the selected Node opens the file');
    same((await m(() => map.pathUi())).steps.map((s) => s.label), [], 'no file above is a step of the path (the way back is Obsidian\'s ←)');
    await page.close();
  });

  await part('doors: the trial setting opens a page at its first mind map (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(() => map.putPage('Page.forma', 'Page', [{ id: 'lone', x: 0, y: 100 }, { id: 'tree', x: 0, y: 1600, kids: [{ id: 'leaf' }] }]));
    await m(() => map.makeDoor('b', 'Page.forma', 'page-Page.forma'));
    await settle(); await settle();
    const go = async (on) => {
      await m((v) => map.doorsIntoPage(v), on);
      await m(() => map.openPath('Map.forma')); await settle();
      const mark = await m(() => map.doorMark('b'));
      await page.mouse.click(mark.x, mark.y); await settle();
      return (await m(() => map.openedFiles())).at(-1).sub;
    };
    same(await go(false), '#^page-Page.forma', 'off: the title, as before');
    same(await go(true), '#^tree', 'on: the first mind map');
    same(await m(() => map.selectedIds()), ['tree'], 'it is selected');
    const at = await m(() => { const r = document.querySelector('g[data-id="tree"]')?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
    const size = page.viewportSize();
    ok(at && at.x > 0 && at.x < size.width && at.y > 0 && at.y < size.height, `and in view, though far down the page (${JSON.stringify(at)})`);
    await page.close();
  });

  await part('doors: a lost file, found again by its central Node (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    await m(([p]) => map.putForma(p, [{ id: 'drj', title: 'Dr J' }]), ['Moved/RA.forma']);
    // The door names where the file was; the file is elsewhere now (its central Node's id is the old one's).
    await m(([r]) => { map.putForma('Moved/RA.forma', [{ id: 'drj', title: 'Dr J' }]); map.makeDoor('b', 'Gone/RA.forma', r); }, ['root-Moved/RA.forma']);
    await settle(); await settle();
    const mark = await m(() => map.doorMark('b'));
    ok(mark && !mark.lost && mark.label === '↘1', `found by the id: not lost (${JSON.stringify(mark)})`);
    await page.mouse.click(mark.x, mark.y); await settle();
    same(await m(() => map.currentPath()), 'Moved/RA.forma', 'the file where it is now opens');
    await m(() => map.openPath('Map.forma')); await settle();
    same(await m(() => map.doorOf('b')), { file: 'Moved/RA.forma', id: 'root-Moved/RA.forma' }, 'and the door is mended');
    // No file has it: grey, and a click only says so.
    await m(() => map.makeDoor('a', 'Nowhere.forma', 'no-such-root'));
    await settle(); await settle();
    const lost = await m(() => map.doorMark('a'));
    ok(lost && lost.lost && lost.label === '↘?', `a lost door is marked (${JSON.stringify(lost)})`);
    await page.mouse.click(lost.x, lost.y); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'nothing opens');
    ok((await m(() => map.notices())).some((t) => t.includes('cannot find Nowhere')), 'a message says so');
    await page.close();
  });

  await part('doors: move a branch to its own file, Ctrl+Z leaves it, bring back (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(120); };
    const original = await m(() => map.mapText());
    const a = await at('A');
    await m(([x, y]) => map.contextMenu(x, y), [a.x, a.y]);
    await m(() => map.pick(['More', 'Move to its own file']));
    await settle();
    same(await m(() => map.doorOf('a')), { file: 'A.forma', id: (await m(() => map.doorOf('a')))?.id }, 'A is a door to a new file beside this one');
    same(await m(() => map.fileKids('A.forma')), ['a1', 'a2'], 'its branches are in the new file, with their ids');
    same(await m(() => map.kidsOf('a')), [], 'and no longer here');
    same(await m(() => map.filePageTitle('A.forma')), 'A', 'the new file is a page, its title is the Node\'s');
    ok((await m(() => map.doorMark('a')))?.label === '↘2', 'the door counts them');
    // The move is no undo step (Bring back is the way back): Ctrl+Z changes nothing.
    ok((await m(() => map.notices())).some((t) => t.includes('Bring back into this map undoes it')), 'the message names Bring back');
    await m(() => map.focus());
    await page.keyboard.press('Control+z'); await settle();
    same(await m(() => map.fileKids('A.forma')), ['a1', 'a2'], 'Ctrl+Z: the file keeps them');
    same(await m(() => map.kidsOf('a')), [], 'and they do not come back here');
    // Its file opens as a page: the branches stand under the title, inside the page's left edge, none on another.
    await m(() => map.selectIds(['a'])); await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowDown'); await settle();
    same(await m(() => map.currentPath()), 'A.forma', 'the door opens the new file');
    const c1 = await m(() => map.boxCorner('a1')), c2 = await m(() => map.boxCorner('a2'));
    ok(c1 && c2 && c1.x >= 0 && c2.x >= 0 && c1.y > 0 && c2.y > c1.y, `the branches stand under the title, one under the other (${JSON.stringify([c1, c2])})`);
    same(await m(() => map.overlaps()), [], 'and none is on another');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    same(await m(() => map.currentPath()), 'Map.forma', 'up again');
    // Bring back: the same map as before, the file goes to the trash.
    const d = await at('A');
    await m(([x, y]) => map.contextMenu(x, y), [d.x, d.y]);
    await m(() => map.pick(['More', 'Bring back into this map']));
    await settle();
    same(await m(() => map.mapText()), original, 'out and back: the same map');
    same(await m(() => map.fileKids('A.forma')), null, 'the file went to the trash');
    await page.close();
  });

  await part('doors: a Node with no branches gets a file of its own (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(120); };
    const b = await at('B');
    await m(([x, y]) => map.contextMenu(x, y), [b.x, b.y]);
    await m(() => map.pick(['More', 'Move to its own file']));
    await settle();
    same((await m(() => map.doorOf('b')))?.file, 'B.forma', 'B is a door to a new file beside this one');
    same(await m(() => map.filePageTitle('B.forma')), 'B', 'a page called B');
    same(await m(() => map.fileKids('B.forma')), [], 'with nothing on it yet');
    ok((await m(() => map.notices())).some((t) => t.includes('new file B')), 'a message says the file was made');
    // Nothing left this map, so Ctrl+Z still works: B is a plain Node again.
    await m(() => map.focus()); await page.keyboard.press('Control+z'); await settle();
    same(await m(() => map.doorOf('b')), null, 'Ctrl+Z takes the door away');
    await page.close();
  });

  await part('doors: Boundaries over the branches go to the page round the same trees, and come back (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    // A1 gets long Nodes under it, so that its tree is far larger on the screen than a guess from nothing would make it.
    for (let i = 0; i < 3; i++) {
      await m(() => map.selectIds(['a1'])); await m(() => map.focus());
      await page.keyboard.press('Tab'); await page.waitForTimeout(120);
      await page.keyboard.type(`A much longer line of words, number ${i}`); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    }
    for (const [ids, name] of [[['a1'], 'One'], [['a1', 'a2'], 'Both']]) {
      await m((x) => map.selectIds(x), ids); await m(() => map.command('boundary')); await page.waitForTimeout(150);
      await page.keyboard.type(name); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    }
    const had = async () => (await m(() => map.boundaries())).map((b) => [b.name, b.nodes]).sort();
    const before = await had();
    same(before, [['Both', ['A1', 'A2']], ['One', ['A1']]]);
    await m(() => map.select([]));
    const a = await at('A');
    await m(([x, y]) => map.contextMenu(x, y), [a.x, a.y]);
    await m(() => map.pick(['More', 'Move to its own file']));
    await settle();
    await m(() => map.selectIds(['a'])); await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowDown'); await settle();
    same(await m(() => map.currentPath()), 'A.forma');
    const frames = await m(() => map.freeFrames());
    same(frames.map((f) => [f.name, f.inside]).sort(), [['Both', ['A1', 'A2', 'One']], ['One', ['A1']]], 'a free Boundary round the same trees');
    for (const f of frames) {
      for (const t of f.name === 'One' ? ['A1'] : ['A1', 'A2']) {
        const r = await m((x) => map.rect(x), t);
        ok(r.left > f.left && r.right < f.right && r.top > f.top && r.bottom < f.bottom, `${t} is drawn inside ${f.name}`);
      }
    }
    same(await m(() => map.overlaps()), [], 'no Node is on another');
    await m(() => map.focus());
    await page.keyboard.press('Alt+ArrowUp'); await settle();
    const d = await at('A');
    await m(([x, y]) => map.contextMenu(x, y), [d.x, d.y]);
    await m(() => map.pick(['More', 'Bring back into this map']));
    await settle();
    same(await had(), before, 'Boundaries round the same Nodes again');
    same(await m(() => map.freeFrames()), [], 'and no free one is left');
    await page.close();
  });

  await part('doors: move a branch to its own file (phone)', async () => {
    const { page, m, at } = await open(true);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(120); };
    const a = await at('A');
    await page.touchscreen.tap(a.x, a.y); await settle();
    await m((l) => map.clickButton(l), '⋮'); await page.waitForTimeout(50);
    await m(() => map.pick(['Move to its own file']));
    await settle();
    same(await m(() => map.fileKids('A.forma')), ['a1', 'a2'], 'phone: the branches went to their own file');
    same(await m(() => map.kidsOf('a')), []);
    await page.close();
  });

  await part('doors: Move to… sends a Node to the Inbox of another page, and Undo (desktop)', async () => {
    const { page, m, at } = await open(false);
    const settle = async () => { await m(() => map.doorsIdle()); await page.waitForTimeout(150); };
    await m(() => map.putForma('Work.forma', [{ id: 'w', title: 'Week' }]));
    await settle();
    const before = await m(() => map.kidsOf('root')), there = await m(() => map.fileTree('Work.forma'));
    const b = await at('B');
    await m(([x, y]) => map.contextMenu(x, y), [b.x, b.y]);
    await m(() => map.pick(['Move to…']));
    await page.locator('small', { hasText: /^Work ›$/ }).click();
    await page.locator('small', { hasText: 'Work › Inbox' }).waitFor();
    same(await page.locator('small').first().textContent(), 'Work › Inbox', 'Inbox is first');
    await page.locator('small', { hasText: 'Work › Inbox' }).click();
    // (The move writes the other page, then this one: its message is the last thing.)
    await page.waitForFunction(() => map.notices().some((t) => t.includes('Moved to Work')));
    same(await m(() => map.kidsOf('root')), before.filter((id) => id !== 'b'), 'B left this map');
    ok((await m(() => map.fileTree('Work.forma'))).includes('Inbox/B'), 'B is in the Inbox of the other page');
    ok((await m(() => map.notices())).some((t) => t.includes('Moved to Work › Inbox')), 'the message says where');
    ok(await m(() => map.noticeButton('Undo')), 'with an Undo');
    await page.waitForFunction(() => map.notices().some((t) => t.includes('moved back')));
    await settle();
    same(await m(() => map.kidsOf('root')), before, 'Undo: B is back where it was');
    same(await m(() => map.fileTree('Work.forma')), there, 'and the other page is as before, the Inbox gone');
    await page.close();
  });
}
