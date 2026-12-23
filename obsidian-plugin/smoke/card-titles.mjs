// Formatted titles on board and Sprint box cards (refactor step 6), with a real mouse and touch: bold, italic, highlight,
// code and links show as they do in a note; on a computer a click on a link opens it, and a drag by its words still carries
// the card; on a phone a tap on a row does what it did.
import { isWebkit } from './engine.mjs';

export async function cardTitleChecks({ part, open, ok, same }) {
  const settle = (page) => page.waitForTimeout(250);
  const plan = {
    id: 'ct', title: 'Card titles', position: { x: 1500, y: 900 }, formaKanban: { open: true },
    children: { attached: [
      { id: 'ct1', title: '**Bold** and *slant* ==lit== `code`' },
      { id: 'ct2', title: 'See [docs](https://example.com/a) today' },
      { id: 'ct3', title: 'plain words' },
      { id: 'lane', title: 'Lane', children: { attached: [
        { id: 'ct4', title: 'Parent card', children: { attached: [{ id: 'ct4a', title: '**sub** [ref](https://example.com/s)' }] } },
      ] } },
    ] },
  };
  // Pans the view so the element's top-left corner is at [to] on the page.
  const bring = async ({ page, m }, el, to) => {
    const b = await el.boundingBox(), v = await m(() => map.viewport());
    await m(([tx, ty, s]) => map.look(-tx / s, -ty / s, s), [v.tx + to.x - b.x, v.ty + to.y - b.y, v.scale]);
    await settle(page);
  };
  const start = async (phone) => {
    const ctx = await open(phone);
    await ctx.m((p) => { map.addFloating([p]); map.look(1100, 700, 1); }, plan);
    await settle(ctx.page);
    await bring(ctx, ctx.page.locator('[data-local-board="ct"]'), phone ? { x: 8, y: 60 } : { x: 30, y: 60 });
    return ctx;
  };
  // What a title element shows: its words, and the words of each formatted piece in it.
  const shown = (loc) => loc.evaluate((el) => [el.textContent, ...[...el.querySelectorAll('strong,em,mark,code,a')].map((x) => `${x.localName}:${x.textContent}`)]);

  await part('formatted card titles (desktop)', async () => {
    const ctx = await start(false), { page, m } = ctx;
    page.setDefaultTimeout(2800);
    const text = (id) => page.locator(`[data-local-board="ct"] [data-task="${id}"] > .fk-line .fk-text, [data-local-board="ct"] [data-sub="${id}"] > .fk-line .fk-text`);
    same(await shown(text('ct1')), ['Bold and slant lit code', 'strong:Bold', 'em:slant', 'mark:lit', 'code:code'], 'a card shows bold, italic, highlight and code');
    same(await shown(text('ct4a')), ['sub ref', 'strong:sub', 'a:ref'], 'so does a subtask');
    same(await shown(text('ct3')), ['plain words'], 'a plain title is plain text');
    const link = text('ct2').locator('a');
    await link.click(); await settle(page);
    same(await m(() => map.opened()), ['https://example.com/a'], 'a click on a link in a card title opens it');
    await link.dblclick(); await settle(page);
    same((await m(() => map.opened())).length, 2, 'a double click on the link opens it once');
    same(await page.locator('[data-local-board="ct"] [contenteditable="true"]').count(), 0, '…and does not open the card for typing');
    await link.click({ modifiers: ['Control'] }); await settle(page);
    same((await m(() => map.opened())).length, 2, 'Ctrl+click on the link does not open it');
    // The link's words carry the card like the rest of it.
    await m(() => map.select([]));
    const from = await link.boundingBox(), to = await page.locator('[data-local-board="ct"] .fk-cell[data-column="wip"]').first().boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
    await page.mouse.up(); await settle(page);
    same(await page.locator('[data-local-board="ct"] .fk-cell[data-column="wip"] [data-task="ct2"]').count(), 1, 'a drag by the link moves the card');
    same((await m(() => map.opened())).length, 2, '…and opens nothing');
    await page.close();
  });

  await part('formatted Sprint card titles (desktop)', async () => {
    const ctx = await start(false), { page, m } = ctx;
    page.setDefaultTimeout(2800);

    // A Sprint box draws the same titles.
    await m(() => map.setMaster(true));
    try {
      await m((t) => { map.makeSprint(t); map.command('show-sprint'); }, [plan.children.attached[0].title, 'Parent card']);
      await settle(page);
      const card = (id) => page.locator(`.fsb [data-scard="${id}"] .fs-title`);
      await card('ct1').waitFor({ state: 'attached' });
      same(await shown(card('ct1')), ['Bold and slant lit code', 'strong:Bold', 'em:slant', 'mark:lit', 'code:code'], 'a Sprint card shows the formatting');
      const sub = page.locator('.fsb [data-sub="ct4a"] .fs-subtitle');
      same(await shown(sub), ['sub ref', 'strong:sub', 'a:ref'], '…and so does its subtask');
      await bring(ctx, page.locator('.fsb'), { x: 40, y: 60 });
      await sub.locator('a').click(); await settle(page);
      same(await m(() => map.opened()), ['https://example.com/s'], 'a click on its link opens it');
      // A press on a link in the Add cards list, let go away from it: called off.
      await page.locator('.fsb .fsb-add').click(); await settle(page);
      const cand = page.locator('.fsb [data-cand="ct2"] a');
      const b = await cand.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + 70, { steps: 4 });
      await page.mouse.up(); await settle(page);
      same((await m(() => map.opened())).length, 1, 'a press dragged off a link opens nothing');
    } finally {
      await m(() => map.setMaster(false));
      await page.close();
    }
  });

  await part('formatted card titles (phone)', async () => {
    const { page, m } = await start(true);
    page.setDefaultTimeout(2800);
    const title = (id) => page.locator(`[data-local-board="ct"] [data-task="${id}"] .fsp-title`);
    same(await shown(title('ct1')), ['Bold and slant lit code', 'strong:Bold', 'em:slant', 'mark:lit', 'code:code'], 'a row of a phone board shows the formatting');
    // A tap on the link of a row does what a tap on the plain words of another row does.
    const tapRow = async (loc) => {
      await m(() => { map.closeMenu(); map.select([]); });
      await page.waitForTimeout(450); // (a tap just after a menu shut is not heard)
      const b = await loc.boundingBox();
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await settle(page);
      return [(await m(() => map.menu()))?.length ?? 0, (await m(() => map.selected())).length];
    };
    const onPlain = await tapRow(title('ct3'));
    same(await tapRow(title('ct2').locator('a')), onPlain, 'a tap on a link in a row does what a tap on plain words does');
    same(await m(() => map.opened()), [], '…and does not follow the link');
    // (On WebKit a tap on a card row opens no menu: smoke/engine.mjs, WEBKIT_KNOWN "phone card menu: Show note".)
    if (!isWebkit) ok(onPlain[0] > 0 && onPlain[1] === 1, `the tap opens the card's menu (${JSON.stringify(onPlain)})`);
    await page.close();
  });
}
