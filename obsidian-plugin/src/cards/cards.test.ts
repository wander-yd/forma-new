// One place draws cards (refactor R4, docs/design/code-architecture.md): the in-place board and the Sprint box both
// use src/cards/. This checks the boundary by reading the sources; smoke/local-*.mjs and smoke/sprint-box.mjs check the
// cards on screen. Run with `npm test`.

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'src';
assert.ok(existsSync(join(SRC, 'mapview', 'localboards.ts')), 'run from obsidian-plugin/');

const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return sources(p);
  return f.endsWith('.ts') && !f.endsWith('.test.ts') ? [p] : [];
});
const all = sources(SRC).map((p) => p.split('\\').join('/'));
// import / export … from '…' (one statement: no ; in between), a bare import '…', and import('…').
const IMPORT = /^(?:import|export)(?:\s+type)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]|^import\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm;
const importsOf = (p: string): string[] => [...readFileSync(p, 'utf8').matchAll(IMPORT)].map((m) => m[1] ?? m[2] ?? m[3]);

// Only src/cards/ marks an element as a card: a board card or subtask (data-task, data-sub), a Sprint card
// (data-scard) or a card that can be added to a Sprint (data-cand).
{
  const CARD_MARK = /dataset(?:\.(?:task|sub|scard|cand)|\[[^\]]*'(?:task|sub|scard|cand)'[^\]]*\])\s*=[^=]|setAttribute\(\s*['"]data-(?:task|sub|scard|cand)['"]/;
  for (const p of all) {
    if (p.startsWith('src/cards/')) continue;
    assert.ok(!CARD_MARK.test(readFileSync(p, 'utf8')), `${p} draws a card itself: use src/cards/`);
  }
}

// The old Sprint card file is gone, and nothing takes helpers from the deleted Board tab.
{
  assert.ok(!existsSync(join(SRC, 'sprint', 'carddom.ts')), 'src/sprint/carddom.ts moved to src/cards/');
  for (const p of all) {
    if (p === 'src/view.ts') continue;
    for (const spec of importsOf(p)) {
      const boardTab = /(^|\/)board\/view$/.test(spec) || (p.startsWith('src/board/') && spec === './view');
      assert.ok(!boardTab, `${p} imports ${spec}: take part and button from src/cards/dom`);
    }
  }
}

// src/cards/ is a leaf: it draws from data and calls back; it knows no view, no map module and no Obsidian.
{
  const files = all.filter((p) => p.startsWith('src/cards/'));
  assert.ok(files.length >= 2, 'src/cards/ has its modules');
  for (const p of files) {
    for (const spec of importsOf(p)) {
      assert.ok(!/mapview\/|(^|\/)view$|viewhost|^obsidian$|sprint\/view|board\/view/.test(spec), `${p} imports ${spec}: cards stay a leaf module`);
    }
  }
}

console.log('ok - cards');
