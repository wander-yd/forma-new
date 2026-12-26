// Builds the page of Forma's own app into build/app-page/ (not committed): the web version's page (web/) with app/main.ts
// in place of web/main.ts. Run from obsidian-plugin/: `node app/build.mjs`; app/shell/tauri.conf.json runs it for the app.
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { copyPdfJs } from '../web/pdf-files.mjs';

const out = 'build/app-page';
const version = JSON.parse(readFileSync('manifest.json', 'utf8')).version;
rmSync(out, { recursive: true, force: true }); // (everything in there goes into the app)
mkdirSync(out, { recursive: true });
await esbuild.build({
  entryPoints: ['app/main.ts'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  outfile: `${out}/app.js`,
  define: { FORMA_WEB_VERSION: JSON.stringify(version) },
  logLevel: 'info',
});
for (const [from, to] of [['node_modules/pele/dist/pele.global.js', 'diagrams.js'], ['web/web.css', 'web.css'], ['styles.css', 'styles.css']]) copyFileSync(from, `${out}/${to}`);
copyPdfJs(out);
const page = readFileSync('web/index.html', 'utf8').replace('<title>Forma (web trial)</title>', '<title>Forma Trial</title>').replace('src="web.js"', 'src="app.js"');
if (!page.includes('Forma Trial') || !page.includes('app.js')) throw new Error('web/index.html is not as app/build.mjs knows it');
writeFileSync(`${out}/index.html`, page);
console.log(`The app's page ${version} built in ${out}/`);
