// Forma's lint: the Obsidian plugin rules that find real problems, run in CI (npm run lint).
// Kept in lint/ with its own node_modules because the plugin's TypeScript 7 has no JavaScript API, and
// eslint-plugin-obsidianmd (through typescript-eslint) needs TypeScript 5. Run it from obsidian-plugin/.
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

// Rules that stay on. Each one finds a real problem for Forma's users; the rest of the recommended set is
// style or review-bot taste, and is off until someone decides it is worth the cost.
const ON = [
	'obsidianmd/prefer-active-doc', // document/window of the wrong (main) window in a pop-out
	'obsidianmd/prefer-instanceof', // `x instanceof HTMLElement` is false for a node of a pop-out window
	'obsidianmd/prefer-window-timers', // bare timers (note: `window` is the main window; use activeWindow where a view can sit in a pop-out)
	'obsidianmd/no-global-this',
	'obsidianmd/regex-lookbehind', // regex lookbehind breaks iOS before 16.4
	'obsidianmd/no-unsupported-api', // an Obsidian API newer than manifest.json minAppVersion
	'obsidianmd/no-misused-promises',
	'@typescript-eslint/no-floating-promises',
	'@typescript-eslint/no-unused-vars',
	'no-dupe-else-if', // a branch that can never run (it found the NBSP indent bug)
];

const recommended = obsidianmd.configs.recommended;
const allRules = new Set(recommended.flatMap((c) => Object.keys(c.rules ?? {})));
const off = Object.fromEntries([...allRules].filter((r) => !ON.includes(r)).map((r) => [r, 'off']));

export default defineConfig([
	globalIgnores(['node_modules', 'lint', 'build', 'main.js', 'smoke', 'esbuild.config.mjs', 'test-entry.mjs', 'web/build.mjs', 'web/pdf-files.mjs', 'web/share/build.mjs', 'app/*.mjs', 'share-server/*.mjs']),
	...recommended,
	{
		languageOptions: {
			parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname + '/..' },
		},
	},
	{ files: ['**/*.ts'], rules: { ...off, ...Object.fromEntries(ON.map((r) => [r, 'error'])) } },
	// Tests and their fake page stand in for a browser; they are not shipped.
	{ files: ['**/*.test.ts', 'src/planner/fakedom.ts', 'src/**/*.samples.ts'], rules: { 'obsidianmd/no-global-this': 'off', 'obsidianmd/prefer-active-doc': 'off', 'obsidianmd/prefer-instanceof': 'off', 'obsidianmd/prefer-window-timers': 'off', 'obsidianmd/regex-lookbehind': 'off' } },
	// The share server (share-server/) runs at Cloudflare and has no window at all.
	{ files: ['share-server/**/*.ts'], rules: { 'obsidianmd/prefer-active-doc': 'off', 'obsidianmd/prefer-window-timers': 'off', 'obsidianmd/no-global-this': 'off', 'obsidianmd/prefer-instanceof': 'off' } },
	// The web version (web/) and the page of Forma's own app (app/) are one page in one window: no pop-out windows, so the rules about them (activeDocument, window timers) mean nothing there.
	// The rules about real problems (promises, unused names, regex lookbehind on old iOS) stay on.
	{ files: ['web/**/*.ts', 'app/**/*.ts'], rules: { 'obsidianmd/prefer-active-doc': 'off', 'obsidianmd/prefer-window-timers': 'off', 'obsidianmd/no-global-this': 'off', 'obsidianmd/prefer-instanceof': 'off' } },
]);
