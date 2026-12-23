// Files in a Node's title (refactor step 4), with a real mouse and touch: the video, PDF or other file written there shows
// as its card (a video: its first frame and a ▶) without opening the title for typing (it used to show only while typing), a click plays or opens it, and
// what was drawn stays right when the file goes, when the Node moves and when the map is zoomed far out.
import { isWebkit } from './engine.mjs';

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
    same(shown.map((c) => [c.name, c.detail, c.play, c.missing]), [['clip.mp4', '', true, false], ['paper.pdf', 'PDF · 3 KB', false, false]], 'a Node shows its video and its PDF without being typed in');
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
    await m(() => { document.querySelector('g[data-id="files"] .fn-video').dataset.mine = '1'; map.addLeaf('a1', 'above one'); map.addLeaf('a1', 'above two'); map.addLeaf('a1', 'above three'); }); await settle();
    ok(Math.abs((await cards())[0].y - y0) > 1 && await m(() => document.querySelector('g[data-id="files"] .fn-video')?.dataset.mine === '1'), 'the Node moved, with the card it had');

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

  // Refactor step 5: while a title or a note is typed in, its pictures and files stay shown; a selected one and Enter (a
  // phone: its button) shows the ![[...]] as a line above it, inside the Node or note box, which grows by it.
  const typed = async (phone) => {
    const { page, m } = await open(phone);
    const settle = () => page.waitForTimeout(450);
    await m((png) => { map.vaultPut('Attachments/shot.png', png); map.vaultPut('Attachments/paper.pdf', new Array(3072).fill(1)); }, [...makePng(200, 100, [80, 140, 200])]);
    await m(() => map.graft('a', { id: 'shots', title: 'see ![[shot.png|200x100]] and ![[paper.pdf]]' }));
    await m(() => map.select([])); await m(() => map.lookAt('A', 1)); await settle();
    const title = () => m(() => map.topicOf('shots').title);
    /** The editor's words, and where its picture, card, link field and button are on screen (null when not there). */
    const shown = () => m(() => {
      const ed = document.querySelector('.fn-editor');
      if (!ed) return null;
      const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
      return { words: ed.textContent, handle: box(ed.querySelector('.fn-resize-right')), img: box(ed.querySelector('img.fn-img')), card: box(ed.querySelector('.fn-card')), field: ed.querySelector('.fn-source')?.value ?? null, fieldBox: box(ed.querySelector('.fn-source')), button: box(ed.querySelector('.fn-source-open')), textBox: !!document.querySelector('textarea:not(.fn-source)') };
    });
    return { page, m, settle, title, shown };
  };
  /** Is [el] wholly inside [box] (a pixel of rounding allowed)? */
  const within = (el, box) => el.left >= box.left - 1 && el.right <= box.right + 1 && el.top >= box.top - 1 && el.bottom <= box.bottom + 1;
  /** Where the link field is while open: a line above the picture, both inside [box]. */
  const inLine = (e, box) => !!e.img && !!e.fieldBox && e.fieldBox.bottom <= e.img.top + 2 && within(e.fieldBox, box) && within(e.img, box);

  await part('pictures and files stay shown while typing (desktop)', async () => {
    const { page, m, settle, title, shown } = await typed(false);
    const edit = async () => { await m(() => { map.select([map.topicOf('shots').title]); map.focus(); }); await page.keyboard.press('F2'); await settle(); };
    const start = await title();
    await edit();
    let e = await shown();
    ok(e && e.img && e.img.w > 150 && e.card && !e.words.includes('![['), `the title is typed in with its picture and its PDF shown (${JSON.stringify(e)})`);
    await page.keyboard.press('Escape'); await settle();

    await edit();
    e = await shown();
    await page.mouse.click(e.img.x, e.img.y); await settle();
    const node = () => m(() => map.rect(map.topicOf('shots').title));
    const closed = await node();
    await page.keyboard.press('Enter'); await settle();
    e = await shown();
    same(e.field, '![[shot.png|200x100]]', 'Enter on the selected picture shows its link');
    // An address pasted into the link stays as pasted (no page title is fetched for it, as a title's text box would).
    same(await m(() => {
      let asked = 0;
      const heard = () => asked++;
      document.addEventListener('forma-pasted-address', heard, true);
      const data = new DataTransfer();
      data.setData('text/plain', 'https://example.com/a');
      document.querySelector('.fn-source').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      document.removeEventListener('forma-pasted-address', heard, true);
      return asked;
    }), 0, 'an address pasted into the link field asks for no page title');
    const open = await node();
    ok(inLine(e, open), `…as a line above the picture, inside the Node (${JSON.stringify([e.fieldBox, e.img, open])})`);
    ok(open.bottom - open.top >= closed.bottom - closed.top + e.fieldBox.h - 2, `…which grows by it (${JSON.stringify([closed, open])})`);
    for (let i = 0; i < '200x100]]'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('100x50]]');
    await page.keyboard.press('Enter'); await settle();
    e = await shown();
    ok(e && e.field === null && Math.abs(e.img.w - 100) < 3, `Enter in the field writes it, and the title stays open (${JSON.stringify(e)})`);
    await page.keyboard.press('Enter'); await settle();
    same([await shown(), await title()], [null, start.replace('200x100', '100x50')], 'the next Enter ends the title, with the new size');

    // Escape leaves the field and then the title; a click elsewhere keeps what was typed in the field.
    await edit();
    e = await shown();
    await page.mouse.click(e.img.x, e.img.y); await page.keyboard.press('Enter'); await settle();
    await page.keyboard.type('junk');
    await page.keyboard.press('Escape'); await settle();
    e = await shown();
    ok(e && e.field === null && e.img, `Escape in the field closes only the field (${JSON.stringify(e)})`);
    await page.keyboard.press('Enter'); await settle();
    same((await shown())?.field, '![[shot.png|100x50]]', '…and the picture is still selected');
    // Another window comes to the front (the field keeps the focus of its page): the field and the title stay.
    await m(() => document.querySelector('.fn-source').dispatchEvent(new FocusEvent('blur'))); await settle();
    same([(await shown())?.field, await m(() => document.querySelectorAll('.fn-editor .fn-resize').length)], ['![[shot.png|100x50]]', 0], 'another window: the field stays, with no handles under it');
    for (let i = 0; i < '100x50]]'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('120x60]]');
    await page.mouse.click(30, 300); await settle();
    same([await shown(), await title()], [null, start.replace('200x100', '120x60')], 'a click elsewhere keeps what was typed in the field');

    // A note box: the same field under a selected picture.
    const [id] = await m(() => map.addNotes([{ text: 'Trip\n![[shot.png|200x100]]', x: 600, y: 300 }]));
    await m(() => map.select([])); await settle();
    await m((i) => map.look(map.note(i).box.x - 200, map.note(i).box.y - 200, 1), id); await settle();
    const r = await m((i) => { const b = document.querySelector(`g[data-id="${i}"]`).getBoundingClientRect(); return { left: b.left, top: b.top }; }, id);
    await page.mouse.dblclick(r.left + 30, r.top + 16); await settle();
    e = await shown();
    const note = () => m((i) => { const b = document.querySelector(`g[data-id="${i}"]`).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; }, id);
    await page.mouse.click(e.img.x, e.img.y); await settle();
    const before = await note();
    await page.keyboard.press('Enter'); await settle();
    e = await shown();
    same(e.field, '![[shot.png|200x100]]', 'Enter on a picture of a note box shows its link');
    const grown = await note();
    ok(inLine(e, grown), `…as a line above the picture, inside the note box (${JSON.stringify([e.fieldBox, e.img, grown])})`);
    ok(grown.bottom - grown.top >= before.bottom - before.top + e.fieldBox.h - 2 && Math.abs(grown.left - before.left) < 1 && Math.abs(grown.top - before.top) < 1, `…which grows down, its top-left where it was (${JSON.stringify([before, grown])})`);
    // Typed longer, the link wraps onto more lines and stays inside; Escape takes the line away again.
    await page.keyboard.type(' and a very long name that cannot fit on one line of this note box at all'); await settle();
    e = await shown();
    ok(inLine(e, await note()) && e.fieldBox.h > grown.bottom - grown.top - (before.bottom - before.top), `a long link wraps inside the note box (${JSON.stringify([e.fieldBox, await note()])})`);
    await page.keyboard.press('Escape'); await settle();
    const back = await note();
    ok(['left', 'top', 'right', 'bottom'].every((k) => Math.abs(back[k] - before[k]) < 1), `closing the line puts the note box back as it was (${JSON.stringify([before, back])})`);
    await page.keyboard.press('Enter'); await settle();
    for (let i = 0; i < '200x100]]'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('150x75]]');
    await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await settle();
    same(await m((i) => map.noteTextOf(i), id), 'Trip\n![[shot.png|150x75]]', '…and the note keeps the change');

    // A click on a line below the open link: the line closes, the text moves up, and the caret is where the click was.
    const [low] = await m(() => map.addNotes([{ text: 'Top\n![[shot.png|200x100]]\none\ntwo\nthree\nfour\nfive', x: 600, y: 700 }]));
    await m(() => map.select([])); await settle();
    await m((i) => map.look(map.note(i).box.x - 200, map.note(i).box.y - 100, 1), low); await settle();
    const l = await m((i) => { const b = document.querySelector(`g[data-id="${i}"]`).getBoundingClientRect(); return { left: b.left, top: b.top }; }, low);
    await page.mouse.dblclick(l.left + 20, l.top + 16); await settle();
    e = await shown();
    await page.mouse.click(e.img.x, e.img.y); await page.keyboard.press('Enter'); await settle();
    for (let i = 0; i < '200x100]]'.length; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('180x90]]');
    const two = await m(() => { const p = [...document.querySelectorAll('.fn-editor .fn-p')].find((x) => x.textContent === 'two'); const r = document.createRange(); r.selectNodeContents(p); const b = r.getBoundingClientRect(); return { x: b.right + 6, y: b.top + b.height / 2 }; });
    await page.mouse.click(two.x, two.y); await settle();
    await page.keyboard.type('!'); await settle();
    await page.keyboard.press('Escape'); await settle();
    same(await m((i) => map.noteTextOf(i), low), 'Top\n![[shot.png|180x90]]\none\ntwo!\nthree\nfour\nfive', 'a click under the open link puts the caret on the line clicked');
    await page.close();
  });

  await part('pictures and files stay shown while typing (phone)', async () => {
    const { page, m, settle, title, shown } = await typed(true);
    const start = await title();
    await m(() => { map.select([map.topicOf('shots').title]); }); await settle();
    await m(() => map.lookAt(map.topicOf('shots').title, 1)); await settle();
    const node = await m(() => map.rect(map.topicOf('shots').title));
    const words = { x: node.left + 40, y: node.top + 10 }; // (clear of the edge that resizes a selected Node)
    await page.touchscreen.tap(words.x, words.y); await page.waitForTimeout(60); await page.touchscreen.tap(words.x, words.y); await settle();
    let e = await shown();
    ok(e && e.img && e.card && !e.words.includes('![[') && !e.textBox, `phone: a title with files is typed in with them shown (${JSON.stringify(e)})`);
    ok(await m(() => !!document.querySelector('[data-typing]')?.offsetParent), 'phone: B, I and link are on the typing bar');
    await page.touchscreen.tap(e.img.x, e.img.y); await settle();
    e = await shown();
    ok(e?.button && e.button.h >= 43 && e.button.w >= 43, `phone: a selected picture has a button for its link (${JSON.stringify(e?.button)})`);
    ok(e.handle && e.button.right <= e.handle.left - 17, `…clear of the resize handle and its 44 px touch area (${JSON.stringify([e.button, e.handle])})`);
    const rect = () => m(() => map.rect(map.topicOf('shots').title));
    ok(within(e.button, await rect()), `…inside the Node (${JSON.stringify([e.button, await rect()])})`);
    await page.touchscreen.tap(e.button.x, e.button.y); await settle();
    e = await shown();
    same(e?.field, '![[shot.png|200x100]]', 'phone: the button shows the link');
    ok(inLine(e, await rect()), `…as a line above the picture, inside the Node (${JSON.stringify([e.fieldBox, e.img, await rect()])})`);
    await m(() => { const f = document.querySelector('.fn-source'); f.value = '![[shot.png|100x50]]'; });
    // (On WebKit the typing bar's buttons get no click, Done included: engine.mjs, WEBKIT_KNOWN. A tap on blank space ends the title there.)
    if (isWebkit) await page.touchscreen.tap(30, 250); else await page.locator('[aria-label="Done"]:visible').first().tap();
    await settle();
    same([await shown(), await title()], [null, start.replace('200x100', '100x50')], 'phone: finishing the title keeps what was typed in the field');

    // The phone's note page: the link is a line above the picture there too.
    await m(() => map.addNotes([{ text: 'Trip\n![[shot.png|200x100]]', x: 600, y: 300 }]));
    await m(() => map.select([])); await settle();
    await m(() => map.lookAt('note:Trip', 1)); await settle();
    const n = await m(() => map.rect('note:Trip'));
    const at = { x: n.left + 30, y: n.top + 16 };
    await page.touchscreen.tap(at.x, at.y); await settle();
    await page.touchscreen.tap(at.x, at.y); await settle();
    const first = await m(() => map.pagePoint('.fn-page-body .fn-p')); // the word, not the picture (a tap on that looks at it)
    await page.touchscreen.tap(first.x, first.y); await settle();
    e = await shown();
    await page.touchscreen.tap(e.img.x, e.img.y); await settle();
    e = await shown();
    await page.touchscreen.tap(e.button.x, e.button.y); await settle();
    e = await shown();
    ok(e.field === '![[shot.png|200x100]]' && e.fieldBox.bottom <= e.img.top + 2 && e.fieldBox.right <= 411 && e.fieldBox.left >= 0, `phone note page: the link is a line above the picture (${JSON.stringify([e.field, e.fieldBox, e.img])})`);
    await page.close();
  });

  // Turn into one node (2026-12-23): the Node keeps all of the note, words and pictures, with no note icon, and draws a
  // list or a heading as the note box did; dragging a note box onto a Node is still title plus note with the icon.
  for (const phone of [false, true]) {
    await part(`Turn into one node keeps everything in the Node (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, m } = await open(phone);
      const settle = () => page.waitForTimeout(450);
      const PIC = 'sad\n![[shot.png|200x100]]';
      const LIST = '# Shopping\n- milk\n- [ ] eggs\n![[shot.png|100x50]]';
      await m((png) => map.vaultPut('Attachments/shot.png', png), [...makePng(200, 100, [80, 140, 200])]);
      const [pic, list] = await m((t) => map.addNotes([{ text: t[0], x: 500, y: -250 }, { text: t[1], x: 500, y: 100 }]), [PIC, LIST]);
      await m(() => map.select([]));
      await m((i) => map.lookAt(map.titleOfId(i), 1), pic); await settle();
      const node = (id) => m((i) => {
        const g = document.querySelector(`g[data-id="${i}"]`), box = g.querySelector('rect').getBoundingClientRect(), html = g.querySelector('.fn-note');
        const img = html?.querySelector('img'), r = img?.getBoundingClientRect(), inner = html?.getBoundingClientRect();
        return {
          x: box.left, y: box.top, w: box.width, h: box.height, mark: !!g.querySelector('[data-forma="note-mark"]'),
          words: html?.textContent ?? '', heading: html?.querySelector('h1')?.textContent ?? null, bullets: html?.querySelectorAll('.fn-li').length ?? 0,
          picture: r ? [Math.round(r.width), Math.round(r.height)] : null, loaded: !!img && img.naturalWidth > 0,
          inside: !!inner && inner.right <= box.right + 1 && inner.bottom <= box.bottom + 1,
        };
      }, id);
      /** Right-click (a phone: the same menu) on the box, then an item under Turn into. */
      const turn = async (id, what) => {
        await m((i) => { map.select([]); map.lookAt(map.titleOfId(i), 1); }, id); await settle();
        const p = await m((i) => { const r = document.querySelector(`g[data-id="${i}"] rect`).getBoundingClientRect(); return { x: r.left + 20, y: r.top + 10 }; }, id);
        if (phone) {
          await page.touchscreen.tap(p.x, p.y); await settle(); await settle();
          await m(() => map.clickButton('⋮'));
        } else await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]);
        await settle();
        // A phone's ⋮ lists them in the menu itself; the right-click menu has them under Turn into.
        await m(([w, flat]) => map.pick(flat ? [w] : ['Turn into', w]), [what, phone]); await settle();
      };
      for (const id of [pic, list]) await turn(id, 'Turn into one node');
      await m(() => map.select([])); await settle();
      const a = await node(pic);
      same([a.picture, a.loaded, a.inside, a.words.includes('sad'), a.words.includes('![[')], [[200, 100], true, true, true, false], `words and picture are drawn in the Node (${JSON.stringify(a)})`);
      same([await m((i) => map.topicOf(i).title, pic), a.mark], [PIC, false], 'all of the text is the title, and no note icon shows');
      await m((i) => map.lookAt(map.titleOfId(i), 1), list); await settle();
      const b = await node(list);
      same([b.heading, b.bullets, b.picture, b.words.includes('#'), b.words.includes('- '), b.inside], ['Shopping', 2, [100, 50], false, false, true], `a heading and a list are drawn as the note box drew them (${JSON.stringify(b)})`);
      const drawnType = await m((i) => { const s = getComputedStyle(document.querySelector(`g[data-id="${i}"] .fn-li`)); return { size: s.fontSize, weight: s.fontWeight }; }, list);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${phone ? 'phone' : 'desktop'}.png` });
      if (!phone) {
        // F2 types in it as in a note box (a list keeps being a list); the corner stays, and Escape keeps what was typed.
        await m((i) => map.select([map.titleOfId(i)]), list); await m(() => map.focus());
        await page.keyboard.press('F2'); await settle();
        ok((await m(() => map.noteEditor()))?.tags.includes('h1'), 'F2 opens the note editor on it');
        const type = () => m(() => { const s = getComputedStyle(document.querySelector('.fn-editor li, .fn-editor .fn-li')); return [s.fontSize, s.fontWeight]; });
        same(await type(), [drawnType.size, drawnType.weight], 'typed in the Node\'s own type');
        const open = await node(list);
        ok(Math.abs(open.w - b.w) <= 2 && Math.abs(open.h - b.h) <= 2, `the Node keeps its size as typing starts (${JSON.stringify([open.w, open.h, b.w, b.h])})`);
        await page.keyboard.press('Control+End'); await page.keyboard.type(' now'); await settle();
        await page.keyboard.press('Escape'); await settle();
        ok((await m((i) => map.topicOf(i).title, list)).startsWith(LIST), `what was typed is in the title (${await m((i) => map.topicOf(i).title, list)})`);
        const after = await node(list);
        same([Math.round(after.x - b.x), Math.round(after.y - b.y)], [0, 0], 'the Node kept its top-left corner while typed in');
        await m(() => map.undo()); await settle();
      }
      if (!phone) {
        // Tags and a priority typed with # and ! are picked, as in any Node.
        await m((i) => map.select([map.titleOfId(i)]), list); await m(() => map.focus());
        await page.keyboard.press('F2'); await settle();
        await page.keyboard.press('Control+End'); await page.keyboard.type(' #waiting'); await settle();
        await page.keyboard.press('Enter'); await settle();
        await page.keyboard.press('Escape'); await settle();
        same([await m((i) => map.labels(map.titleOfId(i)), list), (await m((i) => map.topicOf(i).title, list)).includes('#waiting')], [['waiting'], false], 'a tag typed in it tags the Node');
        await m(() => map.undo()); await settle();
        // A sized picture wider than the note box's set width widens the Node, as it widened the box: nothing is cut off.
        const [wide] = await m(() => map.addNotes([{ text: '- a list\n![[shot.png|500x250]]', x: 1400, y: -250, width: 320 }]));
        await turn(wide, 'Turn into one node');
        const w = await node(wide);
        same([w.picture, w.inside], [[500, 250], true], `the whole picture is inside the Node (${JSON.stringify(w)})`);
      }
      for (const [id, text] of [[pic, PIC], [list, LIST]]) {
        await turn(id, 'Back to note');
        same(await m((i) => map.noteSource(i), id), text, 'Back to note gives the very same text');
      }
      if (!phone) {
        // Dragging a note box onto a Node (to connect it) is what gives a title, a note and the note icon.
        await m((i) => { map.select([]); map.lookAt(map.titleOfId(i), 0.5); }, pic); await settle();
        const title = await m((i) => map.titleOfId(i), pic);
        const mid = await m((t) => map.point(t), title);
        await page.mouse.move(mid.x, mid.y);
        const grip = await m((t) => map.point(t, 'grip'), title);
        const to = await m(() => map.point('B'));
        await page.mouse.move(grip.x, grip.y); await page.mouse.down();
        await page.mouse.move(to.x + 40, to.y, { steps: 10 }); await page.mouse.up(); await settle();
        same([await m((i) => map.noteIds().includes(i), pic), await m((i) => map.topicOf(i)?.title ?? null, pic), await m((i) => !!document.querySelector(`g[data-id="${i}"] [data-forma="note-mark"]`), pic)],
          [false, 'sad', true], 'a note box dragged onto a Node becomes its title and a note, with the note icon');
      }
      await page.close();
    });
  }
}
