// Copy the activity panel as "Deliverable Checkpoint" text (••• menu → Copy). Pure: no Obsidian, no DOM.
// One checkpoint per Quarter with a deliverable, at the Quarter's END time (Q 06–09 → "9am"); ticked if done.

import { Day, checkpointAt } from './model';

/** Lowercase 12h hour: 0 → "12am", 9 → "9am", 12 → "12pm", 21 → "9pm"; 24 wraps to "12am". */
export function hour12(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
}

/**
 * The text for `day` (a joined day: hours 24–47 are the next day's), listing the Quarters starting at `starts`
 * (the ones on the face) in time order, with `next` = the next day's Today field ('' or unset = left out).
 */
export function checkpointText(day: Day, starts: number[], next?: string): string {
  const lines = [
    'Deliverable Checkpoint. (Check if things are delivered by the checkpoint)',
    '',
    'Rule: Maximum 1 big, 1 medium, 1 small task a day',
    '',
    `Today Direction: ${(day.note ?? '').trim()}`,
    '',
    'Checkpoints:',
  ];
  for (const start of [...starts].sort((a, b) => a - b)) {
    const c = checkpointAt(day, start);
    if (c && c.deliverable.trim()) lines.push(`${c.done ? '[ ✅ ]' : '[  ]'} ${hour12(start + 3)} ${c.deliverable.trim()}`);
  }
  const n = (next ?? '').trim();
  if (n) lines.push('', `Next day: ${n}`);
  return lines.join('\n');
}
