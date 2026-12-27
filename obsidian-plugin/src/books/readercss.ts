// The looks of the reader (reader.ts), put into the page it is in.

import { MARK_CSS } from './marktools';

const STYLE_ID = 'forma-book-styles';

const CSS = `
.fn-book { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background: var(--forma-background-primary, #fff); color: var(--forma-text-normal, #222); }
.fn-book:focus { outline: none; }
.fn-book-head, .fn-book-foot { display: flex; flex: none; align-items: center; gap: 4px; padding: 2px 8px; font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-foot { justify-content: center; }
.fn-book-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; color: var(--forma-text-muted, #666); }
.fn-book-where { min-width: 160px; text-align: center; color: var(--forma-text-muted, #666); }
.fn-book .fn-book-btn { display: flex; flex: none; align-items: center; justify-content: center; min-width: 44px; height: 44px; margin: 0; padding: 0 8px; border: none; border-radius: 8px; background: transparent; box-shadow: none; color: inherit; font-size: 16px; cursor: pointer; }
.fn-book .fn-book-btn:hover { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.07)); }
.fn-book .fn-book-btn:disabled { opacity: 0.35; cursor: default; }
.fn-book-btn svg { width: 20px; height: 20px; }
.fn-book-bar { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 2px 8px; background: var(--forma-background-secondary, #f3f3f3); font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-bar[hidden] { display: none; }
.fn-book .fn-book-bar > .fn-book-btn[data-book="go"], .fn-book .fn-book-bar > .fn-book-btn[data-book="back"], .fn-book .fn-book-bar > .fn-book-btn[data-book="elsewhere"] { border: 1px solid var(--forma-background-modifier-border, #ccc); height: 36px; font-size: 14px; }
.fn-book-area { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.fn-book-frame { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); overflow: hidden; }
.fn-book-flow { column-fill: auto; font-family: var(--forma-font-text, serif); line-height: 1.65; overflow-wrap: break-word; user-select: text; -webkit-user-select: text; }
.fn-book-flow img { max-width: 100%; max-height: var(--fn-page-h); height: auto; object-fit: contain; }
.fn-book-flow table { max-width: 100%; border-collapse: collapse; }
.fn-book-flow td, .fn-book-flow th { border: 1px solid var(--forma-background-modifier-border, #ccc); padding: 2px 6px; }
.fn-book-flow pre { white-space: pre-wrap; }
.fn-book-flow [role="link"] { color: var(--forma-text-accent, #2a63c5); text-decoration: underline; cursor: pointer; }
.fn-book-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; color: var(--forma-text-muted, #666); text-align: center; pointer-events: none; }
.fn-book-msg[hidden] { display: none; }
.fn-book-panel { position: absolute; top: 0; bottom: 0; left: 0; z-index: 2; display: flex; flex-direction: column; width: min(340px, 100%); overflow: hidden; background: var(--forma-background-secondary, #f3f3f3); box-shadow: 2px 0 12px rgba(0,0,0,0.2); font: 14px var(--forma-font-interface, sans-serif); }
.fn-book-panel[hidden] { display: none; }
.fn-book-panel input { flex: none; margin: 8px; height: 36px; font-size: 16px; }
.fn-book-list { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 8px 16px; }
.fn-book .fn-book-line { display: block; width: 100%; min-height: 36px; height: auto; margin: 0; padding: 6px 8px; border: none; border-radius: 6px; background: transparent; box-shadow: none; color: inherit; text-align: left; white-space: normal; font: inherit; cursor: pointer; }
.fn-book .fn-book-line:hover { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.07)); }
.fn-book .fn-book-line[aria-current="true"] { font-weight: 600; }
.fn-book .fn-book-line:disabled { opacity: 0.6; cursor: default; }
.fn-book-line small { display: block; color: var(--forma-text-muted, #666); }
.fn-book-note { padding: 6px 8px; color: var(--forma-text-muted, #666); }
.fn-book-sizes { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 12px; }
${MARK_CSS}`;

/** Puts them in [doc], or what a later Forma changed in them. */
export function ensureStyles(doc: Document): void {
  let el = doc.getElementById(STYLE_ID);
  if (!el) {
    el = doc.createElement('style');
    el.id = STYLE_ID;
    doc.head.appendChild(el);
  }
  if (el.textContent !== CSS) el.textContent = CSS;
}
