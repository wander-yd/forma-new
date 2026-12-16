// The web version's entry (docs/design/web-shell.md): makes the page's app and starts it.

import { WebApp } from './shell';

const app = new WebApp(document.getElementById('app')!);
void app.start();
