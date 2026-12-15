// The UI says "Node", never "topic" (docs/glossary.md). Code names and the .forma / XMind format keep "topic".
// This scans the plugin's own text (string literals, not comments or identifiers) so the word cannot creep back in.
// Run with `npm test`.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/** The last character before [i] that is not a space. */
function prev(src: string, i: number): string {
  let j = i - 1;
  while (j >= 0 && /[ \t]/.test(src[j])) j--;
  return j < 0 ? ';' : src[j];
}

/** Every string literal in [src] (comments skipped). */
export function literals(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '/' && /[(,=:[!&|?{};]/.test(prev(src, i))) { // a regex literal: skip it, its quotes are not strings
      let j = i + 1, cls = false;
      while (j < src.length && src[j] !== '\n' && (cls || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      i = j + 1; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c && !(c !== '`' && src[j] === '\n')) j += src[j] === '\\' ? 2 : 1;
      out.push(src.slice(i + 1, j));
      i = j + 1; continue;
    }
    i++;
  }
  return out;
}

/** The words the .forma / XMind format itself uses: not UI text. */
const FORMAT_KEYS = new Set(['topic', 'rootTopic', 'topicId', 'topicPositioning']);

/** Any text that says topic, except a format key. */
export function saysTopic(s: string): boolean {
  return /topic/i.test(s) && !FORMAT_KEYS.has(s);
}

assert.ok(saysTopic('Select a topic or note to move'));
assert.ok(saysTopic('Subtopic'));
assert.ok(saysTopic('topics'));
assert.ok(!saysTopic('topic'), 'format key');
assert.ok(!saysTopic('rootTopic'), 'format key');
assert.deepEqual(literals(`if (/['"]/.test(x)) a('x') // 'y topic'\n/* "z" */ b("p q")`), ['x', 'p q']);

// xmind.sample.ts is test data (ids like topic-a), not UI.
function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return files(p);
    return /\.ts$/.test(d.name) && !/\.test\.ts$/.test(d.name) && d.name !== 'xmind.sample.ts' ? [p] : [];
  });
}

const scanned = [...files(path.join(__dirname, '..', 'src')), path.join(__dirname, '..', 'main.ts')];
assert.ok(scanned.length > 50, 'found the plugin sources');
const found: string[] = [];
for (const f of scanned) {
  for (const s of literals(fs.readFileSync(f, 'utf8'))) if (saysTopic(s)) found.push(`${f}: ${s}`);
}
assert.deepEqual(found, [], 'user-facing text must say Node, not topic');
console.log('ok - UI wording (Node, not topic)');
