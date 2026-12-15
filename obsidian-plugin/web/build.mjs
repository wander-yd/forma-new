// Builds the web version into build/web/ (not committed): index.html, web.js, web.css and the plugin's styles.css.
// Run from obsidian-plugin/: `node web/build.mjs`. The page is published by .github/workflows/pages.yml.
import esbuild from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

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
for (const [from, to] of [['web/index.html', 'index.html'], ['web/web.css', 'web.css'], ['styles.css', 'styles.css']]) copyFileSync(from, `${out}/${to}`);
// GitHub Pages runs Jekyll over a folder unless it finds this file; the page needs nothing from it.
writeFileSync(`${out}/.nojekyll`, '');
console.log(`Web version ${version} built in ${out}/`);
