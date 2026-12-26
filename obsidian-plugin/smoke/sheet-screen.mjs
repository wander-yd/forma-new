// Excel and CSV files shown on the Forma space (docs/design/tables-and-excel.md, step E2): a card turned into its sheet,
// the sheets' names, the frame's size, the menu, a file that changed and one that cannot be shown. Real mouse on a desktop,
// real touch on a phone: the map page of smoke/map.mjs.
import { strToU8, zipSync } from 'fflate';

const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** A workbook with [sheets]: each a name and its rows of words. */
function workbook(sheets) {
  const rows = (s) => s.rows.map((r, i) => `<row r="${i + 1}">${r.map((t) => (typeof t === 'number' ? `<c><v>${t}</v></c>` : `<c t="inlineStr"><is><t>${t}</t></is></c>`)).join('')}</row>`).join('');
  const files = {
    '_rels/.rels': `<Relationships><Relationship Id="r1" Type="${RELS}/officeDocument" Target="/xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns:r="${RELS}"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="s${i}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${sheets.map((_, i) => `<Relationship Id="s${i}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet><sheetData>${rows(s)}</sheetData></worksheet>`; });
  return [...zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))];
}

const many = Array.from({ length: 60 }, (_, i) => [`item ${i + 1}`, i + 1, ...'abcdefghijklmn']);
const BOOK = () => workbook([{ name: '支出', rows: [['项目', '单价'], ...many] }, { name: 'Income', rows: [['Pay', 2500]] }]);
const NAMES = ['支出', 'Income', 'Third sheet', 'Fourth sheet', 'Fifth sheet', 'Sixth sheet', 'Seventh sheet'];

export async function sheetScreenChecks({ part, open, same, ok }) {
  /** A map with one file put straight on the space: a card, looked at 1:1. */
  const begin = async (mobile, name, bytes) => {
    const ctx = await open(mobile);
    const { page, m } = ctx;
    await m(([n, b]) => map.vaultPut(`Attachments/${n}`, b), [name, bytes]);
    const [id] = await m((n) => map.addPictures([{ file: n, x: 300, y: 40 }]), name);
    await m(([x, y]) => map.look(x, y, 1), mobile ? [260, -100] : [-100, -100]);
    const settle = () => page.waitForTimeout(350);
    await settle();
    const one = async () => (await m(() => map.freePictures())).find((f) => f.id === id);
    const mid = async () => { const r = (await one()).rect; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
    const title = async () => (await one()).title;
    /** What the frame shows, null while it is a card. */
    const sheet = () => m((i) => {
      const f = document.querySelector(`g[data-id="${i}"] .fn-sheet`);
      if (!f) return null;
      const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
      return {
        rows: [...f.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent)),
        words: f.querySelector('.fn-sheet-words')?.textContent ?? null,
        tabs: [...f.querySelectorAll('[data-sheet-tab]')].map((t) => ({ name: t.textContent, on: t.classList.contains('fn-sheet-on'), ...box(t) })),
      };
    }, id);
    /** Right-click, or a phone's tap and ⋮, then the menu's [item]. */
    const menu = async (item) => {
      const p = await mid();
      if (mobile) { await page.touchscreen.tap(p.x, p.y); await settle(); await m(() => map.clickButton('⋮')); await settle(); }
      else { await page.mouse.click(p.x, p.y, { button: 'right' }); await m(([x, y]) => map.contextMenu(x, y), [p.x, p.y]); }
      await m((i) => map.pick([i]), item); await settle();
    };
    const press = async (at) => { if (mobile) await page.touchscreen.tap(at.x, at.y); else await page.mouse.click(at.x, at.y); await settle(); };
    return { ...ctx, id, settle, one, mid, title, sheet, menu, press };
  };

  await part('an Excel file shows its sheet and changes sheets (desktop)', async () => {
    const c = await begin(false, 'money.xlsx', BOOK());
    const { page, m, sheet, menu, press, title, one, settle } = c;
    ok((await one()).card && await sheet() === null, 'a new Excel file is its card');
    await menu('Show sheet');
    ok(/^!\[\[money\.xlsx\|\d+x\d+\]\]$/.test(await title()), `Show sheet writes the frame's size (${await title()})`);
    let v = await sheet();
    same([v.rows[0].slice(0, 2), v.rows[1].slice(0, 2)], [['项目', '单价'], ['item 1', '1']], 'the top left of the first sheet');
    same(v.tabs.map((t) => [t.name, t.on]), [['支出', true], ['Income', false]], 'the names of the sheets under it');
    ok(v.rows.length < 20, `only what has room is drawn (${v.rows.length} rows)`);
    const written = await title();

    await press(v.tabs[1]);
    v = await sheet();
    same([v.rows, v.tabs.map((t) => t.on)], [[['Pay', '2500']], [false, true]], 'a press on a name shows that sheet');
    same(await title(), written, 'which changes nothing in the file');
    await press(v.tabs[0]);
    v = await sheet();
    same(v.rows[0][0], '项目', 'and back');

    // A corner makes the frame bigger each way on its own: more rows and columns, at the same size of words.
    const before = { rows: v.rows.length, cols: v.rows[0].length, rect: (await one()).rect };
    await press({ x: before.rect.x + 40, y: before.rect.y + 30 });
    const r = (await one()).rect;
    await page.mouse.move(r.x + r.w, r.y + r.h); await page.mouse.down();
    await page.mouse.move(r.x + r.w + 250, r.y + r.h + 100, { steps: 5 });
    const during = await sheet();
    await page.mouse.up(); await settle();
    v = await sheet();
    const after = (await one()).rect;
    same([Math.round(after.w - r.w), Math.round(after.h - r.h)], [250, 100], 'each side follows the pointer');
    ok(during.rows.length > before.rows && v.rows.length === during.rows.length && v.rows[0].length > before.cols, `more of the sheet shows (${before.rows} to ${v.rows.length} rows, ${before.cols} to ${v.rows[0].length} columns), already while dragging`);

    // Let go at a card's own shape, the frame is still the sheet's.
    const q = (await one()).rect;
    await page.mouse.move(q.x + q.w, q.y + q.h); await page.mouse.down();
    await page.mouse.move(q.x + 480, q.y + 118, { steps: 5 });
    await page.mouse.up(); await settle();
    ok((await sheet()) !== null && (await one()).rect.w === 480, `a frame shaped like a card stays a sheet (${await title()})`);

    await menu('Show as card');
    same([await title(), await sheet(), (await one()).card?.name], ['![[money.xlsx]]', null, 'money.xlsx'], 'Show as card');
    await m(() => map.undo()); await settle();
    ok((await sheet()) !== null, 'undo brings the frame back');
    await page.close();
  });

  await part('a changed CSV file is read again, a damaged Excel file stays a card (desktop)', async () => {
    const c = await begin(false, 'list.csv', [...strToU8('a,b\n1,2\n')]);
    const { page, m, sheet, menu, title, settle, one } = c;
    await menu('Show sheet');
    same((await sheet()).rows, [['a', 'b'], ['1', '2']], 'a CSV file is one sheet, with no names under it');
    same((await sheet()).tabs, [], 'no tabs');
    await m(() => map.putText('Attachments/list.csv', 'a,b\n1,2\n三,四五六\n')); await settle(); await settle();
    same((await sheet()).rows, [['a', 'b'], ['1', '2'], ['三', '四五六']], 'another program saved it');

    await m(() => map.vaultPut('Attachments/bad.xlsx', [80, 75, 3, 4, 1, 2, 3]));
    const [bad] = await m(() => map.addPictures([{ file: 'bad.xlsx', x: 300, y: 300 }])); await settle();
    const card = async () => (await m(() => map.freePictures())).find((f) => f.id === bad);
    const r = (await card()).rect;
    await page.mouse.click(r.x + r.w / 2, r.y + r.h / 2, { button: 'right' });
    await m(([x, y]) => map.contextMenu(x, y), [r.x + r.w / 2, r.y + r.h / 2]);
    await m(() => map.pick(['Show sheet'])); await settle();
    same([(await card()).title, (await m(() => map.notices())).at(-1)], ['![[bad.xlsx]]', 'Forma: This file is damaged.'], 'it says why and writes nothing');

    // A file that stops being readable after its frame was made is a card that says so.
    await m(() => map.putText('Attachments/list.csv', ''));
    await m(() => map.vaultPut('Attachments/list.csv', [0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    await m(() => map.send({ do: 'fit' })); await settle(); await settle();
    ok((await one()).card?.detail === 'This is an old .xls file. Save it as .xlsx in Excel to see it here.', `the card says why (${JSON.stringify((await one()).card)})`);
    ok((await title()).includes('|'), 'the line keeps its size for when the file can be read');
    await page.close();
  });

  await part('an Excel file on a phone: Show sheet, its names, a bigger frame (phone)', async () => {
    const c = await begin(true, 'many.xlsx', workbook(NAMES.map((name, i) => ({ name, rows: [[`this is sheet ${i + 1}`, i]] }))));
    const { page, m, sheet, menu, press, title, one, settle } = c;
    await menu('Show sheet');
    let v = await sheet();
    ok(v !== null && v.rows[0][0] === 'this is sheet 1', 'the sheet shows');
    ok(v.tabs.every((t) => t.h >= 43 && t.w >= 43), `each name can be hit by a finger (${JSON.stringify(v.tabs.map((t) => [t.w, t.h]))})`);
    ok(v.tabs.length < NAMES.length + 1 && v.tabs.at(-1).name === '⋯', 'names that do not fit are behind ⋯');
    const written = await title();
    await press(v.tabs[1]);
    same((await sheet()).rows[0][0], 'this is sheet 2', 'a tap on a name shows that sheet');
    v = await sheet();
    await press(v.tabs.at(-1));
    await m(() => map.pick(['Seventh sheet'])); await settle();
    v = await sheet();
    same([v.rows[0][0], v.tabs.some((t) => t.on && t.name === 'Seventh sheet')], ['this is sheet 7', true], '⋯ lists them all, and the one shown is among the names');
    same(await title(), written, 'none of this changes the file');

    // The one round handle is at the corner: a finger makes the frame wider and higher.
    const r = (await one()).rect;
    await page.touchscreen.tap(r.x + 30, r.y + 20); await settle();
    const h = await m((i) => map.handleOf(i, 'se'), c.id);
    ok(!!h, 'a selected sheet has a handle at its corner');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await touch('touchStart', h.x, h.y);
    for (let i = 1; i <= 5; i++) await touch('touchMove', h.x + i * 8, h.y + i * 16);
    await touch('touchEnd'); await settle();
    const after = (await one()).rect;
    same([Math.round(after.w - r.w), Math.round(after.h - r.h)], [40, 80], 'the frame follows the finger');
    await page.close();
  });
}
