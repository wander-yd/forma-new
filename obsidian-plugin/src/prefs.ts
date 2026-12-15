// The saved settings as one list of fields (S6 of the standalone plan): what is kept, its default, and how a stored value
// is checked. The app reads its stored object (data.json in Obsidian) through `parsePrefs` and gets every field filled;
// the shell has no list of its own. No Obsidian, no page.

import type { Mode } from './planner/app';
import type { Split } from './planner/clock';
import type { CategoryStyle } from './planner/colours';
import { Category, NamedTemplate, Weeks, normalizeWeeks, parseTemplates } from './planner/model';

export interface Prefs {
  /** The master map quick capture puts things in (vault path; '' = not picked yet). */
  captureMap: string;
  plannerMode: Mode;
  plannerSplit: Split;
  plannerRules: string;
  plannerSquare: boolean;
  plannerQuarters: boolean;
  plannerActivities: boolean;
  plannerNumbers: boolean;
  plannerDebug: boolean;
  plannerTimeLabels: boolean;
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
    plannerMode: d.plannerMode === 'dual' ? 'dual' : 'single',
    plannerSplit: d.plannerSplit === 'sunnight' ? 'sunnight' : 'ampm',
    plannerRules: typeof d.plannerRules === 'string' ? d.plannerRules : '',
    plannerSquare: d.plannerSquare === true, // ring until the ○/□ button picks the square
    plannerQuarters: d.plannerQuarters === true, // Hours view until the View panel picks Quarters
    plannerActivities: d.plannerActivities !== false, // shown until the Aa button hides them
    plannerNumbers: d.plannerNumbers === true, // hour numbers hidden until the # button turns them on
    plannerDebug: d.plannerDebug === true, // Settings → Debug readout
    plannerTimeLabels: d.plannerTimeLabels === true, // View panel → Time labels (off: rail with stops only)
    plannerTemplates: m.ts,
    plannerWeeks: m.weeks,
    plannerFolder: typeof d.plannerFolder === 'string' && d.plannerFolder in m.weeks ? d.plannerFolder : Object.keys(m.weeks)[0],
    plannerCategories: d.plannerCategories && typeof d.plannerCategories === 'object' ? d.plannerCategories as Prefs['plannerCategories'] : {},
  };
}
