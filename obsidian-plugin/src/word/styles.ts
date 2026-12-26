// The looks of the Word screen (viewer.ts): [CSS] for its bars, [PAPER_CSS] inside the file's own page, where Obsidian's
// looks do not reach and the file's styles stay.

export const CSS = `
.fn-word { position: relative; display: flex; flex-direction: column; width: 100%; height: 100%; overflow: hidden; background: var(--forma-background-secondary, #e9e9ec); color: var(--forma-text-normal, #222); font: 14px var(--forma-font-interface, sans-serif); }
.fn-word:focus { outline: none; }
.fn-word-head, .fn-word-bar { display: flex; flex: none; align-items: center; gap: 4px; padding: 2px 8px; background: var(--forma-background-primary, #fff); }
.fn-word-bar { justify-content: center; border-top: 1px solid var(--forma-background-modifier-border, #ddd); }
.fn-word-bar[hidden] { display: none; }
.fn-word-bar > input { flex: 1; min-width: 0; max-width: 320px; height: 36px; font-size: 16px; }
.fn-word-count { min-width: 64px; text-align: center; color: var(--forma-text-muted, #666); white-space: nowrap; }
.fn-word-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; padding: 0 8px; }
.fn-word .fn-word-btn { display: flex; flex: none; align-items: center; justify-content: center; width: 44px; height: 44px; margin: 0; padding: 0; border: none; border-radius: 8px; background: transparent; box-shadow: none; color: inherit; font-size: 16px; cursor: pointer; }
.fn-word .fn-word-btn:hover { background: var(--forma-background-modifier-hover, rgba(0,0,0,0.07)); }
.fn-word-btn svg { width: 20px; height: 20px; }
.fn-word-area { position: relative; flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; }
.fn-word-paper { display: block; contain: paint; min-height: 100%; }
.fn-word:not(.fn-word-phone) .fn-word-paper { width: max-content; min-width: 100%; }
.fn-word-phone .fn-word-bar > input { height: 44px; }
.fn-word-phone .fn-word-area, .fn-word-phone .fn-word-paper { background: #fff; }
.fn-word-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 24px; color: var(--forma-text-muted, #666); text-align: center; }
.fn-word-msg[hidden] { display: none; }
.fn-word-screen { position: absolute; inset: 0; z-index: 50; }
`;

export const PAPER_CSS = `
.fn-word-zoom { color: #000; font: 11pt sans-serif; line-height: normal; letter-spacing: normal; text-align: left; white-space: normal; user-select: text; -webkit-user-select: text; }
.fn-word-zoom .docx-wrapper { background: transparent; padding: 16px; display: block; }
.fn-word-zoom .docx-wrapper > section.docx { margin: 0 auto 16px; }
.fn-word-zoom [role="link"] { color: #2a63c5; text-decoration: underline; cursor: pointer; }
.fn-word-zoom .fn-word-missing { display: inline-block; margin: 2px 0; padding: 4px 8px; border: 1px dashed #999; border-radius: 4px; background: #f4f4f4; color: #555; font: italic 13px sans-serif; text-indent: 0; }
.fn-word-zoom ins { color: #1a6b2f; }
.fn-word-zoom del { color: #b3261e; }
.fn-word-zoom .docx-comment-ref { cursor: pointer; padding: 0 2px; }
.fn-word-zoom .docx-comment-ref:hover ~ .docx-comment-popover { display: none; }
.fn-word-zoom .docx-comment-popover.fn-open, .fn-word-zoom .docx-comment-ref:hover ~ .docx-comment-popover.fn-open { display: block; position: static; box-sizing: border-box; max-width: 100%; margin: 4px 0; border: 1px solid #ccc; font-size: 13px; text-align: left; text-indent: 0; }
.fn-word-narrow .docx-wrapper { padding: 0; }
.fn-word-narrow .docx-comment-ref { padding: 14px; margin: 0 -12px; }
.fn-word-narrow .docx-wrapper > section.docx { display: block; box-sizing: border-box; width: auto !important; min-height: 0 !important; margin: 0; padding: 16px !important; box-shadow: none; overflow: visible; }
.fn-word-narrow .docx-wrapper > section.docx + section.docx { padding-top: 0 !important; }
.fn-word-narrow article { column-count: auto !important; }
.fn-word-narrow img { max-width: 100%; height: auto !important; }
.fn-word-narrow .docx-wrapper div:not(.fn-word-wide) { max-width: 100%; height: auto !important; }
.fn-word-narrow .fn-word-float { position: static !important; width: auto !important; height: auto !important; left: auto !important; top: auto !important; }
.fn-word-narrow .fn-word-wide { overflow-x: auto; }
.fn-word-narrow .fn-word-wide > table { margin-left: 0 !important; margin-right: 0 !important; }
.fn-word-narrow p { overflow-wrap: break-word; }
`;
