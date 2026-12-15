import { webkit } from 'playwright';
const b = await webkit.launch();
for (const opts of [{ isMobile: true, hasTouch: true }, { hasTouch: true }]) {
  const page = await b.newPage({ viewport: { width: 411, height: 917 }, ...opts });
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  await page.setContent('<body style="margin:0"><button id=b style="position:absolute;left:100px;top:100px;width:100px;height:60px">x</button><div id=d style="position:absolute;left:100px;top:300px;width:100px;height:60px">y</div></body>');
  await page.evaluate(() => { window.log = []; for (const t of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) for (const id of ['b', 'd']) document.getElementById(id).addEventListener(t, (e) => log.push(id + ':' + t)); });
  console.log(JSON.stringify(opts), 'hit', await page.evaluate(() => document.elementFromPoint(150, 130)?.id), 'touch api', await page.evaluate(() => 'ontouchstart' in window));
  await page.touchscreen.tap(150, 130); await page.waitForTimeout(300);
  await page.touchscreen.tap(150, 330); await page.waitForTimeout(300);
  console.log(' touchscreen.tap', JSON.stringify(await page.evaluate(() => log.splice(0))));
  await page.mouse.click(150, 130); await page.waitForTimeout(300);
  console.log(' mouse.click', JSON.stringify(await page.evaluate(() => log.splice(0))));
  await page.close();
}
await b.close();
