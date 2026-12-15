import assert from 'node:assert/strict';
import type { MenuItem } from '../core/platform';
import { fillMenu, obsidianPlatform } from './platform';
import type { ObsidianMenu } from './platform';

const log: string[] = [];
class FakeMenu implements ObsidianMenu {
  constructor(private tag = 'm', private subs = true) {}
  addItem(cb: (i: any) => unknown) {
    const t = this.tag;
    cb({
      setTitle: (x: string) => log.push(`${t}:title:${x}`),
      setIcon: (x: string) => log.push(`${t}:icon:${x}`),
      setChecked: (x: boolean) => log.push(`${t}:checked:${x}`),
      setDisabled: () => log.push(`${t}:disabled`),
      onClick: () => log.push(`${t}:click`),
      ...(this.subs ? { setSubmenu: () => new FakeMenu('sub') } : {}),
    });
  }
  addSeparator() { log.push(`${this.tag}:sep`); }
  showAtPosition(p: { x: number; y: number }) { log.push(`show:${p.x},${p.y}`); }
}

const items: MenuItem[] = [
  { title: 'A', icon: 'x', checked: true, onClick: () => {} },
  { separator: true },
  { title: 'B', items: [{ title: 'C', onClick: () => {} }] },
];
fillMenu(new FakeMenu(), items);
assert.deepEqual(log, ['m:title:A', 'm:icon:x', 'm:checked:true', 'm:click', 'm:sep', 'm:title:B', 'sub:title:C', 'sub:click']);

log.length = 0;
fillMenu(new FakeMenu('n', false), [{ title: 'B', items: [{ title: 'C', disabled: true, onClick: () => {} }] }]);
assert.deepEqual(log, ['n:title:B', 'n:disabled', 'n:title:C', 'n:disabled', 'n:click']);

const shown: Array<[string, number | undefined]> = [];
class FakeNotice { constructor(m: string, ms?: number) { shown.push([m, ms]); } }
const p = obsidianPlatform({
  files: {} as never, Notice: FakeNotice, setIcon: () => {}, isMobile: true,
  newMenu: () => new FakeMenu(), dialogs: {} as never, links: {} as never, vault: {} as never, settings: {} as never,
});
p.notice('hi', 100);
assert.deepEqual(shown, [['hi', 100]]);
assert.equal(p.isPhone, true);
log.length = 0;
p.menu([{ title: 'Z' }], { x: 1, y: 2 });
assert.deepEqual(log, ['m:title:Z', 'show:1,2']);
console.log('obsidian platform ok');
