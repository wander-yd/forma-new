// Sample notes for the note <-> map round-trip tests (note.test.ts).
// Each one is text as it would be pasted or typed into a note box.
// Keep the text exactly as written: spaces, tabs and blank lines matter.

export interface NoteSample {
  name: string;
  text: string;
}

export const NOTE_SAMPLES: NoteSample[] = [
  { name: 'numbered list', text: '1. Apples\n2. Pears\n3. Plums' },
  { name: 'numbered list with a title line', text: 'Shopping\n1. Apples\n2. Pears\n3. Plums' },
  { name: 'bullet list with a title line', text: 'Packing\n- socks\n- shirts\n- charger' },
  { name: 'nested numbering (1. a. i.)', text: '1. Health\n\ta. Environment\n\tb. Physical health\n\t\ti. Diet\n\t\tii. Workout\n\tc. Mental health\n2. Study' },
  { name: 'blank line between list and paragraph', text: 'Shopping\n1. Milk\n2. Eggs\n\nRemember the bags' },
  { name: 'blank lines between list items', text: 'To do\n1. Call Sam\n\n2. Book flights\n\n3. Pay rent' },
  { name: 'indented lines without markers', text: 'Meeting\n    agenda\n        budget\n        hiring\n    actions' },
  { name: 'headings with a list', text: '# Plan\nintro line\n## Week 1\n- read\n- write\n## Week 2\n- test' },
  { name: 'heading with plain note lines', text: '# Ideas\nfirst thought\nsecond thought' },
  { name: 'plain paragraphs', text: 'Just a line\nanother line\n\nA new paragraph\nwith two lines' },
  { name: 'blank line right after the title', text: 'Title\n\nbody starts below a gap\nsecond line' },
  { name: 'mixed paragraphs and lists', text: 'Weekly plan\nI want to get a few things done this week.\n\nGroceries:\n- milk\n  semi-skimmed\n- eggs\n\nThe second paragraph is a sentence.\nIt has two lines.\n\nWork\n1. Email Sam\n2. Finish report\n\nA closing paragraph.' },
  { name: 'one line', text: 'Remember to call' },
  { name: 'list item with a wrapped continuation line', text: 'Steps\n1. Open the file\n   (it is in Documents)\n2. Save it' },
];

/** Blocks for "Paste as separate notes": two or more blank lines split. */
export const SEPARATE_SAMPLE = 'First note\nline two\n\n\nSecond note\n\nstill second\n\n\n\nThird';

/**
 * Notes with formatting, read as Markdown (markdown.test.ts). Real clipboard text where noted: copied 2026-12-11 by
 * the user and saved with "Save clipboard formats to a note".
 */
export const RICH_SAMPLES: NoteSample[] = [
  {
    name: 'ChatGPT table (its copy button gives Markdown)',
    text: 'Fares\n| Dates | Nights | Arrive before CNY | Fare we found |\n|---|---:|---:|---|\n'
      + '| Feb 3–9 | 6 | 3 days | **RM601** AirAsia, 5:30 pm return |\n'
      + '| Feb 2–9 | 7 | 4 days | **RM601** AirAsia, 5:30 pm return |\n'
      + '| Feb 3–17 | 14 | 3 days | **RM599** Firefly return at 6:50 am, or **RM601** AirAsia at 5:30 pm |\n'
      + '| Jan 30–Feb 13 | 14 | 1 week | **RM601** AirAsia at 7:00 am, or **RM654** at 4:00 pm |\n'
      + '| **Jan 30–Feb 20** | **21** | **1 week** | **RM559** Firefly return at 6:50 am, or **RM601** AirAsia at 4:00 pm |\n'
      + '| Jan 30–Feb 27 | 28 | 1 week | **RM599** Firefly return at 6:50 am, or **RM601** AirAsia at 4:00 pm |\n'
      + '| Jan 23–Feb 20 | 28 | 2 weeks | **RM536** Firefly return at 6:50 am, or **RM578** AirAsia at 4:00 pm |',
  },
  {
    name: 'OneNote plain text (tabs, 1. a. nesting, a table as tab-separated lines)',
    text: 'Final Deliverable\n\t1. Toolkit Prototype\n\t2. Module Draft\n\t3. Manual\n\t4. Documented shared decision log\n\n'
      + 'Milestones\n\t1. an initial prototype\n\t\ta. Mood board\n\t\tb. Material board\n\t2. a revised working prototype\n'
      + '\t\ta. Revised working prototype\n\t\tb. Module draft\n\nGantt Chart\n\nTask\tW1\tW2\tW3\nan initial prototype\t\t\t',
  },
  {
    name: 'every inline format',
    text: 'Styles\n**bold** and *italic* and ==highlight== and ~~gone~~ and <u>under</u> and `code *here*` and [a link](https://example.com)',
  },
  { name: 'literal stars and underscores', text: '5 * 3 * 2 = 30\nsnake_case_name and **not closed\n#tag is not a heading' },
  { name: 'headings, checkboxes and bullets of every kind', text: '# Plan\n## Today\n- [ ] call Sam\n- [x] pay rent\n* star\n+ plus\n• dot\n\to\tWord level 2\n\t\t§\tWord level 3' },
  { name: 'numbers with brackets and letters', text: 'Steps\n1) one\n2) two\n(a) first\n(b) second\nA. big\nB. bigger\nI. roman\nII. Roman two' },
  { name: 'code block with list-like lines', text: 'Code\n```js\n- not a list\n# not a heading\n```\nafter' },
  { name: 'escaped markers', text: '1\\. not a list\n\\# not a heading\n\\*not italic\\*' },
  { name: 'table with a pipe and a line break in a cell', text: '| a | b |\n| :-: | :-- |\n| x \\| y | one<br>two |' },
  { name: 'trailing spaces and blank lines kept', text: 'Title  \n\n\n  indented text\n\n- item  ' },
  {
    name: 'attachments: images, a video, a PDF page, sizes, an alias, a list around them',
    text: 'Trip\n![[Pasted image 20261211173507.png]]\n![[map.png|300]]\n![[photo.jpg|300x200]]\n![[clip.mp4|my clip|640x360]]\n![[Files/ticket.pdf#page=2]]\n- item\n\t![[inside.png|120]]\n- next\nafter ![[inline.png]] stays text',
  },
];
