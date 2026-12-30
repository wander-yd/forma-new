// The page inside Forma's own app (docs/design/standalone-app.md, step A1, a trial): the same page as the web version
// (web/shell.ts) in the app's own window (web/desk/: a file list and tabs), with the app's files, folder and way of closing.

import { DeskApp } from '../web/desk/desk';
import { type Invoke, webPages } from './files';
import { keepsBrowserMenu } from './menu';
import { AppPlaces, type Listen } from './places';

const { core, event } = (window as unknown as { __TAURI__: { core: { invoke: Invoke }; event: { listen: Listen } } }).__TAURI__;
const invoke: Invoke = (command, args, options) => core.invoke(command, args, options);

const app = new DeskApp(document.getElementById('app')!, {
  places: new AppPlaces(invoke, (name, on) => event.listen(name, on)),
  about: 'This is a trial of Forma as an app of its own. Use it on a copy of your notes only. Nothing of them is sent anywhere. When you paste a web address, its site is asked for the title.',
  fetchPage: webPages(invoke),
  sinceStart: async () => (await invoke('since_start')) as number,
});

// The window waits with closing until everything is written (and closes without that after a while: app/shell/src/main.rs).
void event.listen('closing', () => { void app.settled().catch(() => {}).then(() => invoke('close')); });
window.addEventListener('contextmenu', (e) => {
  if (!keepsBrowserMenu(e.target instanceof Element ? e.target : null, window.getSelection())) e.preventDefault();
}, true); // (first of all: the bars and the PDF reader keep the press to themselves)
void app.start();
