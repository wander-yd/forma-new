// The clipboard formats note written by "Save clipboard formats to a note"
// (src/obsidian/clipboard-dump.ts). No Obsidian here, so it can be tested.

/** One clipboard format and its text ("(binary, n bytes)" for images and the like). */
export interface Format { type: string; text: string }

/** A Markdown note with each format in its own fenced block (fences are longer than any inside). */
export function formatsToMarkdown(formats: Format[], now = new Date()): string {
  const fence = (s: string): string => {
    let n = 3;
    while (s.includes('`'.repeat(n))) n++;
    return '`'.repeat(n);
  };
  const parts = [`Saved ${now.toISOString()}. ${formats.length} clipboard format(s): ${formats.map((f) => f.type).join(', ') || 'none'}.`];
  for (const f of formats) {
    const k = fence(f.text);
    parts.push(`## ${f.type}\n\n${k}\n${f.text}\n${k}`);
  }
  return parts.join('\n\n') + '\n';
}

