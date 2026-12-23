// A pasted web address takes its page's title (src/linktitle.ts, mapview/linktitles.ts): on the map, in a note being
// typed and in a title's text box, with each thing that can happen before the title comes. The web is faked
// (fake-obsidian.ts requestUrl).
export async function linkTitleChecks({ part, open, ok, same }) {
  const url = 'https://example.com/forma';
  const link = `[Forma – GitHub](${url})`;
  await part('titles of pasted links (desktop)', async () => {
    const { page, m } = await open(false);
    const settle = () => page.waitForTimeout(450);
    const tree = () => m(() => map.tree());
    const count = async (s) => (await tree()).split(s).length - 1;
    const paste = async () => { await m((u) => { map.focus(); map.setClipboard(u); }, url); await page.keyboard.press('Control+v'); await settle(); };
    await m((u) => map.webPage(u, 'Forma – GitHub'), url);

    // With a Node selected: a child Node with the address, then its title; Ctrl+Z gives the address back.
    await m(() => map.select(['A1']));
    await paste();
    same(await count(link), 1, `a pasted address takes the page's title (${await tree()})`);
    await m(() => map.undo()); await settle();
    same([await count(link), await count(url)], [0, 1], 'undo brings the address back');
    await m(() => map.undo()); await settle();
    same(await count(url), 0, 'and a second undo takes the paste away');

    // Undone before the title came: nothing comes back.
    await m((u) => map.webPage(u, 'Forma – GitHub', true), url);
    await m(() => map.select(['A1']));
    await paste();
    same(await count(url), 1, 'the address is there at once, before the title');
    await m(() => map.undo()); await m(() => map.webRelease()); await settle();
    same(await count('example.com'), 0, 'a paste undone before the title came stays undone');

    // In a note being typed.
    const [id] = await m(() => map.addNotes([{ x: 500, y: 300, text: 'Links' }]));
    const openNote = async () => {
      await m((i) => map.lookAt(map.titleOfId(i), 1), id); await settle();
      const box = await m((i) => map.noteBox(i), id);
      await page.mouse.dblclick((box.left + box.right) / 2, box.bottom - 6); await settle();
      await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
    };
    await openNote();
    await m((u) => map.pasteText(u), url); await settle();
    same(await m(() => map.editing()), 'Links\nForma – GitHub'.replace('Forma – GitHub', link), 'in a note being typed the title comes where the address was');
    await page.keyboard.press('Control+z'); await settle();
    same(await m(() => map.editing()), `Links\n[${url}](${url})`, 'Ctrl+Z in the note gives the address back');
    await page.keyboard.press('Escape'); await settle();
    await m(() => map.undo()); await settle();

    // The note closed before the title came: the title goes into the saved note.
    await m((u) => map.webPage(u, 'Forma – GitHub', true), url);
    await openNote();
    await m((u) => map.pasteText(u), url);
    await page.keyboard.press('Escape'); await settle();
    await m(() => map.webRelease()); await settle();
    same(await m((i) => map.noteTextOf(i), id), `Links\n${link}`, 'a note closed before the title came still gets it');

    // Another note opened for typing before the title came: it waits for that to end, and its own undo step stays.
    await m((u) => map.webPage(u, 'Forma – GitHub', true), url);
    await m(() => map.select(['A1']));
    const had = await count(link);
    await paste();
    await openNote();
    await m(() => map.webRelease()); await page.waitForTimeout(1200);
    same(await count(link), had, 'a title does not come in while a note is being typed in');
    await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
    same(await count(link), had + 1, 'it comes when the typing ends');

    // Off in the settings: the address stays and the site is not asked.
    await m(() => { map.linkTitles(false); map.select(['A1']); });
    const asked = (await m(() => map.webAsked())).length;
    await paste();
    same((await m(() => map.webAsked())).length, asked, 'with the setting off no site is asked');
    await page.close();
  });

  await part('titles of pasted links (phone)', async () => {
    const { page, m } = await open(true);
    const settle = () => page.waitForTimeout(450);
    await m((u) => map.webPage(u, 'Forma – GitHub', true), url);
    const p = await m(() => map.point('A'));
    await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(100);
    await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(100);
    // The browser's own paste puts the words in (over the title, selected); a synthetic event does not, so they
    // are put in after it, as the browser does.
    await m(() => document.activeElement.select()); // (WebKit does not keep the title selected on its own)
    await m((u) => map.pasteText(u), url);
    await page.keyboard.insertText(url);
    same(await m(() => map.editing()), url, 'phone: the address is in the title at once');
    await m(() => map.webRelease()); await settle();
    same(await m(() => map.editing()), link, 'phone: a title being typed gets the page\'s title');
    await m(() => document.execCommand('undo')); await settle();
    same(await m(() => map.editing()), url, 'phone: the text box\'s own undo gives the address back');
    await page.close();
  });
}
