// How the web version and the friend's page draw Mermaid (docs/design/flowchart.md, M6): Obsidian brings its own Pele, a
// browser does not, so it is a file of the page (diagrams.js: the package's own build, put there by build.mjs), fetched
// the first time a diagram is seen. The same version as the plugin is tested with (package.json).

import type { DiagramEngine, DiagramLoader } from '../src/note/diagram';

/** Where the package puts its drawer for a plain script tag (it makes `window.pele`). */
export const DRAWER_FILE = 'node_modules/pele/dist/pele.global.js';
/** Sizes kept on a device are per drawer. */
export const DRAWER_STAMP = 'pele-1.13.0';

type Pele = Pick<DiagramEngine, 'render' | 'parse'>;

export const scriptDiagrams = (src: string, doc: Document = document): DiagramLoader => () => new Promise((done, failed) => {
  const script = doc.createElement('script');
  script.src = src;
  script.onload = () => {
    const pele = (doc.defaultView as unknown as { pele?: Pele } | null)?.pele;
    if (!pele) { failed(new Error(`${src} has no drawer`)); return; }
    done({ render: (code, options) => pele.render(code, options), parse: pele.parse && ((code) => pele.parse!(code)), stamp: DRAWER_STAMP });
  };
  script.onerror = () => { script.remove(); failed(new Error(`${src} did not load`)); };
  doc.head.appendChild(script);
});
