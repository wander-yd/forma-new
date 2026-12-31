// The saved settings as one list of fields (S6 of the standalone plan): what is kept, its default, and how a stored value
// is checked. The app reads its stored object (data.json in Obsidian) through `parsePrefs` and gets every field filled;
// the shell has no list of its own. No Obsidian, no page.

import { SavedKeys, parseKeys } from './formakeys';
import type { Mode } from './planner/app';
import type { Split } from './planner/clock';
import type { CategoryStyle } from './planner/colours';
import { COMMIT_PHRASE, Category, NamedTemplate, Weeks, normalizeWeeks, parseTemplates } from './planner/model';

export interface Prefs {
  /** The master map quick capture puts things in (vault path; '' = not picked yet). */
  captureMap: string;
  /** The id of its central Node: the map is found by it when its file was moved outside Obsidian (src/mastermap.ts). '' = not known yet. */
  captureMapId: string;
  /** A Forma file is renamed after its central Node (docs/design/file-name-follows-root.md, FN13). */
  fileFollowsRoot: boolean;
  /** Every .forma save also writes a read-only Markdown outline of the space for Obsidian's search (src/search/copies.ts). Off until the setting turns it on. */
  searchCopy: boolean;
  /** A pasted web address takes the page's title (src/linktitle.ts): Forma asks that site. */
  linkTitles: boolean;
  /** A trial: a door to a page selects the page's first Node, not its title (src/door.ts landingOf). Off until the setting turns it on. */
  doorsIntoPage: boolean;
  /** Keys in Forma: a command's own key, or null when cleared (src/formakeys.ts). Not listed: its default. */
  formaKeys: SavedKeys;
  plannerMode: Mode;
  plannerSplit: Split;
  plannerRules: string;
  plannerSquare: boolean;
  plannerQuarters: boolean;
  plannerActivities: boolean;
  plannerNumbers: boolean;
  plannerDebug: boolean;
  plannerTimeLabels: boolean;
  plannerPhrase: string;
  plannerTemplates: NamedTemplate[];
  plannerWeeks: Weeks;
  plannerFolder: string;
  plannerCategories: Partial<Record<Category, CategoryStyle>>;
}

/** Reads the stored object; anything missing or of the wrong kind gets its default. Tidies templates and week plans. */
export function parsePrefs(data: Record<string, unknown> | null | undefined): Prefs {
  const d = data ?? {};
  const m = normalizeWeeks(parseTemplates(d.plannerTemplates, d.plannerTemplate), d.plannerWeeks, d.plannerWeekdays);
  return {
    captureMap: typeof d.captureMap === 'string' ? d.captureMap : '',
    captureMapId: typeof d.captureMapId === 'string' ? d.captureMapId : '',
    fileFollowsRoot: d.fileFollowsRoot !== false, // on until the setting turns it off
    searchCopy: d.searchCopy === true, // off until the setting turns it on
    linkTitles: d.linkTitles !== false, // on until the setting turns it off
    doorsIntoPage: d.doorsIntoPage === true,
    formaKeys: parseKeys(d.formaKeys),
    plannerMode: d.plannerMode === 'dual' ? 'dual' : 'single',
    plannerSplit: d.plannerSplit === 'sunnight' ? 'sunnight' : 'ampm',
    plannerRules: typeof d.plannerRules === 'string' ? d.plannerRules : '',
    plannerSquare: d.plannerSquare === true, // ring until the ○/□ button picks the square
    plannerQuarters: d.plannerQuarters === true, // Hours view until the View panel picks Quarters
    plannerActivities: d.plannerActivities !== false, // shown until the Aa button hides them
    plannerNumbers: d.plannerNumbers === true, // hour numbers hidden until the # button turns them on
    plannerDebug: d.plannerDebug === true, // Settings → Debug readout
    plannerTimeLabels: d.plannerTimeLabels === true, // View panel → Time labels (off: rail with stops only)
    plannerPhrase: typeof d.plannerPhrase === 'string' ? d.plannerPhrase : COMMIT_PHRASE, // may be empty while being retyped
    plannerTemplates: m.ts,
    plannerWeeks: m.weeks,
    plannerFolder: typeof d.plannerFolder === 'string' && d.plannerFolder in m.weeks ? d.plannerFolder : Object.keys(m.weeks)[0],
    plannerCategories: d.plannerCategories && typeof d.plannerCategories === 'object' ? d.plannerCategories as Prefs['plannerCategories'] : {},
  };
}

/** The master map's path [captureMap] after the file (or a folder holding it) moved from [from] to [to] (FN15). */
export function followCapture(captureMap: string, from: string, to: string): string {
  if (captureMap === '' || from === '') return captureMap;
  if (captureMap === from) return to;
  return captureMap.startsWith(`${from}/`) ? to + captureMap.slice(from.length) : captureMap;
}
