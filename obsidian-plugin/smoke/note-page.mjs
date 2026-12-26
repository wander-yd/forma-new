// The phone's note page (P1, docs/design/phone-notes.md): the second tap on a note box opens it as a sheet from the bottom,
// a bit more than half the view, the map still showing above; pulled up it is the whole view; it only shows the note
// (16 px, tick boxes tick, links follow, a picture opens full screen, audio plays in the page). Real touch (CDP) at
// 411 x 917, the size of the owner's phone.
export async function notePageChecks({ part, open, ok, same, makePng }) {
  const settle = (page) => page.waitForTimeout(450);

  await part('note page (phone)', async () => {
    const { page, m, at } = await open(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    /** A finger down at [from], moving through [path], then up. */
    const finger = async (from, path) => {
      await touch('touchStart', from);
      for (const p of path) { await touch('touchMove', p); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle(page);
    };
    const drag = (a, b, n = 8) => finger(a, Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n })));
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pg = () => m(() => map.notePage());
    const pt = (sel, n = 0, text) => m(([s, i, t]) => map.pagePoint(s, i, t), [sel, n, text]);
    const near = (a, b, what, tol = 3) => ok(Math.abs(a - b) <= tol, `${what} (got ${Math.round(a)}, want ${Math.round(b)})`);

    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/song.mp3', [0, 0, 0, 0]); }, [...makePng(200, 100, [200, 70, 70])]);
    const [B, C] = await m(() => map.addNotes([
      { text: 'Beta\nthe second note', x: 300, y: 1004, width: 200 },
      { text: 'Gamma\nthe third note', x: 0, y: 1400, width: 200 },
    ]));
    const [A] = await m(([bid]) => map.addNotes([
      { text: `Alpha\n- [ ] eggs\n- [x] milk\nGo to [[#^${bid}|Beta]] or [the site](https://example.com)\n![[pic.png|200x100]]\n![[song.mp3]]`, x: 0, y: 1000, width: 230 },
    ]), [B]);
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);

    // A first tap selects (the menu says Open); a second tap opens the page, and the keyboard stays shut.
    const NA = 'note:Alpha';
    await tap(await at(NA));
    same(await m(() => map.selected()), [NA], 'page: a first tap on a note selects it');
    ok(await pg() === null, 'page: …and does not open the page');
    same((await m(() => map.pills())).topic[0], 'Open', 'page: the menu of a note says Open');
    await tap(await at(NA));
    let p = await pg();
    ok(p !== null, 'page: a second tap opens it');
    same(await m(() => map.editing()), null, 'page: …and nothing is being typed');
    same(p.id, A, 'page: it shows the tapped note');
    same(p.size, 'half', 'page: it opens as a half sheet');
    ok(p.height > p.viewH * 0.5 && p.height < p.viewH * 0.7, `page: a bit more than half the view (${Math.round(p.height)} of ${Math.round(p.viewH)})`);
    same(p.font, 16, 'page: text is 16 px');
    same(p.label, 'Map', 'page: the header names the Forma space (the file) the note is in');
    ok(p.text.startsWith('Alpha') && p.text.includes('eggs') && !p.text.includes('[['), 'page: the note shows formatted, no symbols');
    same((await m(() => map.pills())).topic, null, 'page: the dark menu goes while it is open');
    ok(!p.back, 'page: no ← on a half sheet');
    // The map above shows the note: its box is above the sheet.
    const box = await m(([i]) => map.noteBox(i), [A]);
    const top = await m(() => document.querySelector('[data-note-page]').getBoundingClientRect().top);
    ok(box.top >= 0 && box.top < top, `page: the note's top is in the map above the sheet (${Math.round(box.top)} < ${Math.round(top)})`);

    if (process.env.SMOKE_PAGE_SHOT) await page.screenshot({ path: process.env.SMOKE_PAGE_SHOT });
    // A tick box ticks: one undo step, the page stays open.
    const before = await m(([i]) => map.noteTextOf(i), [A]);
    const box0 = await pt('.fn-box', 0);
    ok(box0.w > 8, 'page: a tick box is drawn');
    await tap(box0);
    same(await m(([i]) => map.noteTextOf(i), [A]), before.replace('- [ ] eggs', '- [x] eggs'), 'page: a tap on a tick box ticks it');
    ok(await pg() !== null && (await pg()).id === A, 'page: …and the page stays');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    same(await m(([i]) => map.noteTextOf(i), [A]), before, 'page: one undo unticks it, and the page shows it');
    await tap(await pt('.fn-box', 1));
    same(await m(([i]) => map.noteTextOf(i), [A]), before.replace('- [x] milk', '- [ ] milk'), 'page: a done box unticks');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);

    // A web link opens; the page stays.
    await tap(await pt('a.fn-a', 0, 'the site'));
    same(await m(() => map.opened()), ['https://example.com'], 'page: a web link opens');
    ok(await pg() !== null, 'page: …and the page stays');

    // A link to another note: the page shows it.
    await tap(await pt('a.fn-wiki', 0, 'Beta'));
    p = await pg();
    same(p?.id, B, 'page: a link to a note shows that note in the page');
    same(await m(() => map.selected()), ['note:Beta'], 'page: …and selects it on the map');

    // Audio plays in the page.
    await tap(await at('note:Beta')); // the same note: nothing happens
    same((await pg()).id, B, 'page: a tap on the note shown changes nothing');
    // (The link moved the map to Beta: look at the three again. Alpha is tall, its lower part is under the sheet, so tap its top.)
    await m(() => map.look(-10, 950, 0.7)); await settle(page);
    const ab = await m(([i]) => map.noteBox(i), [A]);
    await tap({ x: ab.right - 15, y: ab.top + 14 });
    same((await pg()).id, A, 'page: another note tapped on the map takes its place');
    await tap(await pt('.fn-media', 0));
    same((await pg()).player, 'AUDIO', 'page: an audio card plays in the page');

    // A picture opens full screen; a swipe down closes it.
    await m(() => document.querySelector('[data-note-page] .fn-page-body').scrollTo(0, 0));
    await tap(await pt('img.fn-img', 0));
    ok((await pg()).viewer, 'page: a tap on a picture shows it full screen');
    same(await m(() => map.pictureZoom()), 1, 'page: it shows fitted to the screen');
    // Two fingers apart zoom it; a swipe down then moves it instead of closing it.
    const two = (a, b) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }, { x: b.x, y: b.y, id: 2 }] });
    const spread = (d) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 205 - d, y: 400, id: 1 }, { x: 205 + d, y: 400, id: 2 }] });
    await two({ x: 185, y: 400 }, { x: 225, y: 400 });
    for (const d of [30, 45, 60, 75]) { await spread(d); await page.waitForTimeout(16); }
    await touch('touchEnd'); await settle(page);
    ok((await m(() => map.pictureZoom())) > 2, `page: two fingers apart zoom the picture (${await m(() => map.pictureZoom())})`);
    await drag({ x: 200, y: 300 }, { x: 200, y: 560 });
    ok((await pg()).viewer, 'page: a swipe down on a zoomed picture does not close it');
    await tap(await m(() => { const r = document.querySelector('.fn-pview-x').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    ok(!(await pg()).viewer, 'page: its ✕ closes it');
    await tap(await pt('img.fn-img', 0));
    ok((await pg()).viewer, 'page: shown again');
    await drag({ x: 200, y: 300 }, { x: 200, y: 560 });
    ok(!(await pg()).viewer, 'page: a swipe down closes it');
    ok(await pg() !== null, 'page: …and the page is still there');

    // The map above still pans under a finger.
    const v0 = await m(() => map.viewport());
    await drag({ x: 380, y: 60 }, { x: 330, y: 60 });
    near((await m(() => map.viewport())).tx - v0.tx, -50, 'page: a drag on the map above pans it', 10);
    same((await pg()).size, 'half', 'page: …and the page is as it was');

    // Scrolling the text never moves the sheet.
    await drag({ x: 200, y: 800 }, { x: 200, y: 560 });
    same((await pg()).size, 'half', 'page: a drag in the text does not pull the sheet');
    ok((await pg()).height < (await pg()).viewH * 0.7, 'page: …it is the same height');
    // …and a long note really scrolls under the finger (the map's own touch handling must not stop it).
    const [L] = await m(() => map.addNotes([{ text: 'Long' + '\nline'.repeat(80), x: 0, y: 1800, width: 200 }]));
    await m(() => map.look(-10, 1750, 0.7)); await settle(page);
    const lb = await m(([i]) => map.noteBox(i), [L]);
    await tap({ x: lb.right - 15, y: lb.top + 14 }); // (the note is tall: its middle is under the sheet; the undo buttons are at its top left)
    same((await pg())?.id, L, 'page: a long note opens too');
    const s0 = (await pg()).scroll;
    await drag({ x: 200, y: 800 }, { x: 200, y: 560 });
    ok((await pg()).scroll > s0 + 100, `page: a drag in the text scrolls it (${s0} to ${(await pg()).scroll})`);
    same((await pg()).size, 'half', 'page: …without pulling the sheet');
    await m(() => map.look(-10, 950, 0.7)); await settle(page);
    const ab2 = await m(([i]) => map.noteBox(i), [A]);
    await tap({ x: ab2.right - 15, y: ab2.top + 14 });
    same((await pg()).id, A, 'page: back to Alpha');

    // The handle pulls it up to the whole view; prev / next show there.
    const h0 = await pt('.fn-page-grab', 0);
    await drag({ x: h0.x, y: h0.y }, { x: h0.x, y: h0.y - 250 });
    p = await pg();
    same(p.size, 'full', 'page: pulling the handle up makes it the whole view');
    near(p.height, p.viewH, 'page: …as tall as the view', 2);
    ok(p.back, 'page: ← shows on the full page');
    same(p.prev.text, '‹ Shopping', 'page: ‹ names the note before it');
    if (process.env.SMOKE_PAGE_SHOT) await page.screenshot({ path: process.env.SMOKE_PAGE_SHOT.replace('.png', '-full.png') });
    same(p.next.text, 'Beta ›', 'page: › names the note after it');
    await tap(await pt('.fn-page-nav button:last-child'));
    same((await pg()).id, B, 'page: › goes to the next note');
    same((await pg()).next.text, 'Gamma ›', 'page: …and its neighbours follow');
    await tap(await pt('.fn-page-nav button:first-child'));
    same((await pg()).id, A, 'page: ‹ goes back');
    await tap(await pt('.fn-page-grab', 0));
    same((await pg()).size, 'half', 'page: a tap on the handle goes back to half');

    // Down closes it: first a small pull stays, then a long one closes. The note stays selected, the menu is back.
    const h1 = await pt('.fn-page-grab', 0);
    await drag({ x: h1.x, y: h1.y }, { x: h1.x, y: h1.y + 30 }, 4);
    ok(await pg() !== null, 'page: a short pull down keeps it');
    const h2 = await pt('.fn-page-grab', 0);
    await drag({ x: h2.x, y: h2.y }, { x: h2.x, y: h2.y + 200 });
    ok(await pg() === null, 'page: a long pull down closes it');
    same(await m(() => map.selected()), [NA], 'page: the note stays selected');
    ok((await m(() => map.pills())).topic !== null, 'page: the menu is back');

    // ✕ closes it too.
    await tap(await at(NA));
    ok(await pg() !== null, 'page: a tap on the selected note opens it again');
    await tap(await pt('.fn-page-x', 0));
    ok(await pg() === null, 'page: ✕ closes it');

    // P2: a tap on the text types there, in the page itself, in the same editor as the desktop's.
    const typing = () => m(() => {
      const sheet = document.querySelector('[data-note-page]');
      const fmt = sheet?.querySelector('.fn-page-fmt');
      const shows = (sel) => { const e = sheet?.querySelector(sel); return !!e && e.offsetParent !== null && getComputedStyle(e).display !== 'none'; };
      return {
        editor: !!sheet?.querySelector('.fn-editor'), text: sheet?.querySelector('.fn-editor')?.textContent ?? null,
        bar: fmt && fmt.offsetParent !== null ? [...fmt.querySelectorAll('button')].map((b) => b.textContent) : null,
        barBottom: fmt ? sheet.getBoundingClientRect().bottom - fmt.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(fmt).paddingBottom) || 0) : null,
        barGap: fmt ? parseFloat(getComputedStyle(fmt).paddingBottom) : null,
        done: shows('.fn-page-done'), undo: shows('.fn-page-undo'), x: shows('.fn-page-x'), nav: shows('.fn-page-nav'),
        lit: fmt ? [...fmt.querySelectorAll('.fn-on')].map((b) => b.dataset.format) : [],
        textareas: document.querySelectorAll('textarea').length,
      };
    });
    await tap(await at(NA));
    ok(await m(() => document.querySelector('[data-note-page] .fn-page-edit') === null), 'typing: the page has no Edit button any more');
    const alpha = await m(([i]) => map.noteTextOf(i), [A]);
    await tap(await pt('.fn-p', 0, 'Alpha'));
    let t = await typing();
    ok(t.editor, 'typing: a tap on the text opens the note editor in the page');
    same((await pg()).size, 'full', 'typing: …and the page becomes the whole view');
    same(await m(() => map.editing()), alpha, 'typing: …with the whole note in it, and the focus');
    same(t.textareas, 0, 'typing: no plain text box');
    ok(!t.text.includes('[[') && !t.text.includes('|') && t.text.includes('Beta'), `typing: no symbols or hidden markers show (${JSON.stringify(t.text.slice(0, 50))})`);
    same(t.bar, ['B', 'I', 'U', 'S', '🖍', '▾', 'Tx', 'H', '•', '1.', '☐', '⇤', '⇥', '🔗', '📷', '🖼', '📎', '▦'], 'typing: the format bar shows');
    ok(t.done && t.undo && !t.x && !t.nav, 'typing: ✓ and ↶ at the top; no ✕, no ‹ ›');
    same((await m(() => map.pills())).topic, null, 'typing: no dark menu');
    same(await m(() => map.addBar()), null, 'typing: no add buttons');
    // Obsidian's own bottom bar floats over the view's last 84 px (phone with gesture bar): no button of the bar hides under it.
    const covered = () => m(() => {
      const nav = document.querySelector('.mobile-navbar');
      const bs = [...document.querySelectorAll('[data-note-page] .fn-fmt')].map((b) => b.getBoundingClientRect());
      const shown = nav && getComputedStyle(nav).display !== 'none' && bs.length > 0;
      return shown ? Math.max(...bs.map((r) => r.bottom - nav.getBoundingClientRect().top)) : 999;
    });
    await m(() => {
      const nav = document.body.appendChild(document.createElement('div'));
      nav.className = 'mobile-navbar';
      nav.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:84px;background:#222;z-index:100';
    });
    await m(() => window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(100);
    await m(() => { const e = document.querySelector('[data-note-page] .fn-editor'); e.blur(); e.focus(); });
    await settle(page);
    ok(await covered() <= 0, `typing: every format button is above the app's bottom bar (overlap ${await covered()})`);
    // The bar rides on the keyboard: above Obsidian's own bar while the keyboard is down, right on it once it is up.
    ok(t.barGap >= 40, `typing: the bar clears the app's bottom bar with the keyboard down (${t.barGap})`);
    await m(() => window.dispatchEvent(new Event('keyboardDidShow')));
    t = await typing();
    ok(t.barGap < 10, `typing: …and sits right on the keyboard once it is up (${t.barGap})`);
    await m(() => { document.querySelector('.mobile-navbar').style.display = 'none'; });
    await m(() => window.dispatchEvent(new Event('keyboardDidHide')));
    await m(() => { document.querySelector('.mobile-navbar').style.display = ''; });
    await settle(page);
    ok(await covered() <= 0, `typing: …and clears the bottom bar again once the keyboard goes (overlap ${await covered()})`);
    await m(() => window.dispatchEvent(new Event('keyboardDidShow')));
    await m(() => document.querySelector('.mobile-navbar').remove());
    // The caret went to the tapped line (the end of "Alpha"); what is typed goes there, and the file waits for ✓.
    await page.keyboard.type(' one');
    ok((await m(() => map.editing())).startsWith('Alpha one\n'), 'typing: the caret is where the text was tapped');
    same(await m(([i]) => map.noteTextOf(i), [A]), alpha, 'typing: nothing is written while typing');
    // B keeps the focus (the keyboard stays up) and lights up.
    await tap(await pt('.fn-fmt', 0, 'B'));
    ok(await m(() => map.editing()) !== null, 'typing: a format button keeps the focus in the note');
    ok((await typing()).lit.includes('bold'), 'typing: B lights up');
    await page.keyboard.type('two');
    ok((await m(() => map.editing())).startsWith('Alpha one**two**\n'), 'typing: B makes what is typed next bold');
    // ☐ makes the line a to-do; ↶ takes that back.
    await m(() => [...document.querySelectorAll('[data-note-page] .fn-fmt')].find((b) => b.textContent === '☐').scrollIntoView({ inline: 'center' })); // (the bar swipes sideways: U, S and Tx pushed it off the screen)
    await tap(await pt('.fn-fmt', 0, '☐'));
    ok((await m(() => map.editing())).startsWith('- [ ] Alpha one**two**\n'), 'typing: ☐ makes the line a to-do');
    ok((await typing()).lit.includes('todo'), 'typing: ☐ lights up');
    if (process.env.SMOKE_PAGE_SHOT) await page.screenshot({ path: process.env.SMOKE_PAGE_SHOT.replace('.png', '-typing.png') });
    await tap(await pt('.fn-page-undo', 0));
    ok((await m(() => map.editing())).startsWith('Alpha one**two**\n'), 'typing: ↶ undoes the last change');
    // H3: ▾ opens the colours above the bar; a colour is used for what is typed next, and 🖍 then uses it too.
    await m(() => [...document.querySelectorAll('[data-note-page] .fn-fmt')].find((b) => b.textContent === '▾').scrollIntoView({ inline: 'center' }));
    await tap(await pt('.fn-fmt', 0, '▾'));
    ok(await m(() => { const r = document.querySelector('[data-note-page] .fn-hl-row'); return !!r && r.offsetParent !== null && r.querySelectorAll('.fn-hl-sw').length === 8 && r.textContent.includes('No colour'); }), 'typing: ▾ opens eight colours and No colour');
    ok(await m(() => [...document.querySelectorAll('[data-note-page] .fn-hl-row button')].every((b) => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44)), 'typing: …each at least 44 px');
    await tap(await pt('.fn-hl-sw', 5)); // blue is sixth in FILLS
    ok(await m(() => document.querySelector('[data-note-page] .fn-hl-row').hidden), 'typing: picking a colour closes the row');
    ok(await m(() => map.editing()) !== null, 'typing: …and the focus stays in the note');
    await page.keyboard.type('hl');
    ok((await m(() => map.editing())).includes('<mark class="hl-blue">hl</mark>'), 'typing: the picked colour is on what is typed next');
    await tap(await pt('.fn-page-undo', 0));
    await m(() => localStorage.removeItem('forma-highlight')); // later steps start with no colour remembered
    // ✓: one undo step for the whole edit; the page reads again at the size it had.
    await tap(await pt('.fn-page-done', 0));
    t = await typing();
    ok(!t.editor && t.bar === null, 'typing: ✓ ends the typing');
    same(await m(() => map.editing()), null, 'typing: …the focus leaves the note');
    same((await pg()).size, 'half', 'typing: …and the page is half again, as before');
    const typed = await m(([i]) => map.noteTextOf(i), [A]);
    ok(typed.startsWith('Alpha one**two**\n') && typed.endsWith(alpha.slice('Alpha'.length)), 'typing: ✓ writes what was typed, the rest as it was');
    ok((await pg()).text.startsWith('Alpha onetwo'), 'typing: the page shows it');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    same(await m(([i]) => map.noteTextOf(i), [A]), alpha, 'typing: one undo takes the whole edit back');

    // ← keeps what was typed and closes the page; Escape (a real keyboard) ends the typing.
    await tap(await pt('.fn-p', 0, 'Alpha'));
    await page.keyboard.type('!');
    await tap(await pt('.fn-page-back', 0));
    ok(await pg() === null, 'typing: ← closes the page');
    ok((await m(([i]) => map.noteTextOf(i), [A])).startsWith('Alpha!\n'), 'typing: …and keeps what was typed');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    await tap(await at(NA));
    await tap(await pt('.fn-p', 0, 'Alpha'));
    await page.keyboard.press('Escape'); await settle(page);
    ok(!(await typing()).editor && (await pg()) !== null, 'typing: Escape goes back to reading');
    ok(await m(() => document.activeElement === document.querySelector('[data-note-page]').parentElement), 'typing: …and the map has the keys again');
    // A real keyboard was used (that Escape): a finger on the text still brings up the soft keyboard at once.
    await tap(await pt('.fn-p', 0, 'Alpha'));
    same(await m(() => document.querySelector('[data-note-page] .fn-editor').inputMode), '', 'typing: a finger tap opens the soft keyboard after a real keyboard was used');
    await tap(await pt('.fn-page-done', 0));
    // Another app in front: what is typed so far is written at once, and typing goes on.
    await tap(await pt('.fn-p', 0, 'Alpha'));
    await page.keyboard.type('?');
    await m(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    ok((await m(([i]) => map.noteTextOf(i), [A])).startsWith('Alpha?\n'), 'typing: going to another app writes what is typed');
    ok((await typing()).editor, 'typing: …and the note stays open for typing');
    await m(() => { delete document.visibilityState; });
    await page.keyboard.type('?');
    await tap(await pt('.fn-page-done', 0));
    ok((await m(([i]) => map.noteTextOf(i), [A])).startsWith('Alpha??\n'), 'typing: ✓ then writes the rest');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    same(await m(([i]) => map.noteTextOf(i), [A]), alpha, 'typing: two undos take both writes back');
    // A note emptied and kept goes away, and the page with it (as on the desktop).
    const [E] = await m(() => map.addNotes([{ text: 'Scrap', x: 0, y: 1250, width: 200 }]));
    await m(([i]) => { map.select([`note:Scrap`]); }, [E]);
    await m(() => map.clickButton('Open')); await settle(page);
    await tap(await pt('.fn-p', 0, 'Scrap'));
    await m(() => document.execCommand('selectAll'));
    await page.keyboard.press('Backspace');
    await tap(await pt('.fn-page-done', 0));
    ok(await pg() === null, 'typing: an emptied note closes the page');
    ok(!(await m(() => map.noteIds())).includes(E), 'typing: …and goes away');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);

    // The note's menu Open opens it too, and a deleted note closes the page.
    await tap(await at(NA));
    await m(() => map.clickButton('Open')); await settle(page);
    same((await pg())?.id, A, 'page: Open in the menu opens it');
    await m(() => map.clickButton('✕')); await settle(page);
    void C;
  });

  // "#word" typed in the phone's note page (docs/design/typing-tags-priority.md, I3): the list above the keyboard, 44 px rows,
  // a tap picks, the note box gets the tag when the page closes; no priority for a note.
  await part('typed tags in the note page (phone)', async () => {
    const { page, m, at } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pt = (sel, n = 0, text) => m(([s, i, t]) => map.pagePoint(s, i, t), [sel, n, text]);
    const rows = () => m(() => [...document.querySelectorAll('.forma-inline-list .forma-inline-row')].map((r) => ({ row: r.dataset.row, h: Math.round(r.getBoundingClientRect().height) })));
    const [A] = await m(() => map.addNotes([{ text: 'Alpha\nthe first note', x: 0, y: 1000, width: 230 }]));
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);
    await tap(await at('note:Alpha'));
    await tap(await at('note:Alpha'));
    ok((await m(() => map.notePage())) !== null, 'the page is open');
    const before = await m(([i]) => map.noteTextOf(i), [A]);
    await tap(await pt('.fn-p', 0, 'Alpha'));
    ok(await m(() => map.noteEditorOpen()), 'a tap on the text opens the editor in the page');
    await page.keyboard.type(' #Fam');
    const r = await rows();
    same(r.map((x) => x.row), ['new:Fam'], 'typing #Fam lists the new tag');
    ok(r.every((x) => x.h >= 44), `the rows are at least 44 px tall (${r.map((x) => x.h)})`);
    const box = await m(() => { const l = document.querySelector('.forma-inline-list').getBoundingClientRect(); return { top: l.top, bottom: l.bottom, left: l.left, right: l.right, vw: innerWidth, vh: innerHeight }; });
    ok(box.top >= 0 && box.left >= 0 && box.right <= box.vw && box.bottom <= box.vh, `the list is on screen (${JSON.stringify(box)})`);
    const row = await m(() => { const x = document.querySelector('.forma-inline-list .forma-inline-row').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
    await tap(row);
    same(await m(() => map.editing()), before, 'a tap picks: the word leaves the text');
    ok(await m(() => map.noteEditorOpen()), '…and the editor keeps the focus');
    same(await m(() => [...document.querySelectorAll('[data-note-page] .forma-picks .fm-tag')].map((c) => c.textContent)), ['Fam'], 'a chip under the text shows it is kept');
    await page.keyboard.type(' !1');
    same(await rows(), [], 'a note takes no priority: !1 opens no list');
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
    await tap(await pt('.fn-page-done', 0));
    same(await m(() => map.labels('note:Alpha')), ['Fam'], '✓: the note box has the tag');
    same(await m(([i]) => map.noteTextOf(i), [A]), before, '…and the text is as it was');
    await m(() => map.clickButton('Undo (Ctrl+Z)')); await settle(page);
    same(await m(() => map.labels('note:Alpha')), [], 'one undo takes the tag back');
    await page.close();
  });

  // A picture whose line makes it wider than the phone's screen is shown as wide as the page, not cut off on the right;
  // the size in the line stays, and only a real drag of its dot writes a new one.
  await part('note page wide picture (phone)', async () => {
    const { page, m, at } = await open(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const finger = async (from, to, n = 8) => {
      await touch('touchStart', from);
      for (let i = 1; i <= n; i++) { await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }); await page.waitForTimeout(16); }
      await touch('touchEnd'); await settle(page);
    };
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pg = () => m(() => map.notePage());
    const pt = (sel, n = 0, text) => m(([s, i, t]) => map.pagePoint(s, i, t), [sel, n, text]);
    /** Every picture of the page: its width and height, and how far it runs past the text's room on the right. */
    const drawn = () => m(() => {
      const body = document.querySelector('[data-note-page] .fn-page-body');
      const room = body.getBoundingClientRect().right - parseFloat(getComputedStyle(body).paddingRight);
      return Array.from(body.querySelectorAll('.fn-crop, img.fn-img:not(.fn-crop img)'), (e) => {
        const r = e.getBoundingClientRect();
        return { w: r.width, h: r.height, over: Math.round(r.right - room) };
      });
    });
    const fits = async (when) => {
      const all = await drawn();
      same(all.length, 3, `wide picture: ${when}: three pictures are drawn`);
      ok(all.every((p) => p.over <= 0), `wide picture: ${when}: none runs past the right edge (${JSON.stringify(all.map((p) => p.over))})`);
      // The shapes stay: 900x450, the left half of 1200x400, and 800x400 in a list.
      ok(all.every((p, i) => Math.abs(p.w / p.h - [2, 1.5, 2][i]) < 0.05), `wide picture: ${when}: the shapes stay (${JSON.stringify(all.map((p) => (p.w / p.h).toFixed(2)))})`);
    };

    await m((png) => map.vaultPut('Attachments/pic.png', png), [...makePng(200, 100, [70, 120, 200])]);
    const text = 'Wide\n![[pic.png|900x450]]\n![[pic.png|1200x400]]<!--crop:0,0,0.5,0-->\n- a list\n  ![[pic.png|800x400]]';
    const [W] = await m((t) => map.addNotes([{ text: t, x: 0, y: 1000, width: 260 }]), text);
    await m(() => map.look(-10, 950, 0.3));
    await settle(page);
    await tap(await at('note:Wide'));
    await tap(await at('note:Wide'));
    ok((await pg())?.id === W, 'wide picture: the page is open on the note');
    await fits('reading');
    same(await m(([i]) => map.noteTextOf(i), [W]), text, 'wide picture: showing it smaller keeps the size in the line');

    await tap(await pt('.fn-p', 0, 'Wide'));
    ok((await m(() => map.editing())) !== null, 'wide picture: typing in the page');
    await fits('typing');

    // The dot of the first picture: a finger that only trembles on it writes nothing, a real drag does.
    await tap(await pt('img.fn-img', 0));
    let dot = await pt('.fn-resize-corner', 0);
    const before = await m(() => map.editing());
    await finger(dot, { x: dot.x - 4, y: dot.y }, 2);
    same(await m(() => map.editing()), before, 'wide picture: a finger that trembles on the dot keeps the size');
    const shown = (await drawn())[0].w;
    // Outward there is no room to show it bigger: a drag that way must not write the smaller size seen plus the drag.
    dot = await pt('.fn-resize-corner', 0);
    await finger(dot, { x: dot.x, y: dot.y + 60 });
    same(await m(() => map.editing()), before, 'wide picture: a drag outward keeps the size in the line');
    dot = await pt('.fn-resize-corner', 0);
    await finger(dot, { x: dot.x - 100, y: dot.y });
    const got = Number(/pic\.png\|(\d+)x/.exec(await m(() => map.editing()))[1]);
    ok(Math.abs(got - (shown - 100)) <= 3, `wide picture: a drag sizes it from what is seen (got ${got}, want ${Math.round(shown - 100)})`);
    await fits('after a drag');
  });

  // P3 (docs/design/phone-notes.md sections 3 to 5): the touch tools in the page. A picture's 44 px dot resizes it, a
  // long press lifts it to another line, a long press on a table cell opens its menu with the colours, no column
  // drag on a phone, and 🔗 opens a full-screen list of places.
  await part('phone touch tools (P3)', async () => {
    const { page, m, at } = await open(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const steps = (a, b, n = 8) => Array.from({ length: n }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / n, y: a.y + ((b.y - a.y) * (i + 1)) / n }));
    const finger = async (from, path, { hold = 0, during } = {}) => {
      await touch('touchStart', from);
      if (hold) await page.waitForTimeout(hold);
      for (const p of path) { await touch('touchMove', p); await page.waitForTimeout(16); }
      if (during) await during();
      await touch('touchEnd'); await settle(page);
    };
    const settle = (pg) => pg.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pg = () => m(() => map.notePage());
    const pt = (sel, n = 0, text) => m(([s, i, t]) => map.pagePoint(s, i, t), [sel, n, text]);
    const text = () => m(() => map.editing());

    await m((png) => { map.vaultPut('Attachments/pic.png', png); map.vaultPut('Attachments/pic2.png', png); }, [...makePng(200, 100, [70, 120, 200])]);
    const [B] = await m(() => map.addNotes([{ text: 'Beta\nthe second note', x: 300, y: 1004, width: 200 }]));
    const [D] = await m(() => map.addNotes([{
      text: 'Delta\n![[pic.png|200x100]]\n![[pic2.png|100x50]]\nlast line\n| A | Bananas and plums |\n| --- | --- |\n| c | d |',
      x: 0, y: 1000, width: 260,
    }]));
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);
    await tap(await at('note:Delta'));
    await tap(await at('note:Delta'));
    ok((await pg())?.id === D, 'touch: the page is open on the note');
    await tap(await pt('.fn-p', 0, 'Delta'));
    ok((await pg()).size === 'full' && (await text()) !== null, 'touch: typing in the page');
    const cell = await m(() => document.querySelectorAll('[data-note-page] .fn-editor td').length);
    ok(cell === 2, 'touch: the table is drawn');

    // The picture's dot: tap the picture, a round dot with a 44 px touch area; drag it with the finger.
    await tap(await pt('img.fn-img', 0));
    const dot = await pt('.fn-resize-corner', 0);
    ok(dot.w >= 14 && dot.w <= 20, `touch: the dot is round and small to look at (${Math.round(dot.w)} px)`);
    const reach = (dx, dy) => m(([x, y]) => document.elementFromPoint(x, y)?.className ?? '', [dot.x + dx, dot.y + dy]);
    ok(String(await reach(19, 19)).includes('fn-resize-corner'), 'touch: …but a finger 19 px away still takes it (44 px area)');
    ok(!String(await reach(40, 40)).includes('fn-resize-corner'), 'touch: …and 40 px away does not');
    ok(await m(() => document.querySelector('[data-note-page] .fn-resize-right') && getComputedStyle(document.querySelector('[data-note-page] .fn-resize-right')).display === 'none'), 'touch: the right edge handle is hidden: one dot only');
    await finger({ x: dot.x + 12, y: dot.y + 12 }, steps({ x: dot.x + 12, y: dot.y + 12 }, { x: dot.x + 112, y: dot.y + 12 }));
    ok((await text()).includes('![[pic.png|300x150]]'), `touch: dragging the dot resizes the picture, the shape stays (${JSON.stringify((await text()).split('\n')[1])})`);
    // Escape-free undo: the drag is one step.
    await tap(await pt('.fn-page-undo', 0));
    ok((await text()).includes('![[pic.png|200x100]]'), 'touch: one undo takes the size back');

    // Long press on the second picture lifts it; a line shows where it lands; let go to drop it below "last line".
    const pic2 = await pt('img.fn-img', 1);
    const last = await pt('.fn-p', 0, 'last line');
    let sawDrop = false, lifted = false;
    await finger({ x: pic2.x, y: pic2.y }, steps({ x: pic2.x, y: pic2.y }, { x: last.x, y: last.y + 6 }, 6), {
      hold: 400,
      during: async () => {
        sawDrop = await m(() => !!document.querySelector('.fn-drop'));
        lifted = await m(() => !!document.querySelector('.fn-lifted'));
      },
    });
    ok(sawDrop && lifted, 'touch: a held picture lifts and a line shows where it lands');
    ok(await m(() => !document.querySelector('.fn-drop') && !document.querySelector('.fn-lifted')), 'touch: …both go when the finger lets go');
    same((await text()).split('\n').slice(0, 4), ['Delta', '![[pic.png|200x100]]', 'last line', '![[pic2.png|100x50]]'], 'touch: the picture moved below the line');
    await tap(await pt('.fn-page-undo', 0));
    same((await text()).split('\n').slice(0, 4), ['Delta', '![[pic.png|200x100]]', '![[pic2.png|100x50]]', 'last line'], 'touch: one undo puts it back');
    // Moving before the hold is a scroll: nothing lifts.
    const p1 = await pt('img.fn-img', 1);
    await finger({ x: p1.x, y: p1.y }, steps({ x: p1.x, y: p1.y }, { x: p1.x, y: p1.y + 60 }, 6));
    same((await text()).split('\n').slice(0, 4), ['Delta', '![[pic.png|200x100]]', '![[pic2.png|100x50]]', 'last line'], 'touch: a quick drag does not lift a picture');

    // Long press on a table cell: the menu, with colours in 44 px swatches.
    const td = await pt('.fn-editor td', 0);
    await finger({ x: td.x, y: td.y }, [], { hold: 400 });
    const menu = await m(() => {
      const el = document.querySelector('[data-note-page] .fn-ctx');
      if (!el) return null;
      const sw = el.querySelector('button.fn-sw').getBoundingClientRect();
      const first = [...el.querySelectorAll('button')].filter((b) => !b.classList.contains('fn-sw')).map((b) => ({ t: b.textContent, h: b.getBoundingClientRect().height }));
      return { sw: sw.height, swW: sw.width, buttons: first };
    });
    ok(menu !== null, 'touch: a long press on a table cell opens its menu');
    ok(menu && menu.sw >= 44 && menu.swW >= 44 && menu.buttons.every((b) => b.h >= 44), 'touch: …its colours and buttons are 44 px');
    ok(menu && menu.buttons.some((b) => b.t === 'Insert row below') && menu.buttons.some((b) => b.t === 'No colour'), 'touch: …with the row, column and delete actions and No colour');
    // …it fits in the page and scrolls when it is longer than the page, so Delete table can be reached.
    const fits = await m(() => {
      const el = document.querySelector('[data-note-page] .fn-ctx'), sheet = document.querySelector('[data-note-page]');
      const r = el.getBoundingClientRect(), s = sheet.getBoundingClientRect();
      return { inside: r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1, scrolls: getComputedStyle(el).overflowY };
    });
    ok(fits.inside && ['auto', 'scroll'].includes(fits.scrolls), 'touch: …it stays inside the page and scrolls');
    await tap(await pt('.fn-ctx button.fn-sw', 0));
    ok(/<!--bg:\w+-->/.test(await text()), 'touch: a colour fills the cell');
    ok(await m(() => !document.querySelector('[data-note-page] .fn-ctx')), 'touch: …and the menu closes');
    // …and the actions of the same menu.
    const before = await text();
    await finger({ x: td.x, y: td.y }, [], { hold: 400 });
    await tap(await pt('.fn-ctx button', 0, 'Insert row below'));
    ok((await text()).split('\n').length === before.split('\n').length + 1, 'touch: Insert row below adds a row');
    await tap(await pt('.fn-page-undo', 0));
    await tap(await pt('.fn-page-undo', 0));

    // …and sorting: an empty row put above "c" goes under it again.
    await finger({ x: td.x, y: td.y }, [], { hold: 400 });
    await tap(await pt('.fn-ctx button', 0, 'Insert row above'));
    const gap = await text();
    const empty = await pt('.fn-editor td', 0);
    await finger({ x: empty.x, y: empty.y }, [], { hold: 400 });
    ok(await m(() => { const sorts = [...document.querySelectorAll('[data-note-page] .fn-ctx button')].filter((b) => /^Sort /.test(b.textContent)); return sorts.length === 2 && sorts.every((b) => b.getBoundingClientRect().height >= 44); }), 'touch: the menu has Sort A→Z and Sort Z→A, 44 px tall');
    await tap(await pt('.fn-ctx button', 0, 'Sort A→Z'));
    const firstCells = async () => (await text()).split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|')[1].trim());
    same(await firstCells(), ['A', '---', 'c', ''], 'touch: Sort A→Z puts the empty row last');
    await tap(await pt('.fn-page-undo', 0));
    same(await text(), gap, 'touch: one undo takes the sort back');
    await tap(await pt('.fn-page-undo', 0));

    // The same menu sets the widths, as a finger cannot drag a border: Distribute columns evenly, then Fit to content.
    const head = async () => (await text()).split('\n').find((l) => l.includes('A'));
    const widthsOf = (l) => [...l.matchAll(/<!--w:(\d+)-->/g)].map((x) => Number(x[1]));
    await finger({ x: td.x, y: td.y }, [], { hold: 400 });
    ok(await m(() => [...document.querySelectorAll('[data-note-page] .fn-ctx button')].filter((b) => /^(Distribute columns evenly|Fit to content)$/.test(b.textContent)).every((b) => b.getBoundingClientRect().height >= 44 && !b.disabled)), 'touch: the menu has Distribute columns evenly and Fit to content, 44 px tall');
    await tap(await pt('.fn-ctx button', 0, 'Distribute columns evenly'));
    const even = widthsOf(await head());
    ok(even.length === 2 && Math.abs(even[0] - even[1]) <= 1 && even[0] > 30, `touch: Distribute columns evenly gives both columns the same width (${even})`);
    await finger({ x: td.x, y: td.y }, [], { hold: 400 });
    ok(await m(() => [...document.querySelectorAll('[data-note-page] .fn-ctx button')].find((b) => b.textContent === 'Distribute columns evenly').disabled), 'touch: …and the item is greyed out when they already are');
    await tap(await pt('.fn-ctx button', 0, 'Fit to content'));
    const fit = widthsOf(await head());
    ok(fit.length === 2 && fit[0] < even[0], `touch: Fit to content makes the columns as narrow as their text (${fit} from ${even})`);
    await tap(await pt('.fn-page-undo', 0));
    same(widthsOf(await head()), even, 'touch: one undo takes Fit to content back');
    await tap(await pt('.fn-page-undo', 0));
    ok(!/<!--w:/.test(await text()), 'touch: and one more takes the even widths back');

    // No column drag on a phone: a finger across a column border changes no width.
    const border = await m(() => { const c = document.querySelector('[data-note-page] .fn-editor td'); const r = c.getBoundingClientRect(); return { x: r.right, y: r.top + r.height / 2 }; });
    await finger({ x: border.x, y: border.y }, steps({ x: border.x, y: border.y }, { x: border.x + 60, y: border.y }, 6));
    ok(!/<!--w:/.test(await text()), 'touch: a finger on a column border does not resize the column');

    // 🔗 opens a full-screen "Find a place": a tap on a place makes the link.
    await tap(await pt('.fn-p', 0, 'Delta'));
    // (the bar scrolls sideways: swipe it so the 🔗 button is on the screen)
    await m(() => document.querySelector('[data-note-page] .fn-fmt[data-format="link"]').scrollIntoView({ inline: 'center' }));
    await tap(await pt('.fn-fmt', 0, '🔗'));
    const box = await m(() => {
      const b = document.querySelector('[data-note-page] .fn-lb-full'), sheet = document.querySelector('[data-note-page]');
      if (!b) return null;
      const r = b.getBoundingClientRect(), s = sheet.getBoundingClientRect();
      const rows = [...b.querySelectorAll('.fn-lb-hit')].map((h) => ({ t: h.textContent, h: h.getBoundingClientRect().height }));
      return { dw: Math.abs(r.width - s.width), dh: Math.abs(r.height - s.height), rows, title: b.querySelector('.fn-lb-title')?.textContent };
    });
    ok(box !== null && box.dw < 2 && box.dh < 2, 'touch: 🔗 opens a list that fills the page');
    same(box?.title, 'Find a place', 'touch: …named Find a place');
    ok(box && box.rows.length > 0 && box.rows.every((r) => r.h >= 44), 'touch: …its places are 44 px tall');
    await tap(await pt('.fn-lb-hit', 0, 'Beta'));
    ok(new RegExp(`\\[\\[#\\^${B}\\|Beta\\]\\]`).test(await text()), `touch: a tap on a place puts the link in (${(await text()).split('\n')[0]})`);
    ok(await m(() => !document.querySelector('.fn-lb-full')), 'touch: …and the list closes');
    await tap(await pt('.fn-page-done', 0));
  });

  // P4: 📷 🖼 📎 in the format bar open the phone's own pickers; what is chosen is saved as attachments and goes in at the caret.
  await part('phone attach (P4)', async () => {
    const { page, m, at } = await open(true);
    const settle = (pg) => pg.waitForTimeout(450);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const pg = () => m(() => map.notePage());
    const pt = (sel, n = 0, text) => m(([s, i, t]) => map.pagePoint(s, i, t), [sel, n, text]);
    const text = () => m(() => map.editing());
    const waitFor = async (re) => { for (let i = 0; i < 40 && !re.test((await text()) ?? ''); i++) await page.waitForTimeout(100); };
    const bar = async (face) => {
      await m(([f]) => [...document.querySelectorAll('[data-note-page] .fn-fmt')].find((b) => b.textContent === f).scrollIntoView({ inline: 'center' }), [face]);
      return pt('.fn-fmt', 0, face);
    };
    /** Taps a bar button and answers the system picker it opens with [files]; the picker's own settings come back too. */
    const choose = async (face, files) => {
      const where = await bar(face);
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.touchscreen.tap(where.x, where.y)]);
      const info = { multiple: chooser.isMultiple(), accept: await chooser.element().getAttribute('accept'), capture: await chooser.element().getAttribute('capture') };
      await chooser.setFiles(files);
      return info;
    };
    const png = Buffer.from(makePng(60, 40, [40, 160, 90]));

    const [E] = await m(() => map.addNotes([{ text: 'Echo\nday one\nday two', x: 0, y: 1000, width: 230 }]));
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);
    await tap(await at('note:Echo'));
    await tap(await at('note:Echo'));
    ok((await pg())?.id === E, 'attach: the page is open on the note');
    await tap(await pt('.fn-p', 0, 'day one'));
    ok((await text()) !== null, 'attach: typing in the page');
    await page.keyboard.press('End');

    // The three buttons are there, each a 44 px target.
    const sizes = await m(() => ['📷', '🖼', '📎'].map((f) => { const b = [...document.querySelectorAll('[data-note-page] .fn-fmt')].find((x) => x.textContent === f); const r = b?.getBoundingClientRect(); return r ? Math.min(r.width, r.height) : 0; }));
    ok(sizes.every((n) => n >= 44), `attach: 📷 🖼 📎 are on the bar and big enough to touch (${sizes.map(Math.round)})`);

    // 📎: any file, several; a PDF goes in at the caret as a card line.
    let info = await choose('📎', [{ name: 'paper.pdf', mimeType: 'application/pdf', buffer: Buffer.from([37, 80, 68, 70]) }]);
    ok(info.multiple && info.accept === '*/*' && info.capture === null, `attach: 📎 asks for any files (${JSON.stringify(info)})`);
    await waitFor(/paper\.pdf/);
    same(await text(), 'Echo\nday one\n![[paper.pdf]]\nday two', 'attach: a chosen file goes in at the caret');
    same(await m(() => document.querySelectorAll('[data-note-page] .fn-editor .fn-card').length), 1, 'attach: …and shows as a card');
    same(await m(() => Object.keys(map.vaultFiles()).filter((p) => p.endsWith('paper.pdf'))), ['Attachments/paper.pdf'], 'attach: …saved in the attachment folder');
    ok(await m(() => !document.querySelector('input[type=file]')), 'attach: …and no file input is left in the page');

    // 🖼: pictures, several at once; each is a line with its size.
    info = await choose('🖼', [{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
    ok(info.multiple && info.accept === 'image/*,video/*' && info.capture === null, `attach: 🖼 asks for pictures and videos (${JSON.stringify(info)})`);
    await waitFor(/b\.png/);
    ok((await text()).includes('![[a.png|60x40]]\n![[b.png|60x40]]'), `attach: two pictures go in as two lines with their sizes (${JSON.stringify(await text())})`);
    same(await m(() => document.querySelectorAll('[data-note-page] .fn-editor img.fn-img').length), 2, 'attach: …and show as pictures');

    // 📷: one picture, from the camera; a photo has no name of its own (image.png): it is named like a pasted one.
    info = await choose('📷', [{ name: 'image.png', mimeType: 'image/png', buffer: png }]);
    ok(!info.multiple && info.accept === 'image/*' && info.capture === 'environment', `attach: 📷 opens the camera for one picture (${JSON.stringify(info)})`);
    await waitFor(/Pasted image/);
    ok(/!\[\[Pasted image \d+\.png\|60x40\]\]/.test(await text()), 'attach: a photo is named like a pasted picture');

    // A picker closed with nothing chosen changes nothing.
    const before = await text();
    await choose('📎', []);
    await page.waitForTimeout(500);
    same(await text(), before, 'attach: a picker closed with nothing changes nothing');

    // A screenshot pasted from the keyboard's clipboard goes in at the caret too.
    await m(([b]) => map.pastePicture(b), [[...makePng(30, 20, [9, 9, 9])]]);
    for (let i = 0; i < 30 && !/\|30x20/.test((await text()) ?? ''); i++) await page.waitForTimeout(100);
    ok(/\|30x20\]\]/.test(await text()), 'attach: a screenshot pasted into the page goes in at the caret');

    // ✓ keeps it all as one undo step on the map.
    await tap(await pt('.fn-page-done', 0));
    const saved = await m(([i]) => map.noteTextOf(i), [E]);
    ok(saved.includes('![[paper.pdf]]') && saved.includes('![[a.png|60x40]]') && saved.includes('|30x20]]'), 'attach: ✓ writes the lines into the note');
  });

  // Picture tools P4 (docs/design/picture-tools.md §5): under a full-screen picture of a note box's page are Crop, Copy and
  // Reset size; Crop is the whole picture with 44 px handles, Cancel, Done and Whole picture.
  await part('picture tools phone (P4)', async () => {
    const { page, m, at } = await open(true);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] });
    const drag = async (a, b) => {
      await touch('touchStart', a);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', { x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 }); await page.waitForTimeout(16); }
      await touch('touchEnd');
      await page.waitForTimeout(60);
    };
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    /** The rectangle of the first element of [sel] on the screen (its middle in x, y), or null. */
    const rect = (sel) => m(([s]) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height };
    }, [sel]);
    const press = async (id) => tap(await rect(`[data-pic="${id}"]`));
    const ids = () => m(() => [...document.querySelectorAll('[data-picture-view] [data-pic], [data-picture-crop] [data-pic]')].map((b) => b.dataset.pic));

    await m((png) => map.vaultPut('Attachments/pic.png', png), [...makePng(200, 100, [70, 160, 90])]);
    const was = 'Trip\n![[pic.png|200x100]]\nafter';
    const [A] = await m(([t]) => map.addNotes([{ text: t, x: 0, y: 1000, width: 260 }]), [was]);
    const text = () => m(([i]) => map.noteTextOf(i), [A]);
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);
    await tap(await at('note:Trip'));
    await tap(await at('note:Trip'));
    const showPicture = async () => tap(await rect('[data-note-page] .fn-page-body img.fn-img'));
    await showPicture();
    same(await ids(), ['crop', 'copy', 'reset'], 'phone picture: Crop, Copy and Reset size under it');
    const low = await m(() => [...document.querySelectorAll('[data-picture-view] [data-pic]')].map((b) => { const r = b.getBoundingClientRect(); return [r.height, r.bottom <= innerHeight, r.left >= 0 && r.right <= innerWidth]; }));
    ok(low.every(([h, a, b]) => h >= 44 && a && b), `phone picture: 44 px buttons, all on the screen (${JSON.stringify(low)})`);

    await press('copy');
    same((await m(() => map.copiedImage()))?.type, 'image/png', 'phone picture: Copy puts it on the clipboard');

    // Crop: the frame lies over the whole picture. The left side goes in by a quarter, then Done.
    await press('crop');
    same(await ids(), ['cancel', 'done', 'whole'], 'phone crop: Cancel, Done and Whole picture');
    const frame = await rect('.fn-cropframe');
    ok(frame !== null && frame.w > 300 && Math.abs(frame.w / frame.h - 2) < 0.02, `phone crop: the whole picture, large (${JSON.stringify(frame)})`);
    const handle = await rect('.fn-crophandle-left');
    ok(handle.w >= 44 && handle.h >= 44 && handle.left >= 0, `phone crop: 44 px handles, on the screen (${JSON.stringify(handle)})`);
    await drag(handle, { x: handle.x + frame.w / 4, y: handle.y });
    same(await text(), was, 'phone crop: nothing is written while dragging');
    await press('done');
    const cut = 'Trip\n![[pic.png|200x100]]<!--crop:0.25,0,0,0-->\nafter';
    same(await text(), cut, 'phone crop: Done writes the crop behind the line');
    const shown = await rect('[data-picture-view] .fn-pview-crop');
    ok(shown !== null && Math.abs(shown.w / shown.h - 1.5) < 0.02, `phone crop: …and shows what is left full screen (${JSON.stringify(shown)})`);

    // Cancel and Escape (the back key of a real keyboard) leave it as it was.
    await press('crop');
    await drag(await rect('.fn-crophandle-bottom'), { x: frame.x, y: frame.y });
    await press('cancel');
    same([await text(), await rect('[data-picture-crop]')], [cut, null], 'phone crop: Cancel changes nothing');
    await press('crop');
    await press('whole');
    await page.keyboard.press('Escape');
    await settle(page);
    same([await text(), await rect('[data-picture-crop]'), (await ids()).length], [cut, null, 3], 'phone crop: Escape cancels, back to the picture');

    // Reset size: the whole picture at its own size again, the crop kept; the page shows it.
    await press('crop');
    await press('whole');
    await press('done');
    same(await text(), was, 'phone crop: Whole picture and Done take the crop away');
    await press('crop');
    await m(([i]) => map.setNoteBody(i, 'Trip\n![[pic.png|400x200]]\nafter'), [A]); // the note changes under the crop screen
    const h = await rect('.fn-crophandle-left');
    await drag(h, { x: h.x + 80, y: h.y });
    await press('done');
    same(await text(), 'Trip\n![[pic.png|400x200]]\nafter', 'phone crop: a note changed meanwhile is left as it is');
    ok((await m(() => map.notices())).some((n) => n.includes('note changed')), 'phone crop: …and says so');
    await press('reset');
    same([await text(), await rect('[data-picture-view]')], [was, null], 'phone picture: Reset size gives its own size back and shows the note');
  });
  // A line with no size gets the size the map draws it at, not the file's own (which would blow the note box up).
  await part('picture tools phone unsized (P4)', async () => {
    const { page, m, at } = await open(true);
    const tap = async (p) => { await page.touchscreen.tap(p.x, p.y); await settle(page); };
    const mid = (sel) => m(([s]) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [sel]);
    await m((png) => map.vaultPut('Attachments/big.png', png), [...makePng(800, 400, [70, 120, 200])]);
    const [A] = await m(() => map.addNotes([{ text: 'Big\n![[big.png]]', x: 0, y: 1000 }]));
    await m(() => map.look(-10, 950, 0.7));
    await settle(page);
    await tap(await at('note:Big'));
    await tap(await at('note:Big'));
    await tap(await mid('[data-note-page] img.fn-img'));
    await tap(await mid('[data-pic="crop"]'));
    const cdp = await page.context().newCDPSession(page);
    const h = await mid('.fn-crophandle-left');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...h, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: h.x + 90, y: h.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await tap(await mid('[data-pic="done"]'));
    const text = await m(([i]) => map.noteTextOf(i), [A]);
    ok(/^Big\n!\[\[big\.png\|(\d+)x(\d+)\]\]<!--crop:0\.\d+,0,0,0-->$/.test(text), `phone crop, no size: a size and the crop are written (${JSON.stringify(text)})`);
    const [w, h2] = (/\|(\d+)x(\d+)/.exec(text) ?? [0, 0, 0]).slice(1).map(Number);
    ok(w < 450 && Math.abs(w / h2 - 2) < 0.02, `phone crop, no size: the size the map draws, not the file's 800 (${w}x${h2})`);
  });
}
