// Module boundaries: which layer may import which. Reads the sources, runs nothing. Run with `npm test`.
// Covers what exists now: core/, space/, cards/, ui/, note/syntax/ and the Obsidian whitelist. The mapview modules
// not importing each other is checked in mapview/mapview.test.ts; space/viewport.test.ts owns "only the viewport
// writes tx/ty/scale"; note/syntax/syntax.test.ts owns "no [[ or <!-- regex outside note/syntax/".
// space/gestures.test.ts owns "only the gestures pan and pinch the map" and what the gestures may not use (R7d).
// space/render.test.ts owns what drawing may not do and what the view may not draw (R7e). space/objects/objects.test.ts
// owns the space object rules (R8): kinds registered once by field, and no kind named in the drawing or the gestures.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix } from 'node:path';

assert.ok(existsSync(join('src', 'space', 'viewport.ts')), 'run from obsidian-plugin/');

const sources = (dir: string): string[] => readdirSync(dir).filter((f) => f !== 'node_modules').flatMap((f) => {
  const p = `${dir}/${f}`;
  if (statSync(p).isDirectory()) return sources(p);
  return f.endsWith('.ts') && !f.endsWith('.test.ts') ? [p] : [];
});
const all = sources('src');
assert.ok(all.length > 100, 'the sources were found');

interface Dep { spec: string; typeOnly: boolean }
// A `/*` only opens a comment after whitespace or punctuation, never inside a string like 'a/**/*.ts'.
const comments = (t: string): string => t.replace(/(^|[\s;{}(),])\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
/** Every import / export-from / import() / require() of a file. A type-only import (`import type`, or all names `type x`) is erased at run time. */
const deps = (file: string): Dep[] => parse(readFileSync(file, 'utf8'));
function parse(source: string): Dep[] {
  const text = comments(source);
  const out: Dep[] = [];
  const re = /^(?:import|export)(\s+type\b)?([^'"]*?)from\s*['"]([^'"]+)['"]|^import\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)(\.)?|require\(\s*['"]([^'"]+)['"]/gm;
  for (const m of text.matchAll(re)) {
    const names = m[2] ?? '';
    const inline = /^\s*\{[^}]*\}\s*$/.test(names) && names.replace(/[{}]/g, '').split(',').map((s) => s.trim()).filter(Boolean).every((s) => s.startsWith('type '));
    // `import('x').Name` is a type; `await import('x')` is a run-time import.
    out.push({ spec: m[3] ?? m[4] ?? m[5] ?? m[7], typeOnly: !!m[1] || inline || (m[5] !== undefined && !!m[6]) });
  }
  return out;
}
/** The src file an import points at ('obsidian' and other packages stay as they are). */
const target = (file: string, spec: string): string => spec.startsWith('.') ? posix.join(posix.dirname(file), spec) : spec;
const inDir = (path: string, dir: string): boolean => path === dir || path.startsWith(`${dir}/`);
const under = (dir: string): string[] => all.filter((f) => inDir(f, `src/${dir}`));

// The checker itself: it must see what it should (a rule that matches nothing proves nothing).
{
  assert.ok(deps('src/space/links.ts').some((d) => d.spec === '../vault/linkfiles' && d.typeOnly), 'a type import is seen as one');
  assert.ok(deps('src/obsidian/clipboard-dump.ts').some((d) => d.spec === 'obsidian' && !d.typeOnly), 'a value import is seen as one');
  assert.ok(deps('src/space/editing.ts').some((d) => d.spec === './viewport'), 'a relative import is seen');
  const specs = (src: string): string => parse(src).map((d) => `${d.spec}${d.typeOnly ? ':type' : ''}`).join(' ');
  assert.equal(specs("import typeUtil from 'obsidian';"), 'obsidian', 'a default import called typeUtil is a run-time import');
  assert.equal(specs("import type { A } from 'obsidian';"), 'obsidian:type');
  assert.equal(specs("import { type A, type B } from 'obsidian';"), 'obsidian:type');
  assert.equal(specs("import { type A, B } from 'obsidian';"), 'obsidian');
  assert.equal(specs("let a: import('obsidian').App; const m = await import('../view');"), 'obsidian:type ../view');
  assert.equal(specs("const g = 'src/**/*.ts';\nimport { x } from '../view';\n/* import { y } from 'obsidian'; */"), '../view', 'a glob in a string does not hide an import; a comment does');
}

interface Rule {
  /** Folder under src/ the rule is about. */
  dir: string;
  /** Run-time imports of the 'obsidian' package are not allowed (type imports are). */
  noObsidian?: boolean;
  /** Paths under src/ (a folder, or a file with its .ts) these files may not import at all, not even as a type. */
  forbid: string[];
  /** The same, but only for a run-time import. */
  forbidValue?: string[];
  /** If set, the only paths (folders or files, without .ts) these files may import. */
  only?: string[];
  /** Exact import targets exempt from the rule, per file, with why. */
  allow?: Record<string, { to: string; why: string }>;
}
const rules: Rule[] = [
  // The engine: plain TypeScript, imports nothing of the app.
  { dir: 'core', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'viewhost.ts', 'mapview', 'space', 'cards', 'ui', 'note', 'board', 'sprint', 'planner', 'attach', 'obsidian'] },
  // The shared space: no Obsidian package at run time, nor the src/obsidian glue; not the view shell, the boards or Sprint views
  // or the map modules. It talks to the view through surfaces (type imports of the glue are fine).
  { dir: 'space', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'cards', 'board/branchview.ts', 'sprint/view.ts', 'planner', 'mapview'], forbidValue: ['obsidian'] },
  // Cards: drawing only; they never reach into the space, the view, the map modules or the Obsidian glue, nor the Board and Sprint tabs.
  { dir: 'cards', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'viewhost.ts', 'mapview', 'space', 'ui', 'obsidian', 'planner', 'board/branchview.ts', 'sprint/view.ts'] },
  // Shared UI helpers: no space, no cards, no view.
  { dir: 'ui', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'viewhost.ts', 'mapview', 'space', 'cards', 'board', 'sprint', 'planner', 'obsidian'] },
  // The vault side of links, pictures and attachments (S4): talks to the app only through the platform (core/platform.ts).
  { dir: 'vault', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'viewhost.ts', 'mapview', 'space', 'cards', 'ui', 'board', 'sprint', 'planner', 'obsidian'] },
  // The map screen (S5): the whole map with no Obsidian in it. It reaches the app only through its ScreenShell (src/view.ts
  // fills that in for Obsidian), so it imports neither the Obsidian glue nor the view.
  { dir: 'mapscreen.ts', noObsidian: true, forbid: ['view.ts', 'obsidian'] },
  // The parts of the map screen (refactor step 9): each sees the screen and the other parts only through ScreenParts
  // (src/screen/parts.ts), never the screen itself.
  { dir: 'screen', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'obsidian'] },
  // The map modules get what they need from their host: they know neither the screen nor its parts.
  { dir: 'mapview', forbid: ['view.ts', 'mapscreen.ts', 'screen'] },
  // The one grammar of links and cell marks: imports only itself and the two small helpers that know the cell marks' sizes.
  { dir: 'note/syntax', noObsidian: true, forbid: ['obsidian'], only: ['note/syntax', 'note/fill', 'note/tablesize'] },
  // The copy of a space that is shared (docs/design/share-link.md): made from the map alone, on the page or off it. It
  // cannot reach the vault, the view or a file being saved; which file a link means is handed to it.
  { dir: 'share', noObsidian: true, forbid: ['view.ts', 'mapscreen.ts', 'screen', 'viewhost.ts', 'mapview', 'space', 'cards', 'ui', 'obsidian', 'store', 'vault', 'joined.ts'] },
  // The changes of a space that is edited together (docs/design/edit-together.md): they are worked out from the map alone.
  // Of the code that saves it sees only the snapshots.
  { dir: 'together', noObsidian: true, forbid: [], only: ['together', 'share/copy', 'xmind', 'connectors', 'note/model', 'store/snapshot'] },
  // Excel and CSV files (docs/design/tables-and-excel.md §10): read from their bytes alone, unzipped within the books'
  // limits, and never written.
  { dir: 'sheet', noObsidian: true, forbid: [], only: ['sheet', 'books/zip', 'core/days'] },
  // Books (docs/design/read-books.md): taken apart and cleaned from their bytes alone, for the plugin, the web version and an app of
  // our own alike.
  // (The reader also takes the wheel rule of the PDF reader, which only calculates; days are counted in core/ only.)
  { dir: 'books', noObsidian: true, forbid: [], only: ['books', 'attach/imagesize', 'ui/readlayout', 'core/days', 'note/fill'] },
  // Word files (docs/design/read-books.md §4): drawn from their bytes alone, unzipped and picture-checked as books are.
  { dir: 'word', noObsidian: true, forbid: [], only: ['word', 'books/zip', 'books/markup', 'books/picture', 'books/find', 'books/book.samples', 'core/platform'] },
  // Events of Google Calendar (docs/design/google-calendar.md): never in a map, a day file or a shared copy, so it knows none
  // of them; days are counted in core/ only.
  { dir: 'calendar', noObsidian: true, forbid: [], only: ['calendar', 'core/days', 'core/platform'] },
  // The owner's side of sharing: no Obsidian at run time, and not the view.
  { dir: 'sharing', noObsidian: true, forbid: ['view.ts', 'obsidian'] },
  // A Pitch: a map screen of its own over the window; the app starts it (ScreenShell.pitch).
  { dir: 'pitch', noObsidian: true, forbid: ['view.ts', 'obsidian'] },
  // The joined read of the master map (LV4a, docs/design/master-behind-doors.md §5) is never saved: the code that saves
  // maps does not even see it (src/joined.ts also makes it throw when it is turned into text).
  { dir: 'store', forbid: ['joined.ts'] },
  { dir: 'forma.ts', forbid: ['joined.ts'] },
  { dir: 'xmind.ts', forbid: ['joined.ts'] },
];
const hits = (to: string, path: string): boolean => to === `src/${path.replace(/\.ts$/, '')}` || inDir(to, `src/${path}`);
for (const rule of rules) {
  const files = under(rule.dir);
  assert.ok(files.length > 0, `src/${rule.dir} has files (the rule would check nothing)`);
  for (const f of files) {
    for (const d of deps(f)) {
      const to = target(f, d.spec);
      if (rule.noObsidian && d.spec === 'obsidian') assert.ok(d.typeOnly, `${f} imports Obsidian at run time: use \`import type\`, or move the Obsidian part behind a surface`);
      if (!d.spec.startsWith('.')) continue;
      if (rule.allow?.[f]?.to === to) continue;
      for (const bad of rule.forbid) assert.ok(!hits(to, bad), `${f} imports "${d.spec}": src/${rule.dir} may not depend on ${bad}`);
      for (const bad of rule.forbidValue ?? []) assert.ok(d.typeOnly || !hits(to, bad), `${f} imports "${d.spec}" at run time: src/${rule.dir} may not`);
      if (rule.only) assert.ok(rule.only.some((ok) => hits(to, ok)), `${f} imports "${d.spec}": src/${rule.dir} may only import ${rule.only.join(', ')}`);
    }
  }
}
// No file under src/ may reach into a test file or into smoke/ (the bundle would carry it).
for (const f of all) for (const d of deps(f)) assert.ok(!/\.test$|\/smoke\//.test(d.spec), `${f} imports ${d.spec}`);

// A part of the map screen makes no other part: the screen makes them all, and a part finds another through ScreenParts.
for (const f of under('screen')) for (const d of deps(f)) {
  const to = target(f, d.spec);
  if (f !== 'src/screen/parts.ts' && inDir(to, 'src/screen')) assert.ok(d.typeOnly && ['src/screen/parts', 'src/screen/shell'].includes(to), `${f} imports ${d.spec}: a part of the screen reaches another through ScreenParts (src/screen/parts.ts)`);
}

// ---------------------------------------------------------------- one attachment module (refactor step 3)

// What an attachment shows, how big, and its missing look are answered in src/attach/ only (shown.ts, size.ts, draw.ts,
// markup.ts), so that a Node, a note, a board and the space cannot drift apart again.
for (const f of all.filter((x) => !inDir(x, 'src/attach'))) {
  const text = comments(readFileSync(f, 'utf8'));
  assert.ok(!/['"`]Missing: |['"`]Cannot show: /.test(text), `${f} writes the words of a missing attachment: use attach/shown.ts missingText or attach/draw.ts`);
  assert.ok(!/\bnew Image\(/.test(text) || f === 'src/pictureclip.ts', `${f} loads a picture to read its size: use attach/draw.ts SizeReader`);
  assert.ok(!/\bcard(?:Icon|Detail)\b/.test(text), `${f} decides how a file card looks: ask attach/shown.ts shownAs`);
}
// PDF.js is called in one file: which version it is, how many PDFs are open and how much memory they take is its business.
for (const f of all.filter((x) => x !== 'src/attach/pdfpages.ts')) assert.ok(!/\bgetDocument\(/.test(comments(readFileSync(f, 'utf8'))) || f === 'src/core/platform.ts', `${f} opens a PDF: ask attach/pdfpages.ts`);

// A book is a stranger's web page: nothing of it is ever read as a page, or put in one as text that becomes elements. What is
// drawn is made element by element (books/draw.ts) from the lists in books/clean.ts, and nothing is asked of the web.
for (const f of under('books')) {
  const m = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|setHTMLUnsafe|DOMParser|srcdoc|createElementNS|fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|eval\(|new Function|import\()/.exec(comments(readFileSync(f, 'utf8')));
  assert.ok(!m || f.endsWith('.samples.ts'), `${f} uses ${m?.[0]}: a book could run code or reach the web through it`);
}

// A Word file is a stranger's too: what docx-preview draws is copied element by element (word/draw.ts, by word/safe.ts). Text
// never becomes elements, and nothing is asked of the web. (missing.ts reads the file's XML with the browser's XML parser.)
for (const f of under('word')) {
  const m = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|setHTMLUnsafe|srcdoc|fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|eval\(|new Function|import\(|renderAsync)/.exec(comments(readFileSync(f, 'utf8')));
  assert.ok(!m || f.endsWith('.samples.ts'), `${f} uses ${m?.[0]}: a Word file could run code or reach the web through it`);
}

// ---------------------------------------------------------------- one writer of the shown .md files (EM2)

// An .md that a map shows is written in src/store/mdfile.ts only (over what it read, and read back), and what is unfolded
// from it in memory never gets into a file: only src/dockey.ts knows how that field is called.
for (const f of all) {
  const text = comments(readFileSync(f, 'utf8'));
  assert.ok(!/\.process\??\.?\(/.test(text) || ['src/store/mdfile.ts', 'src/obsidian/files.ts'].includes(f), `${f} changes a file with process(): an .md that a map shows is written by store/mdfile.ts`);
  assert.ok(!text.includes('formaDocOpen') || f === 'src/dockey.ts', `${f} names formaDocOpen: use dockey.ts openOf`);
}

// ---------------------------------------------------------------- the parts of saving a map file (store/filesaver.ts)

// FileSaver has the queue and makes its parts; each part has one subject and sees the rest only through SaverParts
// (store/saverparts.ts). Only SavedFile writes the bytes of an open map (and the conflict copies beside it).
const SAVER_PARTS = ['src/store/savedfile.ts', 'src/store/docsaver.ts', 'src/store/filetitle.ts', 'src/store/incoming.ts'];
for (const f of [...SAVER_PARTS, 'src/store/filesaver.ts']) assert.ok(all.includes(f), `${f} exists (the rule would check nothing)`);
for (const f of SAVER_PARTS) for (const d of deps(f)) {
  const to = `${target(f, d.spec)}.ts`;
  assert.ok(to !== 'src/store/filesaver.ts', `${f} imports ${d.spec}: a part of FileSaver sees it through SaverParts (src/store/saverparts.ts)`);
  if (SAVER_PARTS.includes(to)) assert.ok(d.typeOnly && to === 'src/store/savedfile.ts', `${f} imports ${d.spec}: a part of FileSaver reaches another through SaverParts (src/store/saverparts.ts)`);
}
for (const f of ['src/store/mapstore.ts', 'src/store/registry.ts', 'src/store/filesaver.ts', ...SAVER_PARTS.slice(1)]) {
  assert.ok(!/\.writeBytes\??\.?\(/.test(comments(readFileSync(f, 'utf8'))), `${f} writes a file itself: an open map is written by store/savedfile.ts`);
}

// ---------------------------------------------------------------- one place that counts days (planner A1)

// Days are counted in src/core/days.ts only: four copies once did, some in UTC and some in local time.
for (const f of all.filter((x) => x !== 'src/core/days.ts')) {
  const text = comments(readFileSync(f, 'utf8'));
  // (planner/clock.ts turns the moment now into the Daywheel's day, which starts at 06:00.)
  assert.ok(!/\b(?:Date\.UTC|[gs]etUTC\w+|setDate|getDay)\(/.test(text) && (!/getDate\(\) *[-+]/.test(text) || f === 'src/planner/clock.ts'), `${f} counts days with Date: use core/days.ts`);
}

// ---------------------------------------------------------------- the calculation files
// Files that only calculate (the data, the task rules, the Markdown and the layout): no page, no Obsidian at run time,
// and they import only each other (a type import is exempt; core/ is allowed). The test finds them itself: a file
// counts when it does not touch the page, does not import Obsidian at run time, and every run-time import of it is
// another such file (or core/). The result is kept in calc-files.json, like test-floor.json: a file that starts to touch
// the page (or to import a screen file) drops out of the computed set, so the list no longer matches and this fails;
// move that part to a screen file, or regenerate on purpose with `UPDATE_CALC=1 npm test`. A new file that only
// calculates also shows up as a difference: regenerate to put it on the list. A calculation file in board/ does not
// know Sprint (the Sprint rules read the board's, never the other way round; the one field they share is
// src/sprintboxkey.ts).
const PAGE = /\b(?:document|window|HTMLElement|HTMLInputElement|SVGElement|createElement|createElementNS|createEl|createDiv|createSpan|addEventListener|ownerDocument|innerHTML|appendChild|setIcon|requestAnimationFrame|localStorage|navigator|getComputedStyle|DOMParser|Notice|Platform|indexedDB)\b/;
const resolve = (f: string, spec: string): string => { const t = target(f, spec); return all.includes(`${t}.ts`) ? `${t}.ts` : all.includes(`${t}/index.ts`) ? `${t}/index.ts` : t; };
const runtimeDeps = (f: string): string[] => deps(f).filter((d) => d.spec.startsWith('.') && !d.typeOnly).map((d) => resolve(f, d.spec));
/** The files that only calculate, found from the sources (never the engine in core/, which is allowed anyway). */
function computeCalc(): string[] {
  const touchesPage = (f: string): boolean => {
    const text = comments(readFileSync(f, 'utf8')).replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''"); // words in a string are not the page
    return PAGE.test(text);
  };
  let set = all.filter((f) => !inDir(f, 'src/core') && !touchesPage(f) && !deps(f).some((d) => d.spec === 'obsidian' && !d.typeOnly));
  // Drop files that import a run-time file outside the set, until nothing changes.
  for (let changed = true; changed;) {
    const next = set.filter((f) => runtimeDeps(f).every((to) => inDir(to, 'src/core') || set.includes(to)));
    changed = next.length !== set.length;
    set = next;
  }
  return set.sort();
}
const CALC = computeCalc();
{
  const listFile = 'calc-files.json';
  assert.ok(!(process.env.UPDATE_CALC && process.env.CI), 'UPDATE_CALC is for regenerating the list by hand, not for CI');
  if (process.env.UPDATE_CALC) writeFileSync(listFile, `${JSON.stringify({ files: CALC }, null, 2)}\n`);
  const saved: string[] = (JSON.parse(readFileSync(listFile, 'utf8')) as { files: string[] }).files;
  const added = CALC.filter((f) => !saved.includes(f));
  const gone = saved.filter((f) => !CALC.includes(f));
  const how = 'if that is on purpose, regenerate the list with `UPDATE_CALC=1 npm test` (from obsidian-plugin/)';
  for (const f of gone) {
    assert.ok(all.includes(f), `${f} is on calc-files.json but is gone: ${how}`);
    const text = comments(readFileSync(f, 'utf8')).replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");
    assert.ok(!PAGE.test(text), `${f} is a calculation file but uses the page (${PAGE.exec(text)?.[0]}): move that part to a screen file`);
    for (const d of deps(f)) assert.ok(d.spec !== 'obsidian' || d.typeOnly, `${f} imports Obsidian at run time`);
    for (const to of runtimeDeps(f)) assert.ok(inDir(to, 'src/core') || CALC.includes(to), `${f} imports ${to}, which is not a calculation file (core/ is allowed)`);
  }
  assert.deepEqual(gone, [], `these files are no longer calculation files: ${gone.join(', ')}; ${how}`);
  assert.deepEqual(added, [], `these files only calculate but are not on calc-files.json: ${added.join(', ')}; ${how}`);
  // Board calculations do not know Sprint.
  for (const f of CALC.filter((x) => x.startsWith('src/board/'))) for (const to of runtimeDeps(f)) assert.ok(!inDir(to, 'src/sprint'), `${f} imports ${to}: board calculations do not know Sprint`);
  // The anchor: files that must stay calculation files. Regenerating the list cannot drop them (a page use in one of
  // them is a real violation, not a list change): move that part to a screen file instead.
  for (const known of ['src/board/model.ts', 'src/board/projection.ts', 'src/sprint/model.ts', 'src/sprint/master.ts', 'src/edit.ts', 'src/forma.ts', 'src/xmind.ts', 'src/note/parse.ts', 'src/note/write.ts', 'src/note/model.ts', 'src/placement.ts', 'src/store/mapstore.ts', 'src/store/filesaver.ts', 'src/store/registry.ts', 'src/store/merge.ts', 'src/store/saves.ts', 'src/store/fold.ts', 'src/store/mdfile.ts', 'src/store/mapdocs.ts', 'src/joined.ts', 'src/doorkey.ts']) assert.ok(CALC.includes(known), `${known} must stay a calculation file (no page, no Obsidian at run time, imports only calculation files)`);
  // A board file that is not a calculation file may use Sprint only if it is a screen: a new one that imports Sprint
  // is a calculation file (and so under its rules) or is named here.
  for (const f of under('board')) {
    if (CALC.includes(f)) continue;
    for (const d of deps(f)) assert.ok(!d.spec.startsWith('.') || !inDir(resolve(f, d.spec), 'src/sprint'), `${f} imports Sprint and is not a calculation file: board code does not know Sprint, or name it here`);
  }
  assert.equal(new Set(CALC).size, CALC.length);
}

// ---------------------------------------------------------------- the Obsidian whitelist
// The files that import 'obsidian' at run time. A new file is not allowed to; the list may only shrink: when a file
// stops importing it, delete its line here (this test fails until you do), and never add one.
const OBSIDIAN_RUNTIME = [
  'src/obsidian/capture.ts',
  'src/obsidian/capturepanel.ts',
  'src/obsidian/clipboard-dump.ts',
  'src/obsidian/daywheel.ts',
  'src/obsidian/files.ts',
  'src/planner/settings.ts',
  'src/view.ts',
].sort();
{
  const now = all.filter((f) => deps(f).some((d) => d.spec === 'obsidian' && !d.typeOnly)).sort();
  const added = now.filter((f) => !OBSIDIAN_RUNTIME.includes(f));
  const gone = OBSIDIAN_RUNTIME.filter((f) => !now.includes(f));
  assert.deepEqual(added, [], `these files import Obsidian at run time but are not on the whitelist (use \`import type\` and a surface): ${added.join(', ')}`);
  assert.deepEqual(gone, [], `these files no longer import Obsidian at run time: delete them from OBSIDIAN_RUNTIME in src/boundaries.test.ts: ${gone.join(', ')}`);
}

// ---------------------------------------------------------------- the web version (web/, docs/design/web-shell.md)
// A second shell around the same map screen. The plugin must not carry it, and it must not need Obsidian: nothing in src/
// imports web/, and web/ imports no Obsidian at run time, none of the whitelisted files above (the ones that do), and
// nothing from a test or smoke/.
{
  const webFiles = sources('web');
  assert.ok(webFiles.length >= 6, 'the web sources were found (the rule would check nothing)');
  for (const f of all) for (const d of deps(f)) assert.ok(!/^web(\/|$)/.test(target(f, d.spec)), `${f} imports ${d.spec}: the plugin does not include the web version`);
  for (const f of webFiles) {
    for (const d of deps(f)) {
      assert.ok(d.spec !== 'obsidian' || d.typeOnly, `${f} imports Obsidian at run time: the web version has no Obsidian`);
      assert.ok(!/\.test$|\/smoke\//.test(d.spec), `${f} imports ${d.spec}`);
      if (!d.spec.startsWith('.')) continue;
      const to = resolve(f, d.spec);
      assert.ok(!d.typeOnly ? !OBSIDIAN_RUNTIME.includes(to) : true, `${f} imports ${to}, which imports Obsidian at run time`);
    }
  }
}

// ---------------------------------------------------------------- Forma's own app (app/, docs/design/standalone-app.md)
// The web version's page with other files. It may not grow a map, a saver or a vault of its own: only its few files here, and
// nothing in src/ or web/ knows of it. That the disk is reached by the Rust side alone is said in app/files.ts.
{
  const app = sources('app');
  assert.deepEqual(app.sort(), ['app/files.ts', 'app/main.ts', 'app/menu.ts', 'app/places.ts'], 'the app is a shell: what it needs more belongs in web/ or src/, unless only an app can do it');
  for (const f of [...all, ...sources('web')]) for (const d of deps(f)) assert.ok(!inDir(resolve(f, d.spec), 'app'), `${f} imports ${d.spec}: nothing but the app knows the app`);
  for (const f of app) for (const d of deps(f)) {
    assert.ok(d.spec !== 'obsidian', `${f} imports Obsidian`);
    const to = resolve(f, d.spec);
    assert.ok(inDir(to, 'app') || inDir(to, 'web') || (d.typeOnly && to === 'src/core/files'), `${f} imports ${d.spec}: the app is made of the web version's page`);
  }
}

// ---------------------------------------------------------------- the share server (share-server/, docs/design/share-link.md §9.3)
// It runs at Cloudflare and knows nothing of maps: of src/ it has only what both sides say to each other and the hash of the
// token. The plugin does not carry it. The friend's page reads a share and must not carry the code that sends one.
{
  const server = sources('share-server');
  assert.ok(server.includes('share-server/server.ts'), 'the server was found (the rule would check nothing)');
  for (const f of all) for (const d of deps(f)) assert.ok(!/^share-server(\/|$)/.test(target(f, d.spec)), `${f} imports ${d.spec}: the plugin does not include the share server`);
  for (const f of server) for (const d of deps(f)) if (d.spec.startsWith('.')) {
    const to = target(f, d.spec);
    assert.ok(inDir(to, 'share-server') || ['src/share/wire', 'src/share/seal'].includes(to), `${f} imports ${d.spec}: the share server knows only share/wire.ts and share/seal.ts`);
  }
  // Only one thing in the plugin sends: src/sharing/desk.ts, from a press.
  const senders = all.filter((f) => !f.endsWith('.test.ts') && deps(f).some((d) => !d.typeOnly && target(f, d.spec) === 'src/share/send'));
  assert.deepEqual(senders, ['src/sharing/desk.ts'], 'who can send a space');
  const page = sources('web').filter((f) => inDir(f, 'web/share'));
  assert.ok(page.includes('web/share/page.ts'), 'the friend\u2019s page was found');
  for (const f of ['src/share/receive.ts', 'src/share/seal.ts', 'src/share/wire.ts', ...page]) for (const d of deps(f)) assert.notEqual(target(f, d.spec), 'src/share/send', `${f} imports the code that sends: the friend's page would carry it`);
}

// ---------------------------------------------------------------- map files are written and removed only by store/ (X2)
// Saving goes through FileSaver, which looks at the disk before it writes (docs/design/file-sync.md); a module that
// writes or trashes a map file itself, or clears another file's undo, skips that. So outside src/store/ nobody calls
// `.writeBytes(`, `.trash(` or `.history.clear(`, except the files named here, each for a file that is not a map file
// (or a new one). Moving a branch to its own file and back (mapview/doors.ts) asks store/doorfiles.ts instead.
{
  const OTHER_FILES: Record<string, string> = {
    'src/obsidian/files.ts': 'the vault side of the Files interface: it is what store/ writes through',
    'src/forma.ts': 'convertToForma: a new .forma file beside the .xmind, never over one that is there',
    'src/attach/store.ts': 'pictures and files put beside the map: not a map file',
    'src/search/copies.ts': 'the search copies (.md files made from maps): not a map file',
  };
  const WRITES = /\.(?:writeBytes|trash)\s*\(|\.history\.clear\s*\(/;
  const outside = all.filter((f) => !inDir(f, 'src/store'));
  assert.ok(outside.length > 100 && under('store').length >= 5, 'the sources were found (the rule would check nothing)');
  for (const f of outside) {
    const m = WRITES.exec(comments(readFileSync(f, 'utf8')));
    if (m) assert.ok(f in OTHER_FILES, `${f} calls ${m[0].trim()}: map files are written, removed and have their undo cleared only in src/store/ (use store/doorfiles.ts, or MapStore.restartUndo), or name the file in OTHER_FILES with why`);
  }
  // The list may only shrink: a file that no longer does this comes off it.
  for (const f of Object.keys(OTHER_FILES)) assert.ok(WRITES.test(comments(readFileSync(f, 'utf8'))), `${f} no longer writes or trashes files: delete it from OTHER_FILES in src/boundaries.test.ts`);
}

// ---------------------------------------------------------------- one table of menu items (refactor step 8)

// The words of an item that more than one menu or bar has are written in menuitems.ts only, so the menus cannot drift apart.
// It looks at the usual ways a menu names an item (title, label, textButton, setTitle), not at every string.
{
  const table = readFileSync('src/menuitems.ts', 'utf8');
  const words = [...table.matchAll(/(?:item\(|title: )(?:on \? )?'([^']+)'(?: : '([^']+)')?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  assert.ok(words.includes('Cut') && words.includes('Multi-select') && words.includes('More') && words.length > 30, `the table was read (${words.length} words)`);
  const literal = new RegExp(`(?:\\b(?:title|label): |\\.title = |textButton\\(|setTitle\\()'(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})'`);
  for (const f of all.filter((x) => x !== 'src/menuitems.ts')) {
    const m = literal.exec(comments(readFileSync(f, 'utf8')));
    assert.ok(!m, `${f} writes a menu item's words again (${m?.[0]}): take the item from src/menuitems.ts`);
  }
}

console.log('module boundaries ok');
