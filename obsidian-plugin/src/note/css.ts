// The styles of notes drawn with their formatting (src/note/html.ts, noterender.ts). They are injected as a <style>
// element by the renderer, not kept in styles.css: a note's size is measured from them, and a measurement taken while
// styles.css was missing or reloading (a theme or snippet change) came out wrong (a note as wide as the page, or with
// the browser's paragraph margins, so a box taller than its text).
//
// Nothing inside a foreignObject gets position, transform or opacity: WebKit draws such HTML in the wrong place
// (bug 23113). The text is 13 CSS px and the zoom is the SVG's, so Android's smallest font size never applies;
// text-size-adjust keeps Chrome on Android from enlarging text in the wide measuring box.

import { fillCss } from './fill';

/** The colours a diagram's drawing reads (Pele's variables), from the theme's own for diagrams (styles.css). */
export const PELE = [
  '--pele-bg: var(--forma-diagram-bg, #ffffff)', '--pele-fg: var(--forma-diagram-text, #222222)', '--pele-muted: var(--forma-diagram-muted, #5f6068)',
  '--pele-line: var(--forma-diagram-line, #222222)', '--pele-surface: var(--forma-diagram-surface, #eeeeee)', '--pele-surface-alt: var(--forma-diagram-surface-alt, #e4e4e8)',
  '--pele-border: var(--forma-diagram-border, #9a9ba3)', '--pele-accent: var(--forma-diagram-accent, #7b6cd9)', '--pele-font: sans-serif',
].map((v) => `${v};`).join(' ');

export const NOTE_CSS = `
.fn-measure { position: absolute; left: 0; top: 0; width: 4000px; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
.fn-measure .fn-note.fn-natural { display: inline-block; vertical-align: top; }
.fn-fo { overflow: hidden; pointer-events: none; }
.fn-note { display: flow-root; box-sizing: border-box; margin: 0; padding: 0; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; font-family: sans-serif; font-size: 13px; line-height: 1.4; color: var(--forma-text-normal, #222222); white-space: pre-wrap; overflow-wrap: anywhere; text-align: left; user-select: none; -webkit-user-select: none; }
.fn-note.fn-natural > .fn-p, .fn-note.fn-natural > .fn-h, .fn-note.fn-natural > .fn-li, .fn-note.fn-natural > .fn-code { max-width: 300px; }
.fn-note.fn-natural > .fn-tw:not(.fn-sized) { max-width: 600px; }
.fn-note .fn-p, .fn-note .fn-h { margin: 0; padding-top: 0; padding-bottom: 0; }
.fn-note { --fn-h1: #1b3f66; --fn-h2: #2a6aa8; --fn-h3: #4a8fd0; }
.theme-dark .fn-note { --fn-h1: #b0d0e8; --fn-h2: #68a4d8; --fn-h3: #307cc0; }
.fn-note .fn-h { font-weight: 600; line-height: 1.3; }
.fn-note h1.fn-h { font-size: 1.45em; color: var(--fn-h1); }
.fn-note h2.fn-h { font-size: 1.25em; color: var(--fn-h2); }
.fn-note h3.fn-h { font-size: 1.1em; color: var(--fn-h3); }
.fn-note h4.fn-h { font-size: 1em; font-style: italic; color: var(--fn-h3); }
.fn-note h5.fn-h { font-size: 1em; color: var(--fn-h2); }
.fn-note h6.fn-h { font-size: 1em; font-style: italic; color: var(--fn-h2); }
.fn-note .fn-li { display: flex; }
.fn-note .fn-mark { flex: none; min-width: 1.3em; padding-right: 0.35em; white-space: nowrap; }
.fn-note .fn-box { flex: none; box-sizing: border-box; width: 0.9em; height: 0.9em; margin: 0.25em 0.45em 0 0; border: 1px solid var(--forma-text-muted, #5f6068); border-radius: 2px; }
.fn-note .fn-box.fn-done { background: var(--forma-interactive-accent, #7b6cd9); border-color: var(--forma-interactive-accent, #7b6cd9); }
.fn-note .fn-box.fn-wip { background: linear-gradient(135deg, transparent 50%, var(--forma-interactive-accent, #7b6cd9) 50%); border-color: var(--forma-interactive-accent, #7b6cd9); }
.fn-note .fn-c { flex: 1 1 auto; min-width: 0; }
.fn-note .fn-tw { margin: 2px 0; }
.fn-note.fn-natural > .fn-pic:not(.fn-sized) { max-width: 300px; }
.fn-note .fn-pic { display: inline-block; vertical-align: top; max-width: 100%; margin: 0 6px 0 0; }
.fn-note .fn-img { display: block; height: auto; max-width: 100%; object-fit: fill; }
.fn-note .fn-crop { max-width: 100%; }
.fn-note .fn-pic.fn-sized, .fn-note .fn-pic.fn-sized .fn-img, .fn-note .fn-pic.fn-sized .fn-crop, .fn-note .fn-pic.fn-sized .fn-missing { max-width: none; }
.fn-note .fn-missing { box-sizing: border-box; display: flex; align-items: center; justify-content: center; max-width: 100%; min-height: 28px; padding: 2px 8px; border: 1px dashed var(--forma-text-faint, #9a9ba3); border-radius: 3px; background: var(--forma-background-secondary, #eeeeee); color: var(--forma-text-muted, #5f6068); font-size: 0.92em; line-height: 1.3; text-align: center; overflow: hidden; }
.fn-note .fn-embed { margin: 2px 0; }
.fn-note.fn-natural > .fn-embed { max-width: 300px; }
.fn-note .fn-card { box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; min-width: 180px; min-height: 44px; max-width: 100%; padding: 6px 8px; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 6px; background: var(--forma-background-secondary, #eeeeee); color: var(--forma-text-normal, #222222); text-decoration: none; white-space: normal; cursor: pointer; pointer-events: auto; }
.fn-note a.fn-a.fn-card { color: var(--forma-text-normal, #222222); text-decoration: none; }
.fn-note.fn-free { width: 100%; height: 100%; }
/* A video at rest: its first frame (attach/draw.ts fillVideos) in its own shape, with a ▶ to press. No position in here: WebKit draws a positioned element of a foreignObject in the wrong place. */
.fn-note .fn-video { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; max-width: 100%; overflow: hidden; background-color: #1e1e1e; background-repeat: no-repeat; background-position: center; background-size: contain; color: #cccccc; font-size: 12px; font-weight: 400; line-height: 1.3; white-space: nowrap; pointer-events: auto; }
.fn-note .fn-pic.fn-sized .fn-video { max-width: none; }
.fn-note .fn-pdf, .fn-editor .fn-pdf { box-sizing: border-box; display: flex; flex-direction: column; max-width: 100%; margin: 0; padding: 0; overflow: hidden; border: 1px solid #c4c4c4; background-color: #ffffff; background-repeat: no-repeat; background-position: center; background-size: contain; color: #6b6b6b; font-size: 12px; font-weight: 400; line-height: 1.3; white-space: nowrap; cursor: pointer; pointer-events: auto; }
.fn-pdf .fn-pdfname { padding: 4px 8px; overflow: hidden; text-overflow: ellipsis; white-space: normal; }
.fn-pdf .fn-pdfn { margin: auto 6px 6px auto; padding: 1px 8px; border-radius: 8px; background: rgba(0,0,0,0.55); color: #ffffff; font-size: 11px; }
.fn-pdf .fn-pdfn:empty, .fn-pdf[data-barred] .fn-pdfn { display: none; }
.fn-note .fn-vplay { flex: none; box-sizing: border-box; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 1.5px solid #ffffff; border-radius: 50%; background: rgba(0, 0, 0, 0.55); cursor: pointer; }
.fn-note .fn-vplay::after { content: ""; margin-left: 4px; border-style: solid; border-width: 8px 0 8px 13px; border-color: transparent transparent transparent #ffffff; }
.fn-note .fn-vname { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.fn-note .fn-video.fn-has-frame .fn-vname { display: none; }
/* Where a press on it does not play (being typed in, the hover window): the frame alone. */
.fn-editor .fn-video .fn-vplay, .fn-preview .fn-video .fn-vplay { display: none; }
.fn-note.fn-free .fn-card { height: 100%; min-height: 0; pointer-events: none; cursor: default; }
.fn-sheet { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); font-family: sans-serif; font-size: 12px; line-height: 1.4; text-align: left; white-space: nowrap; user-select: none; -webkit-user-select: none; pointer-events: none; }
.fn-sheet-body { flex: 1; min-height: 0; overflow: hidden; }
.fn-sheet table { table-layout: fixed; border-collapse: collapse; margin: 0; }
.fn-sheet td { box-sizing: border-box; height: 22px; padding: 0 4px; overflow: hidden; text-overflow: ellipsis; white-space: pre; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); vertical-align: middle; }
.fn-sheet td.fn-sheet-number, .fn-sheet td.fn-sheet-date { text-align: right; }
.fn-sheet td.fn-sheet-bool, .fn-sheet td.fn-sheet-error { text-align: center; }
.fn-sheet-words { padding: 4px 8px; white-space: normal; overflow-wrap: anywhere; }
.fn-sheet-tabs { flex: none; display: flex; overflow: hidden; border-top: 1px solid var(--forma-background-modifier-border, #d8d8de); background: var(--forma-background-secondary, #eeeeee); }
.fn-sheet-tab { box-sizing: border-box; flex: none; display: flex; align-items: center; justify-content: center; padding: 0 6px; overflow: hidden; white-space: pre; border-right: 1px solid var(--forma-background-modifier-border, #d8d8de); cursor: pointer; pointer-events: auto; }
.fn-sheet-tab.fn-sheet-on { background: var(--forma-background-primary, #ffffff); font-weight: 600; }
.fn-note .fn-ic { flex: none; font-size: 22px; line-height: 1; }
.fn-note .fn-cb { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.fn-note .fn-cn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.fn-note .fn-cd { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--forma-text-muted, #5f6068); font-size: 0.85em; }
.fn-player { position: absolute; z-index: 15; box-sizing: border-box; display: flex; align-items: center; gap: 4px; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3); overflow: hidden; }
.fn-player video, .fn-player audio { flex: 1 1 auto; min-width: 0; width: 100%; height: 100%; background: #000; }
.fn-player audio { background: transparent; }
.fn-player .fn-pclose { position: absolute; top: 4px; right: 4px; z-index: 1; width: 36px; height: 36px; padding: 0; line-height: 1; border: none; border-radius: 18px; background: rgba(0, 0, 0, 0.55); color: #fff; box-shadow: none; cursor: pointer; }
.fn-player.fn-audio .fn-pclose { position: static; flex: none; width: 44px; height: 44px; border-radius: 0; background: transparent; color: var(--forma-text-normal, #222222); }
.fn-player .fn-perr { flex: 1 1 auto; padding: 0 36px 0 8px; color: var(--forma-text-muted, #5f6068); font-size: 13px; }
@media (pointer: coarse) { .fn-player .fn-pclose { width: 44px; height: 44px; border-radius: 22px; } .fn-player.fn-audio .fn-pclose { border-radius: 0; } .fn-player .fn-perr { padding-right: 48px; } }
.fn-player.fn-inplace { border: none; border-radius: 0; box-shadow: none; background: #000; gap: 0; }
.fn-player.fn-inplace .fn-perr { padding: 0 8px; color: #dddddd; }
@media (pointer: coarse) { .fn-player.fn-inplace .fn-perr { padding-right: 48px; } }
.fn-central-table .fn-note { background: var(--forma-background-primary, #ffffff); }
.fn-note .fn-table { border-collapse: collapse; tab-size: 4; }
.fn-note .fn-table.fn-sized { table-layout: fixed; }
.fn-note .fn-table th, .fn-note .fn-table td { border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); padding: 1px 6px; vertical-align: top; text-align: left; }
.fn-note .fn-table :is(th,td):empty::before { content: "\\200b"; }
.fn-note .fn-table th { font-weight: 600; background: var(--forma-background-secondary, #eeeeee); }
${fillCss()}
.fn-note .fn-diagram { margin: 2px 0; line-height: 1; white-space: normal; ${PELE} }
.fn-note .fn-diagram > svg { display: block; max-width: 100%; height: auto; }
.fn-note.fn-natural > .fn-diagram, .fn-note.fn-natural > .fn-diagram-edit { max-width: 600px; }
.fn-editor .fn-diagram-edit { position: relative; }
.fn-editor .fn-diagram-edit > .fn-diagram { cursor: pointer; }
.fn-editor .fn-diagram-edit > .fn-code { max-width: 300px; }
.fn-editor .fn-diagram-edit:not(.fn-in):not(.fn-plain) > .fn-code, .fn-editor .fn-diagram-edit.fn-plain:not(.fn-in) > .fn-diagram { display: none; }
.fn-editor .fn-diagram-edit > .fn-diagram-why:empty { display: none; }
.fn-editor .fn-diagram-tools { display: none; position: absolute; z-index: 7; bottom: calc(100% + 4px); left: 0; gap: 4px; white-space: nowrap; user-select: none; -webkit-user-select: none; }
.fn-editor .fn-diagram-edit.fn-picked > .fn-diagram-tools { display: flex; }
.fn-editor .fn-diagram-tools.fn-right { left: auto; right: 0; }
.fn-editor .fn-diagram-tools.fn-under { bottom: auto; top: calc(100% + 4px); }
.fn-editor .fn-diagram-tools.fn-inside { left: auto; right: 0; top: 0; bottom: auto; }
.fn-editor .fn-diagram-tools.fn-near { bottom: auto; right: auto; }
.fn-editor .fn-diagram-tools [hidden] { display: none; }
.fn-editor .fn-diagram-tools button[aria-pressed="true"] { background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #ffffff); }
.fn-editor .fn-diagram-edit > .fn-diagram { position: relative; outline: none; }
.fn-editor .fn-diagram.fn-joining { cursor: crosshair; }
:is(.fn-editor, .fn-flows) .fn-diagram > .fn-flow-over { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
:is(.fn-editor, .fn-flows) .fn-flow-over > .fn-flow-dot { pointer-events: all; cursor: crosshair; }
:is(.fn-editor, .fn-flows) .fn-flow-text { position: absolute; z-index: 6; transform: translate(-50%, -50%); box-sizing: border-box; display: grid; align-content: center; width: max-content; max-width: 260px; padding: 4px 8px; border: 1px solid #2ebdff; border-radius: 4px; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); line-height: 1.4; cursor: text; }
:is(.fn-editor, .fn-flows) .fn-flow-text::after { content: attr(data-value) " "; visibility: hidden; }
:is(.fn-editor, .fn-flows) .fn-flow-text::after, :is(.fn-editor, .fn-flows) .fn-flow-text > textarea { grid-area: 1 / 1; min-width: 0; margin: 0; padding: 0; border: none; font: inherit; line-height: inherit; text-align: center; white-space: pre-wrap; overflow-wrap: anywhere; }
:is(.fn-editor, .fn-flows) .fn-flow-text > textarea { width: 100%; height: 100%; min-height: 0; resize: none; overflow: hidden; outline: none; box-shadow: none; background: transparent; color: inherit; user-select: text; -webkit-user-select: text; }
.fn-editor .fn-diagram-more { position: absolute; top: 100%; margin-top: 4px; display: flex; flex-direction: column; gap: 4px; }
.fn-editor .fn-diagram-more[hidden] { display: none; }
.fn-editor .fn-diagram-more.fn-up { top: auto; bottom: 100%; margin: 0 0 4px; }
.fn-editor .fn-diagram-tools button { margin: 0; padding: 3px 8px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15); font: 13px sans-serif; cursor: pointer; }
@media (pointer: coarse) { .fn-editor .fn-diagram-tools button { min-width: 44px; min-height: 44px; } }
.fn-note.fn-natural > .fn-diagram-bad { max-width: 300px; }
.fn-note .fn-diagram-why { color: var(--forma-text-error, #c9302c); font-size: 0.85em; }
.fn-note.fn-root .fn-diagram { background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); border-radius: 4px; }
.fn-note .fn-code { margin: 0; padding: 2px 4px; border-radius: 3px; background: var(--forma-background-secondary, #eeeeee); font-family: var(--forma-font-monospace, ui-monospace, Menlo, Consolas, monospace); font-size: 0.92em; white-space: pre-wrap; }
.fn-note code { font-family: var(--forma-font-monospace, ui-monospace, Menlo, Consolas, monospace); font-size: 0.92em; }
.fn-note :not(pre) > code { padding: 0 2px; border-radius: 3px; background: var(--forma-background-secondary, #eeeeee); }
.fn-note.fn-root { color: #fff; }
.fn-note.fn-root a.fn-a:not(.fn-card) { color: inherit; }
.fn-note.fn-root :not(pre) > code { color: var(--forma-text-normal, #222222); }
:is(.fn-title, .fn-title-editor) .fn-card { font-size: 13px; font-weight: 400; line-height: 1.4; color: var(--forma-text-normal, #222222); }
:is(.fn-title, .fn-title-editor) .fn-missing { font-size: 12px; font-weight: 400; }
.fn-title .fn-img { pointer-events: auto; }
.fn-note mark { background: var(--forma-text-highlight-bg, rgba(255, 208, 0, 0.4)); color: inherit; }
.fn-note a.fn-a { color: var(--forma-link-external-color, #3a6fd8); text-decoration: underline; pointer-events: auto; cursor: pointer; }
.fn-note a.fn-wiki { color: var(--forma-link-color, #5b46c7); text-decoration: underline; }
.fn-note a.fn-broken { color: var(--forma-text-faint, #9a9ba3); text-decoration: line-through; cursor: default; }
.fn-editor-wrap { position: absolute; z-index: 10; margin: 0; padding: 0; transform-origin: 0 0; }
.fn-note.fn-editor { user-select: text; -webkit-user-select: text; outline: none; cursor: text; caret-color: var(--forma-text-normal, #222222); }
.fn-editor-wrap .fn-editor { white-space: break-spaces; }
.fn-editor-wrap.fn-title-editor .fn-note { font-size: var(--fn-title-size, 13px); font-weight: var(--fn-title-weight, 400); line-height: 1.3; color: var(--fn-title-color, var(--forma-text-normal, #222222)); caret-color: var(--fn-title-color, var(--forma-text-normal, #222222)); }
.fn-sizing > .fn-editor > :is(.fn-p,.fn-h,.fn-li,.fn-code,.fn-pic:not(.fn-sized)) { max-width: 300px; }
.fn-sizing > .fn-editor > .fn-tw:not(.fn-sized) { max-width: 600px; }
.fn-editor .fn-tholder { position: relative; display: block; width: fit-content; }
.fn-editor .fn-thandle { display: none; position: absolute; z-index: 2; right: -5px; bottom: -5px; box-sizing: border-box; width: 10px; height: 10px; border: 1px solid var(--forma-text-muted, #5f6068); background: var(--forma-background-primary, #ffffff); cursor: nwse-resize; user-select: none; -webkit-user-select: none; }
@media (hover: hover) and (pointer: fine) { .fn-editor .fn-tholder:hover > .fn-thandle { display: block; } }
.fn-editor.fn-corner-resize .fn-thandle { display: block; }
.fn-editor.fn-corner-resize, .fn-editor.fn-corner-resize * { cursor: nwse-resize; }
.fn-editor.fn-col-resize, .fn-editor.fn-col-resize * { cursor: col-resize; }
.fn-editor.fn-row-resize, .fn-editor.fn-row-resize * { cursor: row-resize; }
.fn-editor .fn-mark { user-select: none; -webkit-user-select: none; cursor: default; }
.fn-editor .fn-box { cursor: pointer; }
.fn-editor a.fn-a { cursor: text; }
.fn-editor :is(.fn-pic, .fn-embed) { position: relative; }
/* A file among the words of a Node's title: on a row of its own, as on the map (a picture only as wide as itself). */
.fn-note.fn-editor .fn-title-file { display: block; }
.fn-note.fn-editor .fn-title-file.fn-pic { width: fit-content; }
/* The ![[...]] of a selected picture or file: a line above it, inside the note box or Node, which grows by it. The line
   is as wide and high as its words would be as a line of the note: a hidden copy of them sizes it, the field fills it. */
.fn-note.fn-editor .fn-linking, .fn-note.fn-editor .fn-title-file.fn-linking { display: block; width: auto; margin-right: 0; }
.fn-editor .fn-source-line { display: grid; margin: 0 0 2px; font-family: monospace; font-size: 12px; font-weight: 400; line-height: 1.4; }
.fn-editor .fn-source-line::after, .fn-editor .fn-source { grid-area: 1 / 1; box-sizing: border-box; min-width: 0; padding: 2px 6px; border: 1px solid transparent; font: inherit; letter-spacing: normal; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
.fn-editor .fn-source-line::after { content: attr(data-value) " "; visibility: hidden; }
.fn-editor .fn-source { width: 0; min-width: 100%; height: 100%; min-height: 0; margin: 0; resize: none; overflow: hidden; border-color: var(--forma-interactive-accent, #7b6cd9); border-radius: 4px; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); box-shadow: none; user-select: text; -webkit-user-select: text; -webkit-touch-callout: default; }
.fn-editor .fn-source-open { position: absolute; left: 0; top: 0; z-index: 5; box-sizing: border-box; max-width: max(100%, 44px); min-width: 44px; min-height: 44px; margin: 0; padding: 4px 12px; border: 1px solid var(--forma-interactive-accent, #7b6cd9); border-radius: 6px; background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18); font-size: 13px; font-weight: 400; line-height: 1.2; user-select: none; -webkit-user-select: none; }
/* (16px: a phone would zoom into a smaller field.) */
.fn-editor .fn-source-line.fn-source-line-touch { font-size: 16px; }
.fn-editor .fn-source-line-touch::after, .fn-editor .fn-source-line-touch .fn-source { min-height: 44px; padding: 10px 6px; }
.fn-editor .fn-resize { position: absolute; z-index: 6; box-sizing: border-box; width: 10px; height: 10px; border: 2px solid var(--forma-interactive-accent, #7b6cd9); border-radius: 2px; background: var(--forma-background-primary, #ffffff); }
.fn-editor .fn-resize::before { content: ""; position: absolute; inset: -6px; }
.fn-editor .fn-resize-right { cursor: ew-resize; }
.fn-editor .fn-resize-corner { cursor: nwse-resize; }
.fn-editor .ProseMirror-selectednode { outline: 2px solid var(--forma-interactive-accent, #7b6cd9); }
/* A formula's cell away from the caret: the formula is hidden and its answer drawn there (pm/formulas.ts). */
.fn-editor .fn-src { display: none; }
.fn-editor .selectedCell { box-shadow: inset 0 0 0 9999px var(--forma-text-selection, rgba(91, 70, 199, 0.25)); }
.fn-editor.ProseMirror-hideselection *::selection { background: transparent; }
.fn-editor.ProseMirror-hideselection { caret-color: transparent; }
.fn-editor .ProseMirror-gapcursor { display: none; pointer-events: none; position: absolute; }
.fn-editor .ProseMirror-gapcursor:after { content: ""; display: block; position: absolute; top: -2px; width: 20px; border-top: 1px solid var(--forma-text-normal, #222222); animation: fn-caret-blink 1.1s steps(2, start) infinite; }
.fn-editor.ProseMirror-focused .ProseMirror-gapcursor { display: block; }
@keyframes fn-caret-blink { to { visibility: hidden; } }
.fn-table-bar { position: absolute; z-index: 19; font: 13px sans-serif; }
.fn-table-bar button { cursor: pointer; color: var(--forma-text-normal, #222222); font: inherit; padding: 4px 9px; border: none; box-shadow: none; border-radius: 4px; background: transparent; }
.fn-table-menu { background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.12); }
.fn-table-bar button:disabled { opacity: .45; cursor: default; }
.fn-table-bar button:enabled:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-table-menu { position: absolute; top: calc(100% + 4px); width: max-content; padding: 3px; overflow-y: auto; box-sizing: border-box; }
.fn-table-menu button { display: block; width: 100%; text-align: left; }
.fn-table-menu button.fn-danger { color: var(--forma-text-error, #c9302c); }
.fn-table-menu button.fn-act { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.fn-ti { flex: none; }

.fn-sw { display: inline-block; box-sizing: border-box; width: 14px; height: 14px; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 3px; vertical-align: middle; }
.fn-palette { display: grid; grid-template-columns: repeat(4, 26px); gap: 6px; padding: 5px; }
.fn-table-bar .fn-palette button.fn-sw { width: 26px; height: 26px; padding: 0; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 5px; }
.fn-table-bar .fn-palette button.fn-sw.fn-on { outline: 2px solid var(--forma-interactive-accent, #7b6cd9); outline-offset: 1px; }
.fn-table-bar .fn-palette button.fn-none { grid-column: 1 / -1; width: auto; }
.fn-table-menu hr { margin: 3px 0; border: none; border-top: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-table-menu.fn-ctx { bottom: auto; }
/* The small bar beside selected words (select-bar.ts): under the table list (19), which opens over it. */
.fn-sel-bar { position: absolute; z-index: 18; display: flex; gap: 1px; align-items: center; padding: 2px; font: 13px sans-serif; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
.fn-page-calc { flex: none; position: relative; height: 0; z-index: 1; }
.fn-page-calc span { position: absolute; right: 8px; bottom: 4px; padding: 2px 8px; white-space: nowrap; font: 12px sans-serif; pointer-events: none; color: var(--forma-text-muted, #5c5c66); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; }
.fn-hl-row { flex: none; display: flex; gap: 6px; align-items: center; overflow-x: auto; overscroll-behavior: contain; touch-action: pan-x; scrollbar-width: none; padding: 4px 8px; border-top: 1px solid var(--forma-background-modifier-border); background: var(--forma-background-secondary); }
.fn-hl-row[hidden] { display: none; }
.fn-hl-row button.fn-hl-sw { flex: none; width: 44px; height: 44px; padding: 0; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 8px; }
.fn-hl-row button.fn-hl-sw.fn-on { outline: 2px solid var(--forma-interactive-accent, #7b6cd9); outline-offset: 1px; }
.fn-hl-row button.fn-hl-none { flex: none; min-width: 44px; height: 44px; padding: 0 12px; border-radius: 8px; white-space: nowrap; }
.fn-fmt .fn-sw { width: 10px; height: 10px; margin-left: 2px; }
.fn-sel-bar[hidden], .fn-sel-palette[hidden] { display: none; }
.fn-sel-bar > button { display: flex; align-items: center; gap: 3px; min-width: 26px; justify-content: center; cursor: pointer; color: var(--forma-text-normal, #222222); font: inherit; padding: 3px 7px; border: none; box-shadow: none; border-radius: 4px; background: transparent; }
.fn-sel-bar > button:hover, .fn-sel-bar > button[aria-expanded="true"] { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-sel-bar > button.fn-on { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); box-shadow: inset 0 0 0 1px var(--forma-interactive-accent, #7b6cd9); }
.fn-sel-bar > button svg { width: 15px; height: 15px; }
.fn-sel-bar .fn-sw { width: 10px; height: 10px; }
.fn-sel-bar.fn-pic-bar { font-size: 13px; white-space: nowrap; }
.fn-pic-row { display: flex; gap: 1px; align-items: center; }
.fn-pic-bar button { display: flex; align-items: center; gap: 4px; justify-content: center; min-width: 26px; height: 28px; margin: 0; padding: 3px 7px; border: none; border-radius: 4px; background: transparent; box-shadow: none; color: var(--forma-text-normal, #222222); font: inherit; cursor: pointer; }
.fn-pic-bar button:hover, .fn-pic-bar button[aria-expanded="true"] { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-pic-icon { display: inline-flex; }
.fn-page-bar > button[data-page="back"], .fn-page-bar > button[data-page="on"] { font-size: 20px; line-height: 1; min-width: 32px; }
.fn-page-bar > button[data-page="where"] { min-width: 64px; }
.fn-page-bar > button:disabled { opacity: .35; cursor: default; }
.fn-page-bar > [hidden] { display: none; }
.fn-page-line { align-self: stretch; width: 1px; margin: 4px 3px; background: var(--forma-background-modifier-border, #d8d8de); }
.fn-page-bar > input { width: 64px; height: 28px; margin: 0; padding: 0 4px; text-align: center; font: inherit; }
.fn-page-bar.fn-page-touch { font-size: 16px; }
.fn-page-bar.fn-page-touch > button { height: 44px; min-width: 44px; }
.fn-page-bar.fn-page-touch > button[data-page="where"] { min-width: 80px; }
.fn-page-bar.fn-page-touch > input { width: 80px; height: 44px; font-size: 16px; }
/* Under a page on a phone's note page: part of the text, not over the map. */
.fn-page-bar.fn-page-inline { position: static; width: max-content; max-width: 100%; margin: 6px 0 4px; }
.fn-pic-bar button svg { width: 15px; height: 15px; }
.fn-pic-more { position: absolute; top: calc(100% + 4px); left: 0; display: flex; flex-direction: column; padding: 2px; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
.fn-pic-more.fn-above { top: auto; bottom: calc(100% + 4px); }
.fn-pic-more button { justify-content: flex-start; }
.fn-pic-more[hidden] { display: none; }
.fn-pic-bar button[data-pic="done"] { background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #ffffff); }
.fn-cropframe { position: absolute; z-index: 14; box-sizing: border-box; outline: none; touch-action: none; user-select: none; -webkit-user-select: none; }
.fn-cropframe-clip { position: absolute; inset: 0; overflow: hidden; }
/* Crop mode on the map (ui/picturerow.ts): the whole picture under the frame; the picture's own handles wait. */
.fn-mapcrop { position: absolute; z-index: 13; max-width: none; pointer-events: none; user-select: none; -webkit-user-select: none; }
.fn-mapcropping [data-forma="file-handle"], .fn-mapcropping [data-forma="title-picture-handle"] { display: none; }
.fn-cropframe-keep { position: absolute; box-sizing: border-box; outline: 1px dashed #111111; outline-offset: -1px; box-shadow: 0 0 0 1px #ffffff inset, 0 0 0 9999px rgba(127, 127, 127, 0.7); box-shadow: 0 0 0 1px #ffffff inset, 0 0 0 9999px color-mix(in srgb, var(--forma-background-primary, #ffffff) 72%, transparent); }
.fn-crophandle { position: absolute; box-sizing: border-box; width: 18px; height: 18px; margin: -9px 0 0 -9px; }
.fn-crophandle::after { content: ""; position: absolute; box-sizing: border-box; background: #111111; border: 1px solid #ffffff; }
.fn-crophandle-left, .fn-crophandle-right { cursor: ew-resize; height: 28px; margin-top: -14px; }
.fn-crophandle-top, .fn-crophandle-bottom { cursor: ns-resize; width: 28px; margin-left: -14px; }
.fn-crophandle-left::after, .fn-crophandle-right::after { left: 6px; top: 3px; width: 6px; height: 22px; }
.fn-crophandle-top::after, .fn-crophandle-bottom::after { left: 3px; top: 6px; width: 22px; height: 6px; }
.fn-crophandle-tl, .fn-crophandle-br { cursor: nwse-resize; }
.fn-crophandle-tr, .fn-crophandle-bl { cursor: nesw-resize; }
.fn-crophandle-tl::after, .fn-crophandle-tr::after, .fn-crophandle-bl::after, .fn-crophandle-br::after { left: 3px; top: 3px; width: 12px; height: 12px; }
.fn-sel-palette { position: absolute; top: calc(100% + 4px); width: max-content; padding: 3px; box-sizing: border-box; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
.fn-sel-palette.fn-above { top: auto; bottom: calc(100% + 4px); }
.fn-sel-palette button { cursor: pointer; color: var(--forma-text-normal, #222222); font: inherit; padding: 4px 9px; border: none; box-shadow: none; border-radius: 4px; background: transparent; }
.fn-sel-palette button:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-sel-palette .fn-palette button.fn-sw { width: 26px; height: 26px; padding: 0; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 5px; }
.fn-sel-palette .fn-palette button.fn-sw.fn-on { outline: 2px solid var(--forma-interactive-accent, #7b6cd9); outline-offset: 1px; }
.fn-sel-palette .fn-palette button.fn-none { grid-column: 1 / -1; width: auto; }
/* The format bar fixed at the top of the space (mapview/topbar.ts): over the space, never pushing it; over the editors and their bars (19), under nothing. */
.fn-top { position: absolute; left: 0; right: 0; top: 0; z-index: 21; box-sizing: border-box; height: 40px; display: flex; align-items: center; gap: 4px; padding: 0 6px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border-bottom: 1px solid var(--forma-background-modifier-border, #d8d8de); box-shadow: 0 1px 4px rgba(0,0,0,.08); }
.fn-top-grp { display: flex; align-items: center; gap: 1px; flex: none; }
.fn-top-mid { display: flex; align-items: center; flex: 1 1 0; min-width: 0; overflow: hidden; margin-left: 4px; }
.fn-top-mid > .fn-top-grp + .fn-top-grp, .fn-top-mid > .fn-top-more { margin-left: 5px; padding-left: 6px; border-left: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-top-right { margin-left: auto; }
.fn-top-btn { display: flex; align-items: center; justify-content: center; flex: none; box-sizing: border-box; min-width: 30px; height: 30px; padding: 0 6px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.fn-top-btn svg { width: 16px; height: 16px; }
.fn-top-btn:not(.fn-off):hover, .fn-top-btn[aria-expanded="true"] { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-top-btn.fn-on { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); box-shadow: inset 0 0 0 1px var(--forma-interactive-accent, #7b6cd9); }
.fn-top-btn.fn-off { opacity: .4; cursor: default; }
.fn-top-style { justify-content: space-between; gap: 6px; min-width: 104px; }
.menu-item .fn-menu-key { margin-left: auto; padding-left: 24px; color: var(--forma-text-faint, #9a9ba3); font-size: 0.85em; }
.fn-top-lbl { gap: 5px; padding: 0 9px; white-space: nowrap; }
.fn-top-lbl > span { line-height: 1; }
.fn-top-ctx.fn-compact .fn-top-lbl { gap: 3px; padding: 0 6px; }
.fn-top-ctx.fn-compact .fn-top-lbl:not(.fn-words) > span:not(.fn-top-caret) { display: none; }
/* "3 counted, 1 skipped", under the table buttons while the caret is in a formula's cell. */
.fn-top-calc { position: absolute; top: calc(100% + 2px); padding: 2px 8px; white-space: nowrap; font-size: 12px; pointer-events: none; color: var(--forma-text-muted, #5c5c66); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; }
.fn-top-calc[hidden] { display: none; }
.fn-top-head { padding: 5px 10px 2px; font-size: 11px; opacity: .6; }
.fn-top-sep { height: 1px; margin: 3px 4px; background: var(--forma-background-modifier-border, #d8d8de); }
.fn-top-item.fn-sub { padding-left: 20px; }
.fn-top-arrow { min-width: 16px; padding: 0 3px; }
.fn-top-item.fn-act { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.fn-top-item.fn-danger { color: var(--forma-text-error, #c9302c); }
.fn-top-item.fn-off { opacity: .4; cursor: default; }
.fn-top-caret { font-size: 10px; }
.fn-top .fn-sw { width: 10px; height: 10px; margin-left: 4px; }
.fn-top-menu { position: absolute; top: calc(100% + 2px); z-index: 22; min-width: 140px; box-sizing: border-box; padding: 3px; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,.15); }
.fn-top-menu[hidden] { display: none; }
.fn-top-item { display: block; width: 100%; box-sizing: border-box; padding: 5px 10px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-top-item:enabled:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-top-item:disabled { opacity: .4; cursor: default; }
.fn-top-item.fn-on { box-shadow: inset 0 0 0 1px var(--forma-interactive-accent, #7b6cd9); }
.fn-top-menu .fn-palette button.fn-sw { width: 26px; height: 26px; margin: 0; padding: 0; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 5px; cursor: pointer; }
.fn-top-menu .fn-palette button.fn-sw.fn-on { outline: 2px solid var(--forma-interactive-accent, #7b6cd9); outline-offset: 1px; }
.fn-top-menu .fn-palette button.fn-none { grid-column: 1 / -1; width: auto; padding: 4px 9px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; cursor: pointer; }
/* The top bar (mapview/branchtabs.ts): ⌂ › path, the level row, Display; over the space, under the format bar (21). */
.fn-ftabs { position: absolute; z-index: 20; right: 0; box-sizing: border-box; display: flex; align-items: center; gap: 4px 10px; padding: 4px 8px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border-bottom: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-flevels { display: flex; align-items: center; gap: 4px; min-width: 0; flex: 1 1 0; overflow: hidden; padding-left: 10px; border-left: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-fpath { display: flex; align-items: center; gap: 2px; min-width: 0; max-width: 55%; flex: 0 1 auto; overflow-x: auto; scrollbar-width: none; white-space: nowrap; color: var(--forma-text-muted, #5f6068); }
.fn-ftab, .fn-fstep { flex: none; box-sizing: border-box; min-height: 28px; padding: 0 12px; border: none; border-radius: 14px; box-shadow: none; background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); color: inherit; font: inherit; white-space: nowrap; cursor: pointer; }
.fn-ftab[data-kind="note"]::before { content: '¶ '; opacity: .7; }
.fn-ftab[data-kind="board"]::before { content: '▦ '; opacity: .7; }
.fn-ftab[data-kind="sprint"]::before { content: '◷ '; opacity: .7; }
.fn-fstep { padding: 0 6px; background: transparent; border-radius: 4px; color: inherit; }
.fn-fstep:disabled { color: var(--forma-text-normal, #222222); cursor: default; }
.fn-fstep:not(:disabled):hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-fsep { flex: none; opacity: .6; }
.fn-fdrop, .fn-fdisplay { flex: none; box-sizing: border-box; min-width: 28px; min-height: 28px; padding: 0 6px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.fn-fdrop:hover, .fn-fdisplay:enabled:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-fdrop { padding: 0 4px; opacity: .75; }
.fn-fdisplay { margin-left: auto; padding: 0 10px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-fdisplay:disabled { opacity: .55; cursor: default; }
.fn-fhome { font-size: 15px; color: var(--forma-text-normal, #222222); }
/* The list a › opens (mapview/pathmenu.ts). */
.fn-pmenu { position: absolute; z-index: 30; box-sizing: border-box; min-width: 180px; max-width: 320px; display: flex; flex-direction: column; padding: 4px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25); }
.fn-pfilter { box-sizing: border-box; width: 100%; margin: 0 0 4px; }
.fn-plist { max-height: 320px; overflow-y: auto; }
.fn-pitem { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 28px; box-sizing: border-box; padding: 3px 8px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-pitem:hover, .fn-pitem.fn-on { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-pitem[aria-current] .fn-pwords { font-weight: 600; }
.fn-pwords { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fn-pdetail { flex: none; color: var(--forma-text-muted, #5f6068); font-size: 12px; }
.fn-pnone { padding: 4px 8px; }
.fn-ftabs-phone { flex-wrap: nowrap; gap: 0; padding: 0 4px; }
.fn-ftabs-phone .fn-fpath { flex: 1 1 0; max-width: none; gap: 0; touch-action: pan-x; overscroll-behavior: contain; }
.fn-ftabs-phone .fn-ftab, .fn-ftabs-phone .fn-fstep { min-width: 44px; min-height: 44px; }
.fn-ftabs-phone .fn-fhome { position: sticky; left: 0; z-index: 1; min-width: 44px; margin-right: 2px; border-radius: 0; background: var(--forma-background-primary, #ffffff); font-size: 18px; }
.fn-ftabs-phone .fn-fdisplay { flex: none; min-width: 44px; min-height: 44px; margin-left: 0; border: none; font-size: 18px; }
.fn-ftabs-phone .fn-fsep { padding: 0 2px; }
.fn-fcount { display: inline-block; min-width: 16px; margin-left: 6px; padding: 0 4px; border-radius: 8px; background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #ffffff); font-size: 11px; line-height: 16px; text-align: center; }
.fn-fdisplay[aria-expanded] { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-ftabs-phone .fn-fcount { position: absolute; top: 9px; right: 8px; margin: 0; min-width: 8px; height: 8px; padding: 0; border-radius: 4px; font-size: 0; line-height: 0; }
.fn-ftabs-phone .fn-fdisplay { position: relative; }
/* The Display panel (mapview/displaypanel.ts): under the Display button on a desktop, a sheet from the bottom on a phone. */
.fn-dpanel { position: absolute; z-index: 30; box-sizing: border-box; width: 260px; display: flex; flex-direction: column; padding: 6px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25); max-height: calc(100% - 64px); overflow-y: auto; }
.fn-dhead { flex: none; display: flex; align-items: baseline; justify-content: space-between; padding: 2px 6px 6px; }
.fn-dtitle { font-weight: 600; }
.fn-dscope { color: var(--forma-text-muted, #5f6068); font-size: 11px; }
.fn-drow { flex: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; box-sizing: border-box; padding: 3px 6px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-drow:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-dwords { flex: 1 1 auto; }
.fn-ddetail { flex: none; color: var(--forma-text-muted, #5f6068); font-size: 12px; }
.fn-dswitch { flex: none; position: relative; width: 32px; height: 18px; border-radius: 9px; background: var(--forma-background-modifier-border-hover, #c2c2ca); }
.fn-dswitch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 7px; background: #ffffff; transition: left .12s; }
.fn-dswitch.fn-on { background: var(--forma-interactive-accent, #7b6cd9); }
.fn-dswitch.fn-on::after { left: 16px; }
.fn-dreset { flex: none; align-self: flex-end; min-height: 28px; margin-top: 4px; padding: 0 10px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: var(--forma-text-muted, #5f6068); font: inherit; cursor: pointer; }
.fn-dreset:enabled:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); color: var(--forma-text-normal, #222222); }
.fn-dreset:disabled { opacity: .4; cursor: default; }
.fn-dfilter { flex: none; padding: 8px 6px 2px; font-weight: 600; }
.fn-dsec { flex: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; box-sizing: border-box; padding: 3px 6px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-dsec:hover, .fn-dopt:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-dsaid { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--forma-text-muted, #5f6068); font-size: 12px; }
.fn-dsaid.fn-on { color: var(--forma-interactive-accent, #7b6cd9); font-weight: 600; }
.fn-darrow { flex: none; width: 12px; color: var(--forma-text-muted, #5f6068); font-size: 10px; text-align: center; }
.fn-dlist { flex: none; display: flex; flex-direction: column; max-height: 190px; overflow-y: auto; margin: 0 0 2px 10px; padding-left: 4px; border-left: 2px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-dopt { flex: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; box-sizing: border-box; padding: 2px 6px; border: none; border-radius: 4px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-dtick { flex: none; width: 16px; height: 16px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; border: 1px solid var(--forma-background-modifier-border-hover, #c2c2ca); border-radius: 3px; font-size: 11px; line-height: 1; color: #ffffff; }
.fn-dtick.fn-on { background: var(--forma-interactive-accent, #7b6cd9); border-color: var(--forma-interactive-accent, #7b6cd9); }
.fn-dnone { padding: 6px; color: var(--forma-text-muted, #5f6068); font-size: 12px; }
.fn-dpanel-sheet .fn-dsec { min-height: 48px; padding: 4px 8px; font-size: 15px; }
.fn-dpanel-sheet .fn-dopt { min-height: 48px; padding: 4px 8px; font-size: 15px; }
.fn-dpanel-sheet .fn-dtick { width: 22px; height: 22px; font-size: 14px; }
.fn-dpanel-sheet .fn-dlist { max-height: 240px; }
.fn-dpanel-sheet .fn-dfilter { flex: none; padding: 10px 8px 2px; }
.fn-dpanel-sheet .fn-dhead { padding: 10px 8px 4px; }
.fn-dpanel-sheet .fn-drow { min-height: 48px; padding: 4px 8px; font-size: 15px; }
.fn-dpanel-sheet .fn-dreset { align-self: stretch; min-height: 48px; font-size: 15px; text-align: left; padding: 0 8px; }
/* The hints at the bottom left (mapview/hiddenhint.ts). */
.fn-corner { position: absolute; z-index: 19; left: 12px; display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 6px; pointer-events: none; }
.fn-hidhint { pointer-events: auto; box-sizing: border-box; display: flex; align-items: center; min-height: 28px; padding: 0 12px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 14px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15); background: var(--forma-background-primary, #ffffff); color: var(--forma-text-normal, #222222); font: 13px sans-serif; cursor: pointer; }
.fn-hidhint:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
@media (pointer: coarse) { .fn-hidhint { min-height: 44px; padding: 0 16px; } }
.fn-hidmark text { pointer-events: none; }
.fn-fpull::after { content: ' ▾'; opacity: .7; }
.fn-fpull { color: var(--forma-text-normal, #222222); }
/* The phone's sheet for the path bar (mapview/pathsheet.ts): over the space, from the bottom; the dark part outside closes it. */
.fn-psback { position: absolute; inset: 0; z-index: 35; display: flex; flex-direction: column; justify-content: flex-end; background: rgba(0, 0, 0, 0.35); }
.fn-psheet { box-sizing: border-box; max-height: 60%; overflow-y: auto; overscroll-behavior: contain; padding: 4px 8px var(--fn-room, 24px); font: 15px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border-radius: 12px 12px 0 0; box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.25); }
.fn-props { position: relative; display: flex; flex-direction: column; gap: 8px; min-width: min(420px, 100%); font-size: 14px; }
.fn-proprows { display: flex; flex-direction: column; gap: 4px; }
.fn-proprow, .fn-propnew { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px; }
.fn-propkey { flex: 0 0 7.5em; min-width: 0; overflow-wrap: anywhere; line-height: 44px; color: var(--forma-text-muted, #5f6068); }
.fn-propval { flex: 1 1 11em; min-width: 0; display: flex; flex-direction: column; justify-content: center; min-height: 44px; gap: 4px; }
.fn-props input[type=text], .fn-props input[type=date], .fn-props input[type=datetime-local] { box-sizing: border-box; width: 100%; min-width: 0; height: 44px; font-size: 16px; }
.fn-propcheck { display: flex; align-items: center; width: 44px; height: 44px; cursor: pointer; }
.fn-props input[type=checkbox] { width: 20px; height: 20px; margin: 0; }
.fn-propnew input[type=text] { flex: 1 1 8em; width: auto; }
.fn-props button { min-height: 44px; }
.fn-propx { flex: 0 0 auto; min-width: 44px; padding: 0 8px; border: none; box-shadow: none; background: transparent; color: var(--forma-text-muted, #5f6068); cursor: pointer; }
.fn-propchips, .fn-proplinks { display: flex; flex-wrap: wrap; gap: 4px; }
.fn-proplinks:empty, .fn-propchips:empty { display: none; }
.fn-propchip { display: inline-flex; align-items: center; max-width: 100%; padding-left: 8px; overflow-wrap: anywhere; border-radius: 8px; background: var(--forma-background-secondary, #f2f3f5); }
.fn-props button.fn-proplink { height: auto; max-width: 100%; white-space: normal; text-align: left; border: none; box-shadow: none; background: transparent; padding: 0 4px; color: var(--forma-text-accent, #2f6fd8); cursor: pointer; }
.fn-propother { overflow-wrap: anywhere; font-family: monospace; }
.fn-prophint, .fn-propnone { margin: 0; font-size: 12px; color: var(--forma-text-muted, #5f6068); }
.fn-prophint:empty { display: none; }
.fn-propfoot { display: flex; justify-content: flex-end; }
.fn-pshead { margin: 8px 8px 2px; font-size: 12px; color: var(--forma-text-muted, #5f6068); }
.fn-psrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 48px; box-sizing: border-box; padding: 4px 8px; border: none; border-radius: 6px; box-shadow: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fn-psrow[aria-current] .fn-pwords { font-weight: 600; }
.fn-psrow:active { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
@media (pointer: coarse) { .fn-ftab, .fn-fstep { min-height: 44px; } }
/* The minimap at the bottom right of the space (mapview/minimap.ts): the whole map small, and a box for what the screen shows. */
.fn-minimap { position: absolute; z-index: 6; box-sizing: border-box; overflow: hidden; border-radius: 6px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); background: var(--forma-background-primary, #ffffff); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25); opacity: .92; cursor: pointer; touch-action: none; user-select: none; }
.fn-minimap canvas { position: absolute; left: 0; top: 0; display: block; pointer-events: none; }
.fn-minimap-view { position: absolute; box-sizing: border-box; border: 2px solid #f0a030; background: rgba(240, 160, 48, 0.14); border-radius: 2px; cursor: grab; pointer-events: none; }
.fn-minimap.fn-minimap-drag, .fn-minimap.fn-minimap-drag .fn-minimap-view { cursor: grabbing; }
/* The thin scroll bars of a page (mapview/scrollbars.ts): right and bottom, shown while the view moves, then faded. A phone's never take a touch. */
.fn-scrollbar { position: absolute; z-index: 5; pointer-events: none; opacity: 0; transition: opacity .25s ease; }
.fn-scrollbar.fn-scroll-on { opacity: 1; }
.fn-scroll-h { height: 10px; }
.fn-scroll-v { width: 10px; }
.fn-scroll-thumb { position: absolute; border-radius: 5px; background: var(--forma-text-faint, rgba(128, 128, 128, 0.6)); opacity: .75; pointer-events: none; touch-action: none; }
/* Only while shown: a faded bar must not take a click meant for the page at the edge. */
.fn-scrollbar.fn-scroll-on:not(.fn-scroll-touch) .fn-scroll-thumb { pointer-events: auto; }
.fn-scroll-h .fn-scroll-thumb { bottom: 2px; height: 5px; left: 0; }
.fn-scroll-v .fn-scroll-thumb { right: 2px; width: 5px; top: 0; }
.fn-scroll-thumb:hover, .fn-scroll-thumb.fn-scroll-drag { opacity: 1; background: var(--forma-text-muted, rgba(100, 100, 110, 0.85)); }
.fn-scroll-h .fn-scroll-thumb:hover, .fn-scroll-h .fn-scroll-thumb.fn-scroll-drag { height: 8px; }
.fn-scroll-v .fn-scroll-thumb:hover, .fn-scroll-v .fn-scroll-thumb.fn-scroll-drag { width: 8px; }
/* The page list on the right of a space (mapview/pagelist.ts): this folder's pages, subpages indented, over the right edge. */
.fn-pgl { position: absolute; right: 0; bottom: 0; z-index: 19; box-sizing: border-box; flex-direction: column; font: var(--forma-font-ui-small, 13px) var(--forma-font-interface, sans-serif); color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border-left: 1px solid var(--forma-background-modifier-border, #d8d8de); user-select: none; -webkit-user-select: none; }
.fn-pgl-head { flex: none; display: flex; align-items: center; gap: 2px; height: 34px; padding: 0 4px; border-bottom: 1px solid var(--forma-background-modifier-border, #d8d8de); }
.fn-pgl-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.fn-pgl-btn, .fn-pgl-tab { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 4px; background: transparent; box-shadow: none; color: var(--forma-text-muted, #5f6068); cursor: pointer; }
.fn-pgl-btn:hover, .fn-pgl-tab:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-pgl-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 4px 0; }
.fn-pgl-row { -webkit-touch-callout: none; touch-action: pan-y; display: flex; align-items: center; gap: 2px; height: 28px; box-sizing: border-box; padding-right: 8px; cursor: pointer; outline: none; }
.fn-pgl-row:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-pgl-row:focus-visible { box-shadow: inset 0 0 0 2px var(--forma-interactive-accent, #7f6df2); }
.fn-pgl-cur, .fn-pgl-cur:hover { background: rgba(128, 128, 128, 0.22); }
.fn-pgl-cur .fn-pgl-name { font-weight: 700; }
.fn-pgl-xmind .fn-pgl-name { color: var(--forma-text-muted, #5f6068); }
.fn-pgl-arrow { flex: none; width: 18px; text-align: center; color: var(--forma-text-muted, #5f6068); transition: transform .1s; }
.fn-pgl-arrow.fn-pgl-open { transform: rotate(90deg); }
.fn-pgl-icon { flex: none; display: inline-flex; width: 16px; color: var(--forma-text-muted, #5f6068); }
.fn-pgl-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fn-pgl-input { flex: 1; min-width: 0; height: 22px; box-sizing: border-box; padding: 0 4px; font: inherit; user-select: text; -webkit-user-select: text; }
.fn-pgl-bar { position: absolute; height: 2px; border-radius: 1px; background: var(--forma-interactive-accent, #7f6df2); pointer-events: none; z-index: 2; }
.fn-pgl-bar::before { content: ''; position: absolute; left: -3px; top: -2px; width: 6px; height: 6px; border-radius: 50%; background: inherit; }
.fn-pgl-dragging, .fn-pgl-dragging .fn-pgl-row { cursor: grabbing; }
.fn-pgl-lifted { opacity: 0.5; }
.fn-pgl-cut .fn-pgl-name { opacity: 0.5; font-style: italic; }
.fn-pgl-target, .fn-pgl-target:hover { background: var(--forma-text-selection, rgba(91, 70, 199, 0.25)); box-shadow: inset 0 0 0 2px var(--forma-interactive-accent, #7f6df2); }
.fn-pgl-move .forma-picker-extras { display: flex; gap: 8px; padding: 6px 0; }
.fn-pgl-move .forma-picker-extras button { min-height: 32px; padding: 0 16px; }
@media (pointer: coarse) { .fn-pgl-move .forma-picker-extras button { min-height: 44px; } }
.fn-pgl-grip { position: absolute; left: -3px; top: 0; bottom: 0; width: 6px; cursor: ew-resize; touch-action: none; }
.fn-pgl-tab { position: absolute; right: 0; top: 50%; z-index: 19; width: 20px; height: 44px; border-radius: 6px 0 0 6px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-right: none; background: var(--forma-background-primary, #ffffff); }
@media (pointer: coarse) { .fn-pgl-row { height: 44px; } .fn-pgl-btn { width: 44px; height: 44px; } .fn-pgl-head { height: 52px; } .fn-pgl-tab { width: 28px; height: 56px; } .fn-pgl-grip { left: -12px; width: 20px; } }
.fn-pgl-phone { top: 0; width: min(320px, 86%); z-index: 30; box-shadow: -4px 0 18px rgba(0, 0, 0, 0.25); }
.fn-pgl-back { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 29; background: rgba(0, 0, 0, 0.35); }
.fn-pgl-phone .fn-pgl-head { height: 52px; padding: 0 4px; }
.fn-pgl-phone .fn-pgl-btn { width: 44px; height: 44px; }
.fn-pgl-phone .fn-pgl-row { height: 48px; font-size: 15px; }
.fn-pgl-phone .fn-pgl-arrow { width: 44px; align-self: stretch; display: inline-flex; align-items: center; justify-content: center; }
.fn-pgl-phone .fn-pgl-more { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; padding: 0; border: none; background: transparent; box-shadow: none; color: var(--forma-text-muted, #5f6068); }
.fn-pgl-phone .fn-pgl-row { padding-right: 0; }
/* The Forma outline in the side panel (outline/panel.ts): a filter over a list with only the rows in sight drawn. */
.fn-outline { display: flex; flex-direction: column; height: 100%; min-height: 0; font: var(--forma-font-ui-small, 13px) var(--forma-font-interface, sans-serif); color: var(--forma-text-normal, #222222); }
.fn-outline-bar { flex: none; padding: 6px 8px; }
.fn-outline-filter { width: 100%; box-sizing: border-box; }
.fn-outline-list { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; outline: none; }
.fn-outline-spacer { position: relative; width: 100%; }
.fn-outline-empty { padding: 12px; color: var(--forma-text-muted, #5f6068); }
.fn-orow { position: absolute; left: 0; right: 0; box-sizing: border-box; height: 26px; display: flex; align-items: center; gap: 4px; padding-right: 8px; cursor: pointer; white-space: nowrap; }
.fn-orow:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-orow.fn-osel { background: var(--forma-text-selection, rgba(91, 70, 199, 0.25)); }
.fn-outline-list:focus-visible .fn-orow.fn-ocur { outline: 1px solid var(--forma-interactive-accent, #7b6cd9); outline-offset: -1px; }
.fn-orow.fn-ogroup { color: var(--forma-text-muted, #5f6068); font-weight: 600; }
.fn-otw { flex: none; width: 14px; text-align: center; color: var(--forma-text-muted, #5f6068); }
.fn-otw.fn-oon { cursor: pointer; }
.fn-odot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--forma-text-faint, #9a9ba3); }
.fn-odot.fn-onote { border-radius: 2px; }
.fn-oicon { flex: none; width: 10px; text-align: center; font-size: 11px; line-height: 1; color: var(--forma-text-faint, #9a9ba3); }
/* A finger: the rows are 44 px tall (set by the panel, which adds fn-otouch) and the fold arrow is as wide as a finger. */
.fn-otouch .fn-otw { width: 36px; align-self: stretch; display: flex; align-items: center; justify-content: center; }
.fn-olabel { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.fn-olabel.fn-oblank { color: var(--forma-text-faint, #9a9ba3); }
.fn-olabel mark { background: var(--forma-text-highlight-bg, rgba(255, 208, 0, 0.4)); color: inherit; border-radius: 2px; }
/* A touch screen on a desktop (a touch laptop): a finger is 44 px. */
@media (pointer: coarse) { .fn-top { height: 44px; } .fn-top-btn, .fn-top-item { min-height: 44px; min-width: 44px; } .fn-top-style { min-width: 112px; } .fn-top-arrow { min-width: 28px; } }
.fn-linkbox { position: absolute; z-index: 20; box-sizing: border-box; width: 340px; padding: 8px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15); }
.fn-lb-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.fn-lb-name { flex: 0 0 96px; color: var(--forma-text-muted, #5f6068); }
.fn-linkbox input { flex: 1; min-width: 0; font-size: 13px; }
.fn-lb-list { max-height: 220px; overflow-y: auto; margin: 2px 0 6px; border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 4px; }
.fn-lb-list[hidden] { display: none; }
.fn-lb-hit { display: flex; flex-direction: column; justify-content: center; min-height: 36px; padding: 3px 8px; cursor: pointer; }
.fn-lb-hit.fn-on, .fn-lb-hit:hover { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); }
.fn-lb-detail { font-size: 11px; color: var(--forma-text-muted, #5f6068); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The link box filling the screen on a phone: in the note page, and over the map for a Node's title (A3). */
.fn-linkbox.fn-lb-full { position: absolute; inset: 0; z-index: 40; display: flex; flex-direction: column; width: auto; max-width: none; padding: 4px 14px 12px; border: none; border-radius: 0; font-size: 16px; }
.fn-lb-full .fn-lb-title { flex: none; display: flex; align-items: center; min-height: 44px; font-size: 18px; font-weight: 600; }
.fn-lb-full .fn-lb-row { flex: none; margin-bottom: 8px; }
.fn-lb-full .fn-lb-name { flex-basis: 110px; font-size: 14px; }
.fn-lb-full input { min-height: 44px; font-size: 16px; }
.fn-lb-full .fn-lb-list { flex: 1; min-height: 0; max-height: none; margin: 4px 0 8px; }
.fn-lb-full .fn-lb-hit { min-height: 52px; padding: 6px 12px; }
.fn-lb-full .fn-lb-label { font-size: 16px; }
.fn-lb-full .fn-lb-detail { font-size: 12px; }
.fn-lb-full .fn-lb-buttons { flex: none; gap: 10px; }
.fn-lb-full .fn-lb-buttons button { min-width: 96px; min-height: 44px; font-size: 16px; }
.fn-lb-hit[data-kind="note"] .fn-lb-label::before { content: "📄 "; }
.fn-lb-buttons { display: flex; justify-content: flex-end; gap: 6px; }
.fn-lb-buttons button { cursor: pointer; font: inherit; padding: 4px 12px; }
.fn-lb-ok { background: var(--forma-interactive-accent, #7b6cd9); color: var(--forma-text-on-accent, #ffffff); }
.fn-bl-pop, .fn-bl-sheet { position: absolute; z-index: 20; box-sizing: border-box; overflow-y: auto; padding: 8px; font: 13px sans-serif; color: var(--forma-text-normal, #222222); background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 6px; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15); }
.fn-bl-pop { width: 300px; max-height: 260px; }
.fn-bl-sheet { left: 0; right: 0; bottom: 0; max-height: 60%; border-radius: 12px 12px 0 0; padding-bottom: var(--fn-room, 24px); }
.fn-bl-head { font-weight: 600; margin-bottom: 4px; }
.fn-bl-group { margin: 8px 0 2px; font-size: 11px; color: var(--forma-text-muted, #5f6068); }
.fn-bl-item { box-sizing: border-box; min-height: 44px; padding: 4px 6px; border-radius: 4px; cursor: pointer; }
.fn-bl-item:hover, .fn-bl-item:focus { background: var(--forma-background-modifier-hover, rgba(128, 128, 128, 0.12)); outline: none; }
.fn-bl-title { font-weight: 600; }
.fn-bl-where { font-size: 11px; color: var(--forma-text-muted, #5f6068); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fn-bl-snippet { margin-top: 2px; font-size: 12px; }
.fn-page-linked { margin-top: 16px; padding-top: 8px; border-top: 1px solid var(--forma-background-modifier-border, #d8d8de); font: 14px sans-serif; }
.fn-preview { position: absolute; z-index: 25; box-sizing: border-box; width: max-content; min-width: 240px; max-width: 420px; overflow: auto; overscroll-behavior: contain; padding: 8px 10px; background: var(--forma-background-primary, #ffffff); border: 1px solid var(--forma-background-modifier-border, #d8d8de); border-radius: 8px; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28); color: var(--forma-text-normal, #222222); font: 13px/1.4 sans-serif; user-select: text; -webkit-user-select: text; cursor: default; }
.fn-preview-title { margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid var(--forma-background-modifier-border, #d8d8de); font-weight: 600; font-size: 14px; line-height: 1.3; overflow-wrap: anywhere; }
.fn-preview .fn-note { user-select: text; -webkit-user-select: text; }
.fn-preview .fn-note .fn-tw { max-width: 100%; overflow-x: auto; }
.fn-preview .fn-note .fn-pic, .fn-preview .fn-note .fn-pic .fn-img, .fn-preview .fn-note .fn-pic .fn-crop, .fn-preview .fn-note .fn-pic .fn-video { max-width: 100%; }
.fn-preview:not(.fn-editing) .fn-note .fn-box { pointer-events: none; }
.fn-preview.fn-editing { border-color: var(--forma-interactive-accent, #7b6cd9); }
.fn-preview .fn-editor-wrap { position: static; z-index: auto; transform: none; width: auto; }
.fn-preview .fn-note.fn-editor { cursor: text; }
/* The buttons and the crop frame of a picture typed in the window lie over the map's pane: over the window too. */
.fn-preview-typing > .fn-pic-bar, .fn-preview-typing > .fn-cropframe { z-index: 26; }
.fn-preview.fn-preview-cropping .fn-note .fn-pic > .fn-img { max-width: min(100%, var(--fn-crop-max, 100%)); }
.fn-page-linked > summary { min-height: 44px; display: flex; align-items: center; cursor: pointer; color: var(--forma-text-muted, #5f6068); }
`;

/**
 * Adds the styles to [doc] once (or refreshes them, after the plugin was updated without a restart). They go first in
 * the page's head, where styles.css used to load: a theme or CSS snippet with the same selectors still wins.
 */
export function ensureNoteStyles(doc: Document): void {
  const old = doc.getElementById(STYLE_ID);
  if (old) {
    if (old.textContent !== NOTE_CSS) old.textContent = NOTE_CSS;
    return;
  }
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = NOTE_CSS;
  doc.head.prepend(el);
}

/** Takes the styles out of [doc] (the plugin is unloaded). */
export function removeNoteStyles(doc: Document): void {
  doc.getElementById(STYLE_ID)?.remove();
}

const STYLE_ID = 'forma-note-styles';
