// Where a book tab looks for the progress files (obsidian/booktab.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { bookReadings, cleanFolder } from './booktab';

const M = 'a'.repeat(32), NOW = Date.parse('2026-12-26T12:00:00Z');
const file = JSON.stringify({ format: 'reading-app-progress', version: 1, books: [{ md5: M, title: '書', percent: 45, lastRead: '2026-12-25T10:00:00Z' }] });

/** A vault that has these files. */
function vault(files: Record<string, string>): Parameters<typeof bookReadings>[0] {
  const inside = (folder: string): string[] => Object.keys(files).filter((p) => p.startsWith(`${folder}/`));
  return {
    vault: {
      adapter: {
        exists: async (p: string) => p in files || inside(p).length > 0,
        list: async (p: string) => ({ files: inside(p), folders: [] }),
        stat: async (p: string) => ({ type: 'file' as const, ctime: 0, mtime: 0, size: files[p].length }),
        read: async (p: string) => files[p],
      },
    },
  } as unknown as Parameters<typeof bookReadings>[0];
}
/** A computer whose disk has none of these folders. */
const computer = { req: () => ({ promises: { access: async () => { throw new Error('not there'); } } }), os: 'linux' };

void (async () => {
  const found = async (files: Record<string, string>, book: string, books: string): Promise<number | undefined> => (await bookReadings(vault(files), computer, book, books, M, NOW))[0]?.percent;
  const in_ = { 'Books/.reading/progress-phone.json': file };
  assert.equal(await found(in_, 'Books/a.epub', ''), 45, 'the folder of the book');
  assert.equal(await found(in_, 'Other/a.epub', ''), undefined);
  assert.equal(await found(in_, 'Other/a.epub', 'Books'), 45, 'the Books folder');
  assert.equal(await found(in_, 'Other/a.epub', '"Books/"'), 45, 'as "Copy as path" gives it');
  assert.equal(await found(in_, 'Other/a.epub', '/Books'), 45, 'a folder of the vault written with a slash in front');
  assert.deepEqual([cleanFolder(' "C:\\A d file\\Books\\" '), cleanFolder('/'), cleanFolder('')], ['C:\\A d file\\Books', '/', '']);
})();
