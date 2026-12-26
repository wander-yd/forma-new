// A link to words of a book (books/spot.ts): the place written after the file's name, and read again. Run with `npm test`.
import assert from 'node:assert/strict';
import { bookLink, parseSpot, spotPart } from './spot';

{
  const spot = { chapter: 'OPS/text/c3.xhtml', at: 0.42 };
  assert.equal(spotPart(spot), '#chapter=OPS/text/c3.xhtml&at=0.42');
  assert.deepEqual(parseSpot(`書.epub${spotPart(spot)}`), { file: '書.epub', spot });
  assert.deepEqual(parseSpot(spotPart(spot)).spot, spot, 'as Obsidian hands it to a tab: the part after the file');
}

{
  const chapter = 'OPS/Text/第一章 [a|b] 100%25 #1 & ^x.xhtml';
  const part = spotPart({ chapter, at: 1 / 3 });
  assert.ok(!/[[\]|^\n]/.test(part) && part.indexOf('#') === 0 && part.lastIndexOf('#') === 0 && part.indexOf('&') === part.lastIndexOf('&'), 'nothing in a path can end the link');
  assert.deepEqual(parseSpot(`a.epub${part}`).spot, { chapter, at: 0.333333 });
}

{
  assert.deepEqual(parseSpot('a.epub'), { file: 'a.epub', spot: null });
  assert.deepEqual(parseSpot('Note#A heading'), { file: 'Note#A heading', spot: null }, 'a heading of a note is left alone');
  assert.deepEqual(parseSpot('a.epub#chapter=&at=1'), { file: 'a.epub#chapter=&at=1', spot: null });
  assert.equal(parseSpot('a.epub#chapter=c.xhtml').spot?.at, 0);
  assert.equal(parseSpot('a.epub#chapter=c.xhtml&at=7').spot?.at, 1);
}

{
  const vault = new Map([['Books/A.epub', 'Books/A.epub'], ['A.epub', 'Books/A.epub'], ['B [x] #2.epub', 'B [x] #2.epub'], ['w.docx', 'w.docx'], ['a.pdf', 'a.pdf']]);
  const find = (name: string): string | null => vault.get(name) ?? null;
  assert.deepEqual(bookLink('A.epub#chapter=c.xhtml&at=0.5', find), { path: 'Books/A.epub', spot: { chapter: 'c.xhtml', at: 0.5 } });
  assert.deepEqual(bookLink('A.epub', find), { path: 'Books/A.epub', spot: null });
  assert.deepEqual(bookLink('w.docx', find), { path: 'w.docx', spot: null });
  assert.equal(bookLink('B [x] %232.epub#chapter=c.xhtml&at=0', find)?.path, 'B [x] #2.epub', 'an ordinary Markdown link writes "#" as %23');
  assert.equal(bookLink('a.pdf#page=2', find), null);
  assert.equal(bookLink('gone.epub#chapter=c.xhtml', find), null);
}
