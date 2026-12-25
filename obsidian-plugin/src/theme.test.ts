// Theme colours: styles.css and the sources use Forma's own --forma-* names only. Only the block at the top of
// styles.css (the lines that define a --forma-* name) may name an Obsidian variable. Reads the files, runs nothing.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

assert.ok(existsSync('styles.css'), 'run from obsidian-plugin/');

const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = `${dir}/${f}`;
  if (statSync(p).isDirectory()) return sources(p);
  return f.endsWith('.ts') && !f.endsWith('.test.ts') ? [p] : [];
});

/** Names Forma owns: its own --forma-* set and the per-box helpers it sets itself. Anything else is a theme variable. */
const OWN = /^(forma|fk|fb|ftd|pl|fs|fn|mag)(-|$)/;
const used = (text: string): string[] => [...text.matchAll(/var\(\s*--([a-z0-9-]+)/g)].map((m) => m[1]);

const css = readFileSync('styles.css', 'utf8');
const defining = css.split('\n').filter((l) => /^\s*--forma-[a-z0-9-]+:/.test(l));
assert.ok(defining.length >= 20, 'the --forma-* defaults are at the top of styles.css');
for (const l of defining) assert.ok(!/:\s*var\(--forma-/.test(l), `a default must not point at itself: ${l.trim()}`);
const rules = css.split('\n').filter((l) => !defining.includes(l)).join('\n');

const files: Array<[string, string]> = [['styles.css', rules], ...['main.ts', ...sources('src')].map((f): [string, string] => [f, readFileSync(f, 'utf8')])];
for (const [file, text] of files) {
  const direct = [...new Set(used(text).filter((n) => !OWN.test(n)))];
  assert.deepEqual(direct, [], `${file} uses theme variables directly (use var(--forma-...) and add a default at the top of styles.css): ${direct.join(', ')}`);
}

// Every --forma-* name used anywhere has a default, so nothing is left unset outside Obsidian.
const defined = new Set(defining.map((l) => l.trim().split(':')[0].slice(2)));
for (const [file, text] of files) {
  const missing = [...new Set(used(text).filter((n) => n.startsWith('forma-') && !defined.has(n)))];
  assert.deepEqual(missing, [], `${file} uses --forma-* names with no default in styles.css: ${missing.join(', ')}`);
}

// Dark fallbacks only restate names that have a light one.
assert.ok(css.includes('prefers-color-scheme: dark'), 'the dark fallbacks are in styles.css');
const dark = css.slice(css.indexOf('prefers-color-scheme: dark'));
for (const m of dark.matchAll(/^\s*--(forma-[a-z0-9-]+):/gm)) assert.ok(defined.has(m[1]), `${m[1]} has a light default`);

console.log('theme variables ok');
