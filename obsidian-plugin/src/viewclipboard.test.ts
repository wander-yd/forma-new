// Copy and cut of a picture whose file is gone: the words are still copied, and no error is left unhandled (one
// would stop this run). Run with `npm test`.
import assert from 'node:assert/strict';
import { Bus } from './core/bus';
import { ViewClipboard } from './viewclipboard';
import type { ViewHost } from './viewhost';

const LINE = '![[gone.png]]';

/** Runs [command] on a map whose selected Node is only a picture the vault does not have; returns the text copied. */
async function run(command: 'copy' | 'cut' | 'copy-picture', rich: boolean): Promise<{ text: string; said: string[] }> {
  let text = '';
  const said: string[] = [];
  const clipboard = {
    // A browser that refuses the write before it has looked at the picture (no permission, page not focused).
    ...(rich ? { write: () => Promise.reject(new Error('NotAllowedError')) } : {}),
    writeText: (t: string) => { text = t; return Promise.resolve(); },
  };
  const g = globalThis as unknown as Record<string, unknown>;
  const before = ['navigator', 'ClipboardItem'].map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
  Object.defineProperty(g, 'navigator', { value: { clipboard }, configurable: true });
  Object.defineProperty(g, 'ClipboardItem', { value: rich ? class { constructor(readonly parts: unknown) {} } : undefined, configurable: true });

  const bus = new Bus();
  const sheet = { id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [{ id: 'a', title: LINE }] } } };
  const host = { bus, doc: { sheets: [sheet], entries: {} }, selected: 'a', selectedIds: ['a'], change: (edit: () => unknown) => { edit(); } };
  new ViewClipboard(host as unknown as ViewHost, (m) => said.push(m));
  (bus as unknown as Bus<{ command: [unknown] }>).emit('command', command === 'copy-picture' ? { do: command, target: 'gone.png' } : { do: command });

  await new Promise((done) => setTimeout(done, 20));
  for (const [k, d] of before) { if (d) Object.defineProperty(g, k, d); else delete g[k]; }
  return { text, said };
}

void (async () => {
  for (const rich of [true, false]) {
    assert.deepEqual(await run('copy', rich), { text: LINE, said: ['Copied'] });
    assert.equal((await run('cut', rich)).text, LINE);
    assert.deepEqual(await run('copy-picture', rich), { text: '', said: ['Could not copy the picture'] });
  }
})();
