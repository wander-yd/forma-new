// Links in a Node's title (design node-title-editing.md, option A, step A3), with a real mouse and touch: a click on a
// link drawn in a Node title opens it, right-click (desktop) and ⋮ (phone) offer Add link…, and the phone's typing bar
// has B, I and a link button for the title in its text box.
export async function titleLinkChecks({ part, open, ok, same }) {
  await part('links in a Node title (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const title = 'See [docs](https://example.com/a) and [[#^b|B node]]';
    await m((t) => map.graft('a', { id: 'lk', title: t }), title);
    await m((t) => map.lookAt(t, 1), title); await settle();

    // A click on the link opens it; the title is not opened for typing.
    const web = await m(() => map.titleLink('lk', 'docs'));
    ok(web && web.href === 'https://example.com/a' && web.cursor === 'pointer', `a link in a Node title is drawn as a link, with a pointer (${JSON.stringify(web)})`);
    await page.mouse.click(web.x, web.y); await settle();
    same(await m(() => map.opened()), ['https://example.com/a'], 'a click on a link in a Node title opens it');
    same(await m(() => map.editing()), null, '…and does not open the title for typing');

    // Ctrl+click on the link adds the Node to the selection, as Ctrl+click on any Node (a Node that is all link can be picked).
    await m(() => map.select(['A1']));
    const web2 = await m(() => map.titleLink('lk', 'docs'));
    await page.keyboard.down('Control'); await page.mouse.click(web2.x, web2.y); await page.keyboard.up('Control'); await settle();
    same((await m(() => map.opened())).length, 1, 'Ctrl+click on the link does not open it');
    same(await m(() => map.selected()), ['A1', title], '…it adds the Node to the selection');

    // A double click on the link opens it once (no second tab).
    await m(() => map.select([]));
    const web3 = await m(() => map.titleLink('lk', 'docs'));
    await page.mouse.dblclick(web3.x, web3.y); await settle();
    same((await m(() => map.opened())).length, 2, 'a double click on the link opens it once');

    // A link to a Node goes there.
    const wiki = await m(() => map.titleLink('lk', 'B node'));
    ok(!!wiki, 'a link to a Node is drawn as a link too');
    await page.mouse.click(wiki.x, wiki.y); await settle();
    same(await m(() => map.selected()), ['B'], 'a click on a link to a Node goes to that Node');

    // A click on the words that are no link selects the Node, as before.
    await m((t) => map.lookAt(t, 1), title); await settle();
    const plain = await m(() => { const p = document.querySelector('g[data-id="lk"] .fn-title p'), range = document.createRange(); range.selectNode(p.firstChild); const t = range.getBoundingClientRect(); return { x: t.left + t.width / 2, y: t.top + t.height / 2 }; });
    await page.mouse.click(plain.x, plain.y); await settle();
    same(await m(() => map.selected()), [title], 'a click on the other words selects the Node');

    // Right-click, Add link…: the title opens in the editor with the link box, its words already in it.
    await m(() => map.lookAt('A2', 1)); await settle();
    const p = await m(() => map.point('A2'));
    await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); await settle();
    await m(() => map.pick(['More', 'Add link…'])); await settle();
    ok(await m(() => !!document.querySelector('.fn-title-editor .fn-editor')), 'Add link… opens the title in the editor');
    same(await m(() => document.querySelector('.fn-linkbox .fn-lb-text')?.value ?? null), 'A2', '…with the link box, showing the title\'s words');
    ok(await m(() => document.activeElement?.classList.contains('fn-lb-addr') ?? false), '…and the caret in the address');
    same(await m(() => map.typingMarks()), [false, false, false], 'no B, I or link buttons on the typing bar: the top bar has them');
    await page.keyboard.type('https://x.org');
    await page.keyboard.press('Enter'); await settle();
    same(await m(() => !!document.querySelector('.fn-linkbox')), false, 'Enter in the box sets the link and closes the box');
    ok(await m(() => !!document.querySelector('.fn-title-editor .fn-editor')), '…and the title is still open');
    await page.keyboard.press('Enter'); await settle();
    ok((await m(() => map.tree())).includes('[A2](https://x.org)'), `the whole title is the link (${await m(() => map.tree())})`);
    await page.close();
  });

  await part('links in a Node title (phone)', async () => {
    const { page, m, at } = await open(true);
    const settle = () => page.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    const title = 'Read [docs](https://example.com/p)';
    await m((t) => map.graft('a', { id: 'lk', title: t }), title);
    await m(() => map.select([])); // (a graft selects the new Node)
    await m((t) => map.lookAt(t, 1), title); await settle();

    // The first tap selects the Node (a Node that is all link can still be picked by a finger); a tap on its link then opens it.
    await tap(await m(() => map.titleLink('lk', 'docs')));
    same(await m(() => map.opened()), [], 'phone: the first tap on a link in a Node title selects the Node');
    same(await m(() => map.selected()), [title], 'phone: …the Node is selected');
    await m(() => map.lookAt('Read [docs](https://example.com/p)', 1)); await settle();
    await tap(await m(() => map.titleLink('lk', 'docs')));
    same(await m(() => map.opened()), ['https://example.com/p'], 'phone: a tap on the link of the selected Node opens it');
    same(await m(() => map.editing()), null, 'phone: …and does not open the title for typing');
    // A double tap on the link of a Node that is not selected types in its title, as a double tap on any Node.
    await m(() => map.select([]));
    const dt = await m(() => map.titleLink('lk', 'docs'));
    await page.touchscreen.tap(dt.x, dt.y); await page.waitForTimeout(60); await page.touchscreen.tap(dt.x, dt.y); await settle();
    same(await m(() => map.editing()), title, 'phone: a double tap on the link types in the title');
    same((await m(() => map.opened())).length, 1, 'phone: …and does not open the link');
    await m((l) => map.clickButton(l), 'Done'); await settle();

    // The typing bar has B, I and a link button for the title's text box.
    await m(() => map.select([])); // (the dark menu of a selected Node could sit over the next one)
    await m(() => map.lookAt('A1', 1)); await settle();
    await tap(await at('A1'));
    await m((l) => map.clickButton(l), 'Edit'); await settle();
    same(await m(() => map.editing()), 'A1', 'phone: Edit opens the title');
    same(await m(() => map.typingMarks()), [true, true, true], 'phone: the typing bar has B, I and a link button');
    same(await m(() => map.typingRound()), true, 'phone: the round + ↳ ✓ buttons are drawn while typing (the control for the desktop check)');
    const bar = await m(() => [...document.querySelectorAll('button[data-typing]')].map((b) => b.getBoundingClientRect().height));
    ok(bar.every((h) => h >= 44), `phone: each is at least 44 px tall (${bar})`);
    const press = async (label) => { const b = await m((l) => { const r = document.querySelector(`button[aria-label="${l}"][data-typing]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, label); await tap(b); };
    await m(() => document.activeElement.select());
    await press('Bold');
    same(await m(() => map.editing()), '**A1**', 'phone: B puts ** around the picked words');
    await press('Bold');
    same(await m(() => map.editing()), 'A1', 'phone: B again takes them off');
    await press('Italic');
    same(await m(() => map.editing()), '*A1*', 'phone: I puts * around them');
    await press('Italic');
    same(await m(() => map.editing()), 'A1', 'phone: I again takes it off, and the title is still open');
    await m(() => document.execCommand('undo')); await settle();
    same(await m(() => map.editing()), '*A1*', 'phone: the text box\'s own undo takes a button back, as typing');
    await m(() => document.activeElement.select());
    await press('Italic');
    same(await m(() => map.editing()), 'A1', 'phone: I on picked words with their own * takes it off');

    // The link button: the link box fills the screen, with the picked words; OK puts the link in the title.
    await press('Add link');
    ok(await m(() => { const b = document.querySelector('.fn-linkbox.fn-lb-full'); return !!b && b.getBoundingClientRect().width >= window.innerWidth - 2; }), 'phone: the link box fills the screen');
    same(await m(() => document.querySelector('.fn-linkbox .fn-lb-text').value), 'A1', 'phone: it shows the picked words');
    const btns = await m(() => [...document.querySelectorAll('.fn-linkbox .fn-lb-buttons button')].map((b) => b.getBoundingClientRect().height));
    ok(btns.length === 2 && btns.every((h) => h >= 44), `phone: OK and Cancel are 44 px tall, with no note page opened before (${btns})`);
    await m(() => { const a = document.querySelector('.fn-lb-addr'); a.focus(); a.value = 'https://x.org'; a.dispatchEvent(new Event('input', { bubbles: true })); });
    await tap(await m(() => { const r = document.querySelector('.fn-lb-ok').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    same(await m(() => !!document.querySelector('.fn-linkbox')), false, 'phone: OK closes the box');
    same(await m(() => map.editing()), '[A1](https://x.org)', 'phone: the words are a link in the title, still open for typing');
    await m((l) => map.clickButton(l), 'Done'); await settle();
    ok((await m(() => map.tree())).includes('[A1](https://x.org)'), `phone: Done keeps it (${await m(() => map.tree())})`);

    // ⋮, Add link…: the title opens with the link box; Cancel leaves the title open and as it was.
    await m(() => map.lookAt('A2', 1)); await settle();
    await tap(await at('A2'));
    await m((l) => map.clickButton(l), '⋮'); await settle();
    await m(() => map.pick(['Add link…'])); await settle();
    same(await m(() => document.querySelector('.fn-linkbox .fn-lb-text')?.value ?? null), 'A2', 'phone: ⋮ Add link… opens the link box with the title\'s words');
    await tap(await m(() => { const r = document.querySelector('.fn-lb-cancel').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    same(await m(() => !!document.querySelector('.fn-linkbox')), false, 'phone: Cancel closes the box');
    same(await m(() => map.editing()), 'A2', 'phone: …and the title is still open, as it was');
    await m((l) => map.clickButton(l), 'Done'); await settle();

    // A title with a picture among its words: Add link… puts the link at the end, so the picture stays a picture.
    const pic = '![[p.png|20x20]] Plan';
    await m((t) => map.graft('b', { id: 'pic', title: t }), pic);
    await m((t) => { map.select([t]); map.lookAt(t, 1); }, pic); await settle();
    await m((l) => map.clickButton(l), '⋮'); await settle();
    await m(() => map.pick(['Add link…'])); await settle();
    same(await m(() => document.querySelector('.fn-linkbox .fn-lb-text')?.value ?? null), '', 'phone: a title with a picture is not picked whole for its link');
    await tap(await m(() => { const r = document.querySelector('.fn-lb-cancel').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    await m((l) => map.clickButton(l), 'Done'); await settle();
    ok((await m(() => map.tree())).includes(pic), 'phone: the title is as it was');
    await page.close();
  });
}
