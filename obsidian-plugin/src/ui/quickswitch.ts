// The Quick switch box (docs/design/search.md): type part of a name, Enter or a tap goes to that space, Node or note
// box; with nothing typed it lists the places visited lately. The shared picker (ui/picker.ts) in the search box's
// look (rows of 44 px or more, full width on a phone). What is listed is src/search/quick.ts.

import { openPicker } from './picker';
import { appendMarked } from './marked';
import { QuickRow, QuickSources, quickRows } from '../search/quick';

export interface QuickAsk {
  /** Everything known at once: the files, the places visited, the space it was opened from (and its Nodes as they are now). */
  now: QuickSources;
  /** The Nodes of the other Forma files (read once per version of a file). */
  others(): Promise<QuickSources['spaces']>;
  /** Runs after the box has closed. */
  onGo(to: { path: string; id?: string }): void;
}

/** Opens the box in [doc]. Names of spaces can be typed at once; the Nodes of the other files join when they are read. */
export function openQuickSwitch(doc: Document, ask: QuickAsk): void {
  const src: QuickSources = { ...ask.now, spaces: [...ask.now.spaces] };
  let reading = true;
  let typed = false;
  openPicker<QuickRow>(doc, {
    placeholder: 'Go to a space or Node',
    className: 'forma-search forma-quick',
    suggest: (q) => { typed = q.trim() !== ''; return quickRows(q, src); },
    extras(_el, refresh) {
      const done = (): void => { reading = false; refresh(); };
      void ask.others().then((read) => { src.spaces.push(...read); done(); }, done);
    },
    active: () => true,
    get empty() { return !typed ? 'Type a name to go to a space or Node' : reading ? 'Reading your spaces…' : 'Nothing found'; },
    render(row, el) {
      el.classList.add('forma-search-row');
      el.dataset.path = row.path;
      if (row.id !== undefined) el.dataset.id = row.id;
      const title = el.appendChild(doc.createElement('div'));
      title.className = 'forma-search-title';
      appendMarked(doc, title, row.title, row.titleMarks);
      const detail = el.appendChild(doc.createElement('div'));
      detail.className = 'forma-search-trail';
      detail.textContent = row.detail;
    },
    onPick: (row) => ask.onGo(row.id === undefined ? { path: row.path } : { path: row.path, id: row.id }),
  });
}
