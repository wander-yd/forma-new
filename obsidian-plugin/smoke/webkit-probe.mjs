import { webkit } from 'playwright';
const b = await webkit.launch();
const page = await b.newPage({ viewport: { width: 411, height: 917 }, hasTouch: true });
await page.setContent('<body style="margin:0"><button id=a style="position:absolute;left:100px;top:100px;width:100px;height:60px">plain</button><button id=p style="position:absolute;left:100px;top:300px;width:100px;height:60px">pd</button><button id=m style="position:absolute;left:100px;top:500px;width:100px;height:60px">md</button><button id=t style="position:absolute;left:100px;top:700px;width:100px;height:60px">ts</button></body>');
await page.evaluate(() => {
  window.log = [];
  for (const id of ['a', 'p', 'm', 't']) for (const t of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) document.getElementById(id).addEventListener(t, (e) => log.push(id + ':' + t), { passive: false });
  document.getElementById('p').addEventListener('pointerdown', (e) => e.preventDefault());
  document.getElementById('m').addEventListener('mousedown', (e) => e.preventDefault());
  document.getElementById('t').addEventListener('touchstart', (e) => e.preventDefault());
});
for (const [id, y] of [['a', 130], ['p', 330], ['m', 530], ['t', 730]]) {
  await page.touchscreen.tap(150, y); await page.waitForTimeout(300);
  console.log('PROBE', id, JSON.stringify(await page.evaluate(() => log.splice(0))));
}
await b.close();
