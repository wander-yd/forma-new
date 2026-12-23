// Files in a Node's title (refactor step 4), with a real mouse and touch: the video, PDF or other file written there shows
// as its card without opening the title for typing (it used to show only while typing), a click plays or opens it, and
// what was drawn stays right when the file goes, when the Node moves and when the map is zoomed far out.
export async function titleFileChecks({ part, open, ok, same, makePng }) {
  const TITLE = 'Trip **video**![[clip.mp4]]\nand ![[paper.pdf]]';
  /** A map with Node "files" (a video, words, a PDF) under Node "a". */
  const begin = async (phone) => {
    const { page, m } = await open(phone);
    const settle = () => page.waitForTimeout(450);
    await m(() => { map.vaultPut('Attachments/clip.mp4', new Array(2048).fill(7)); map.vaultPut('Attachments/paper.pdf', new Array(3072).fill(1)); });
    await m((t) => map.graft('a', { id: 'files', title: t }), TITLE);
    await m(() => map.select([]));
    await m((t) => map.lookAt(t, 1), TITLE); await settle();
    return { page, m, settle, cards: () => m(() => map.titleCards('files')) };
  };

  await part('files in a Node title (desktop)', async () => {
    const { page, m, settle, cards } = await begin(false);
    const shown = await cards();
    same(shown.map((c) => [c.name, c.detail, c.play, c.missing]), [['clip.mp4', 'MP4 · 2 KB', true, false], ['paper.pdf', 'PDF · 3 KB', false, false]], 'a Node shows its video and its PDF without being typed in');
    ok(shown.every((c) => c.inside), 'the cards are inside the Node');
    const words = await m((t) => map.drawn(t), TITLE);
    ok(words.pieces.some((p) => p.text === 'video' && p.weight === '700') && !words.pieces.some((p) => p.text.includes('![[')), `the words keep their formatting, and no symbols show (${JSON.stringify(words.pieces.map((p) => p.text))})`);

    // Ctrl+click picks the Node; a click on the video plays it over its card, and the player follows the map.
    await page.keyboard.down('Control'); await page.mouse.click(shown[0].x, shown[0].y); await page.keyboard.up('Control'); await settle();
    same([await m(() => map.player()), await m(() => map.selected())], [null, [TITLE]], 'Ctrl+click on the card picks the Node, and plays nothing');
    await m(() => map.select([])); await settle();
    await page.mouse.click(shown[0].x, shown[0].y); await settle();
    const over = await m(() => map.player());
    ok(over && over.kind === 'video' && Math.abs(over.x + over.w / 2 - shown[0].x) < 40, `a click on the video's card plays it there (${JSON.stringify(over)})`);
    same([await m(() => map.selected()), await m(() => map.editing())], [[TITLE], null], '…the Node is selected, and not typed in');
    await page.keyboard.press('Escape'); await settle();
    same(await m(() => map.player()), null, 'Escape closes it');

    // A click on the PDF opens it in Obsidian, as in a note box.
    const pdf = (await cards())[1];
    await page.mouse.click(pdf.x, pdf.y); await settle();
    same(await m(() => map.vaultLinks()), ['paper.pdf'], 'a click on the PDF\'s card opens it');

    // Typed in and left with Escape: the cards are back.
    await m((t) => map.select([t]), TITLE); await m(() => map.focus());
    await page.keyboard.press('F2'); await settle();
    ok((await m(() => map.editing())) !== null, 'F2 types in the title');
    await page.keyboard.press('Escape'); await settle();
    same((await cards()).length, 2, 'after typing the cards are drawn again');

    // A Node added above moves it: the cards move with it, and are not built again.
    const y0 = (await cards())[0].y;
    await m(() => { document.querySelector('g[data-id="files"] .fn-media').dataset.mine = '1'; map.addLeaf('a1', 'above one'); map.addLeaf('a1', 'above two'); map.addLeaf('a1', 'above three'); }); await settle();
    ok(Math.abs((await cards())[0].y - y0) > 1 && await m(() => document.querySelector('g[data-id="files"] .fn-media')?.dataset.mine === '1'), 'the Node moved, with the card it had');

    // A Node made narrower than a card: the card is as narrow, not cut off.
    await m(() => map.graft('a', { id: 'narrow', title: '![[paper.pdf]]', customWidth: 120 })); await settle();
    const [narrow] = await m(() => map.titleCards('narrow'));
    ok(narrow?.inside, `a card in a narrow Node is as narrow as the Node (${JSON.stringify(narrow)})`);

    // The file is deleted: its card says so.
    await m(() => map.vaultDelete('Attachments/clip.mp4')); await settle();
    same((await cards()).map((c) => [c.name, c.missing]), [['Missing: clip.mp4', true], ['paper.pdf', false]], 'a deleted video says it is missing');
    await page.close();
  });

  await part('files in a Node title: damaged pictures, links, boards (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    // A picture that cannot be read keeps its number: a press on the next one picks that one.
    await m((png) => { map.vaultPut('Attachments/bad.png', [1, 2, 3]); map.vaultPut('Attachments/good.png', png); }, [...makePng(200, 100, [80, 140, 200])]);
    await m(() => map.graft('a', { id: 'two', title: 'x ![[bad.png|100x80]] ![[good.png|100x50]]' }));
    // (A link with no words to a note with a long title.)
    await m(() => { map.graft('b', { id: 'long', title: 'Quarterly planning for the whole team and everyone else' }); map.graft('b', { id: 'link', title: 'see [[#^long]]' }); });
    await m(() => map.select([])); await m(() => map.lookAt('A', 1)); await settle();
    same((await m(() => map.titleCards('two'))).map((c) => c.name), ['Cannot show: bad.png'], 'a damaged picture says it cannot be shown');
    const [good] = await m(() => map.titlePictures());
    await page.mouse.click(good.x, good.y); await settle();
    const se = await m(() => map.titleHandle('se'));
    await page.mouse.move(se.x, se.y); await page.mouse.down(); await page.mouse.move(se.x + 50, se.y, { steps: 6 }); await page.mouse.up(); await settle();
    same((await m(() => map.topicOf('two'))).title, 'x ![[bad.png|100x80]] ![[good.png|150x75]]', 'the picture that was pressed is resized, not the damaged one before it');
    const link = await m(() => { const el = document.querySelector('g[data-id="link"] .fn-title'), fo = el.closest('foreignObject'); return [el.textContent, el.scrollHeight <= fo.height.baseVal.value + 1]; });
    same(link, ['see #^long', true], 'a link with no words stays as written, and is not cut off');

    // A map with an open board is opened again: its formatted titles are measured together, not one by one.
    await m(() => { for (let i = 0; i < 30; i++) map.graft('b', { id: `rich${i}`, title: `Item **${i}**` }); map.seedBoards(1); }); await settle();
    const times = await m(async () => {
      let n = 0; // (heard after the measuring, which has taken the titles out of their rows again)
      const seen = new MutationObserver((l) => { for (const r of l) for (const e of r.addedNodes) if (r.target.classList?.contains('fn-measure') && e.firstElementChild && !e.querySelector('.fn-note')) n++; });
      seen.observe(document.body, { childList: true, subtree: true });
      await map.reopenHere();
      seen.disconnect();
      return n;
    });
    ok(times > 0 && times <= 4, `the titles are measured together (${times} times)`);
    await page.close();
  });

  await part('files in a Node title (phone)', async () => {
    const { page, m, settle, cards } = await begin(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(); };
    ok((await cards()).length === 2 && (await cards()).every((c) => c.inside), 'phone: the cards show, inside the Node');
    await tap((await cards())[0]);
    same([await m(() => map.selected()), await m(() => map.player())], [[TITLE], null], 'phone: the first tap on a card selects the Node');
    await m((t) => map.lookAt(t, 1), TITLE); await settle();
    await tap((await cards())[0]);
    same((await m(() => map.player()))?.kind, 'video', 'phone: a tap on the video of the selected Node plays it');
    await page.keyboard.press('Escape'); await m(() => map.select([])); await settle(); // (the player covers the other card)
    await m((t) => map.lookAt(t, 1), TITLE); await settle();
    const p = (await cards())[1];
    await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(60); await page.touchscreen.tap(p.x, p.y); await settle();
    same([await m(() => map.editing()), await m(() => map.vaultLinks())], [TITLE, []], 'phone: a double tap types in the title, and opens nothing');
    await page.close();
  });
}
