// Words taken from a book to the space (src/bookquote.ts, docs/design/read-books.md §3): selected in the real reader and
// dragged, copied or dropped with a real mouse and keys; each comes with a link that leads back to its page.
export async function bookQuoteChecks({ part, open, same, ok }) {
  const LINK = /^\[\[Sea\.epub#chapter=OPS\/c2\.xhtml&at=0\.\d+\|Sea, Chapter 2\]\]$/;
  const WORDS = ['2-2 The keeper counted the waves.', '2-3 The keeper counted the waves.'];

  await part('a book quote: drag, copy and paste, the link back (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.bookBeside('Sea.epub'));
    await m(() => map.bookOpenAt('#chapter=OPS/c2.xhtml&at=0'));
    const settle = () => page.waitForTimeout(450);
    /** Selects paragraphs 2-2 and 2-3 with the mouse; returns a point on the words selected. */
    const select = async () => {
      const at = await page.evaluate(() => {
        const rect = (id) => document.getElementById(id) ?? document.querySelector(`[data-place="${id}"]`);
        const a = rect('p2-2').getClientRects()[0], text = rect('p2-3').firstChild, r = document.createRange();
        r.selectNodeContents(text);
        const b = r.getClientRects()[0];
        return { from: { x: a.left + 1, y: a.top + a.height / 2 }, to: { x: b.right - 1, y: b.top + b.height / 2 } };
      });
      await page.mouse.click(at.to.x, at.to.y + 120); // (lets go of what was selected)
      await page.mouse.move(at.from.x, at.from.y);
      await page.mouse.down();
      await page.mouse.move(at.to.x, at.to.y, { steps: 5 });
      await page.mouse.up();
      return { x: at.from.x + 60, y: at.from.y };
    };
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x - 40, from.y, { steps: 4 });
      await page.mouse.move(to.x, to.y, { steps: 8 });
      await page.mouse.up();
      await settle();
    };
    const was = await m(() => map.noteIds());
    /** The note boxes made here (the map has one of its own). */
    const notes = async () => (await m(() => map.noteIds())).filter((i) => !was.includes(i));
    const textOf = (id) => m((i) => map.noteTextOf(i), id);

    const spot = { x: 60, y: 320 };
    await drag(await select(), spot);
    same((await notes()).length, 1, 'the words dragged out are a note box');
    const [id] = await notes();
    const lines = (await textOf(id)).split('\n');
    same(lines.slice(0, -1), WORDS, 'with the words');
    ok(LINK.test(lines.at(-1)), `and under them the link to their chapter (${lines.at(-1)})`);
    const box = await m((i) => map.noteBox(i), id);
    ok(Math.abs(box.left - spot.x) < 30 && Math.abs(box.top - spot.y) < 30, `where they were let go (${JSON.stringify(box)})`);
    await m(() => map.undo()); await settle();
    same((await notes()).length, 0, 'one undo step');
    await m(() => map.redo()); await settle();

    // The link: a click opens the reader at that place.
    const link = await page.locator(`g[data-id="${(await notes())[0]}"] a.fn-wiki`).boundingBox();
    await page.mouse.click(link.x + 8, link.y + link.height / 2); await settle();
    same((await m(() => map.bookTabs())).at(-1), 'forma-book-view Attachments/Sea.epub', 'a click on the link opens the book');
    const asked = (await m(() => map.bookAsked())).at(-1);
    ok(/^#chapter=OPS\/c2\.xhtml&at=0\.\d+$/.test(asked), `at the place (${asked})`);
    await page.locator('[data-book="next"]').click();
    await page.locator('[data-book="next"]').click();
    const away = await page.locator('.fn-book-where').textContent();
    await m((s) => map.bookOpenAt(s), asked);
    const shows = () => page.evaluate(() => {
      const frame = document.querySelector('.fn-book-frame').getBoundingClientRect(), r = document.querySelector('[data-place="p2-2"]').getClientRects()[0];
      return r.left >= frame.left - 1 && r.right <= frame.right + 1;
    });
    ok(await shows(), 'the page with the words shows');
    ok((await page.locator('.fn-book-bar').textContent()).startsWith('From a link'), 'and there is a way back');
    await page.locator('[data-book="back"]').click();
    same(await page.locator('.fn-book-where').textContent(), away, 'Back goes back');

    // Ctrl+C in the book, Ctrl+V on the space.
    await m((s) => map.bookOpenAt(s), asked);
    await page.evaluate(() => document.addEventListener('copy', (e) => { window.copied = e.clipboardData.getData('text/plain'); }));
    await select();
    await page.keyboard.press('Control+c');
    const copied = await page.evaluate(() => window.copied ?? '');
    same(copied, await textOf(id), 'a copy takes the same words and link');
    await m((t) => { map.setClipboard(t); map.focus(); }, copied);
    await page.mouse.click(400, 740); // (empty space: nothing is selected, and a paste goes there)
    await page.keyboard.press('Control+v'); await settle();
    same(await Promise.all((await notes()).map(textOf)), [copied, copied], 'pasted, the link is with them');

    // Dropped into a note box that is being typed in (from a reader in another window: here selecting ends the typing,
    // so the drag's own events are sent): they go in there, the link still a link.
    const second = await m((i) => map.noteBox(i), (await notes())[1]);
    await page.mouse.dblclick(second.left + 12, second.top + 14); await settle();
    await page.evaluate(() => {
      const data = new DataTransfer(), r = document.createRange();
      r.setStart(document.querySelector('[data-place="p2-2"]').firstChild, 0);
      r.setEndAfter(document.querySelector('[data-place="p2-3"]').firstChild);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      document.querySelector('[data-place="p2-2"]').dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true, cancelable: true }));
      const editor = document.querySelector('.ProseMirror'), at = editor.firstElementChild.getBoundingClientRect();
      editor.dispatchEvent(new DragEvent('drop', { dataTransfer: data, clientX: at.left + 4, clientY: at.top + at.height / 2, bubbles: true, cancelable: true }));
    });
    await page.keyboard.press('Escape'); await settle();
    const both = await textOf((await notes())[1]);
    same([(await notes()).length, both.split('[[Sea.epub#chapter=').length - 1, both.includes('\\[')], [2, 2, false], `into the note, both links whole (${JSON.stringify(both)})`);
    await page.close();
  });

  await part('book highlights: dragged and put all on the space (desktop)', async () => {
    const { page, m } = await open(false);
    await m(() => map.bookBeside('Sea.epub', true));
    await m(() => map.bookOpenAt('#chapter=OPS/c2.xhtml&at=0'));
    const settle = () => page.waitForTimeout(450);
    const mark = async (id, colour) => {
      const at = await page.evaluate((i) => {
        const r = document.createRange();
        r.selectNodeContents(document.querySelector(`[data-place="${i}"]`).firstChild);
        const a = r.getClientRects()[0];
        return { left: a.left + 1, right: a.right - 1, y: a.top + a.height / 2 };
      }, id);
      await page.mouse.move(at.left, at.y);
      await page.mouse.down();
      await page.mouse.move(at.right, at.y, { steps: 5 });
      await page.mouse.up();
      await page.locator(`.fn-book-mark [data-book="${colour}"]`).click();
    };
    await mark('p2-2', 'mark-green');
    await mark('p2-4', 'mark-yellow');
    // Where the reader itself says the first of them is: the link a copy of those words carries.
    await page.evaluate(() => {
      document.addEventListener('copy', (e) => { window.copied = e.clipboardData.getData('text/plain'); });
      const r = document.createRange();
      r.selectNodeContents(document.querySelector('[data-place="p2-2"]').firstChild);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await page.keyboard.press('Control+c');
    const reader = /&at=([\d.]+)/.exec(await page.evaluate(() => window.copied ?? ''))[1];
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.locator('[data-book="contents"]').click();
    await page.locator('[data-book="tab-highlights"]').click();

    const was = await m(() => map.noteIds());
    const notes = async () => (await m(() => map.noteIds())).filter((i) => !was.includes(i));
    const textOf = (id) => m((i) => map.noteTextOf(i), id);
    // One card of the list, dragged to the space.
    const card = await page.locator('.fn-book-card').first().boundingBox();
    const spot = { x: 60, y: 320 };
    await page.mouse.move(card.x + 30, card.y + 10);
    await page.mouse.down();
    await page.mouse.move(card.x - 30, card.y + 10, { steps: 4 });
    await page.mouse.move(spot.x, spot.y, { steps: 8 });
    await page.mouse.up();
    await settle();
    same((await notes()).length, 1, 'the card dragged out is a note box');
    const [one] = await notes();
    const lines = (await textOf(one)).split('\n');
    same(lines[0], '<mark class="hl-green">2-2 The keeper counted the waves.</mark>', 'the words in their colour');
    ok(LINK.test(lines.at(-1)), `and under them the link to their chapter (${lines.at(-1)})`);
    same(/&at=([\d.]+)/.exec(lines.at(-1))[1], reader, 'to the very place the reader names, a picture before it or not');
    const box = await m((i) => map.noteBox(i), one);
    ok(Math.abs(box.left - spot.x) < 30 && Math.abs(box.top - spot.y) < 30, `where it was let go (${JSON.stringify(box)})`);

    await page.locator('[data-book="mark-put"]').click();
    await settle();
    const made = await notes();
    same(made.length, 2, 'Put all on the space makes one note box');
    const all = await textOf(made.find((i) => i !== one));
    ok(/^Sea\n\n#### Chapter 2\n<mark class="hl-green">2-2 [^\n]*<\/mark> \[\[Sea\.epub#chapter=OPS\/c2\.xhtml&at=0\.\d+\|↗\]\]\n==2-4 [^\n]*== \[\[Sea\.epub#[^\]]*\|↗\]\]$/.test(all), `the title, the chapter, both with their colour and a link back (${JSON.stringify(all)})`);
    // (The reader lies over the space here, not beside it: it is put away for the click.)
    await page.evaluate(() => { document.querySelector('.fn-book').parentElement.style.display = 'none'; });
    const link = await page.locator(`g[data-id="${made.find((i) => i !== one)}"] a.fn-wiki`).nth(1).boundingBox(), view = page.viewportSize();
    ok(link.x > 0 && link.x < view.width && link.y > 0 && link.y < view.height, `brought into view (${JSON.stringify(link)})`);
    await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
    await settle();
    ok(/^#chapter=OPS\/c2\.xhtml&at=0\.\d+$/.test((await m(() => map.bookAsked())).at(-1)), 'a ↗ leads back to the words');
    await m(() => map.undo()); await settle();
    same((await notes()).length, 1, 'one undo step');
    await page.close();
  });

  await part('a book quote: its link on a phone', async () => {
    const { page, m } = await open(true);
    await m(() => { map.vaultBook('Sea.epub', 45); map.addNotes([{ text: 'words\n[[Sea.epub#chapter=OPS/c2.xhtml&at=0.5|Sea, Chapter 2]]', x: 200, y: 260 }]); });
    await m(() => map.look(0, 0, 1));
    await page.waitForTimeout(450);
    const tap = async () => { const r = await page.locator('g[data-id] a.fn-wiki').first().boundingBox(); await page.touchscreen.tap(r.x + 8, r.y + r.height / 2); await page.waitForTimeout(500); };
    await tap();
    if (!(await m(() => map.handed())).length) await tap();
    same(await m(() => map.handed()), ['Attachments/Sea.epub'], 'the book goes to another app (the phone has no reader)');
    await page.close();
  });
}
