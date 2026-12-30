# Forma's own app (Windows, trial)

Design: [docs/design/standalone-app.md](../../docs/design/standalone-app.md), sections 14 to 16. The page is the web version's (`../web/`), in the app's own window (`../web/desk/`: the file list, files renamed, moved, copied, deleted and dropped in, tabs, Quick switch, commands, keys); only what a program on the computer can do is here. `smoke/web.mjs` drives that window in a browser.

| Where | What |
|---|---|
| `main.ts`, `files.ts`, `places.ts` | The page's side: the files and the folder, asked of the Rust side |
| `menu.ts` | Where the browser's own right-click menu stays (text), and where not (it has Refresh) |
| `files/` | Rust, no window: one folder (`folder.rs`), the recycle bin (`bin.rs`), the clipboard (`clip.rs`), the title of a web page (`web.rs`), turns at a file with the plugin (`turns.rs`) |
| `shell/` | Rust and Tauri 2: the window, the folder picker, what changed, closing |
| `build.mjs` | Builds the page into `../build/app-page/` |

`files/src/turns.rs` and `../src/obsidian/turns.ts` must follow the same rules to the letter ([file-sync.md](../../docs/design/file-sync.md) section 12). Change one only with the other.

Run from `obsidian-plugin/`:

| Task | Command |
|---|---|
| Rust tests | `(cd app && cargo test -p forma-files)` |
| The plugin and the app take turns | `(cd app && cargo build -p forma-files --example count) && node smoke/winapp-turns.mjs` |
| Installer (on Windows) | `npm ci --prefix app`, then `cd app/shell` and `../node_modules/.bin/tauri build` |
| The installed app, tried by a real keyboard (on Windows) | `node smoke/winapp.mjs "<forma-app.exe>" <folder for pictures>` |

The workflow "Windows app (trial)" does all of it on every push that touches this folder or `web/`, and keeps the installer with its run. Nothing is released. The one built last on `main` is also at https://wander-yd.github.io/forma-new/windows/Forma-Trial-Setup.exe (no sign-in; `.sha256`, and `.txt` with its commit, beside it; a change in `src/` alone builds no new one, so run the workflow by hand then), put there by `pages.yml`.
