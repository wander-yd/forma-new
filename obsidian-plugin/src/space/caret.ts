// Where the caret of a plain text box is on screen, measured on a hidden copy of its text. Moved from mapview/notebox.ts
// so the shared space need not import a map module (F3).

/** Match both the wrapping and the zoom transform of the plain editor. */
function textareaMirror(input: HTMLTextAreaElement, parent: HTMLElement) {
  const mirror = input.ownerDocument.createElement('div');
  mirror.style.cssText = input.style.cssText;
  Object.assign(mirror.style, { visibility: 'hidden', pointerEvents: 'none', zIndex: '-1' });
  const text = input.ownerDocument.createTextNode(input.value);
  mirror.appendChild(text);
  parent.appendChild(mirror);
  return { mirror, text };
}

/** Measure only the active end of the selection. A whole tall textarea cannot fit on screen. */
export function textareaCaretRect(input: HTMLTextAreaElement, parent: HTMLElement): DOMRect {
  const { mirror, text } = textareaMirror(input, parent);
  try {
    const offset = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd;
    // Give the empty final line a measurable position too.
    text.appendData('\u200b');
    const range = input.ownerDocument.createRange();
    range.setStart(text, offset);
    range.collapse(true);
    return range.getBoundingClientRect();
  } finally {
    mirror.remove();
  }
}
