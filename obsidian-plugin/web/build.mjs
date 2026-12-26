// Builds the web version into build/web/ (not committed): index.html, web.js, web.css and the plugin's styles.css.
// Run from obsidian-plugin/: `node web/build.mjs`. The page is published by .github/workflows/pages.yml.
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { copyPdfJs } from './pdf-files.mjs';

const out = 'build/web';
const version = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
mkdirSync(out, { recursive: true });
await esbuild.build({
  entryPoints: ['web/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  outfile: `${out}/web.js`,
  define: { FORMA_WEB_VERSION: JSON.stringify(version) },
  logLevel: 'info',
});
// (diagrams.js: the diagram drawer, fetched when a diagram is first seen: web/diagrams.ts.)
for (const [from, to] of [['node_modules/pele/dist/pele.global.js', 'diagrams.js'], ['web/index.html', 'index.html'], ['web/web.css', 'web.css'], ['styles.css', 'styles.css']]) copyFileSync(from, `${out}/${to}`);
// (pdfjs/: fetched when a page of a PDF is first shown: web/pdfjs.ts.)
copyPdfJs(out);
// GitHub Pages runs Jekyll over a folder unless it finds this file; the page needs nothing from it.
writeFileSync(`${out}/.nojekyll`, '');
console.log(`Web version ${version} built in ${out}/`);
