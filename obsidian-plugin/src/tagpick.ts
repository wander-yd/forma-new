// What the tag box (Tags…) lists for the Nodes picked (design 2026-12-15, docs/design/tags.md, T2): the tags already used,
// this file's first and then the other Forma files', narrowed by what is typed, each ticked when all, some or none of the
// picked Nodes have it, and a row to make the typed word a new tag. Pure calculation: no page, no Obsidian.

import type { RawTopic } from './xmind';
import { allTags, tagKey, tagName, tagsOf } from './tags';

/** One row of the tag box. [have]: how many of the picked Nodes carry the tag. */
export interface TagRow {
  name: string;
  key: string;
  have: 'all' | 'some' | 'none';
  /** The typed word, not used yet: a click makes it a tag. */
  isNew?: true;
}

/**
 * The rows for [query] over the Nodes [selected]. [root]: the file's top Node (its tags, most used first, the order
 * found within the same count). [others]: tags of the other Forma files. A word typed that is no tag yet comes first
 * (when it can be a tag at all), an exact match before the rest.
 */
export function tagRows(root: RawTopic, selected: RawTopic[], others: string[], query: string): TagRow[] {
  const haves = selected.map((t) => new Set(tagsOf(t).map((x) => x.toLowerCase())));
  const state = (key: string): TagRow['have'] => {
    const n = haves.filter((h) => h.has(key)).length;
    return n === 0 ? 'none' : n === haves.length ? 'all' : 'some';
  };
  const seen = new Set<string>();
  const used: { name: string; key: string }[] = [];
  const mine = allTags(root).map((u, i) => ({ u, i })).sort((a, b) => b.u.count - a.u.count || a.i - b.i).map((x) => x.u);
  for (const u of mine) if (!seen.has(u.key)) { seen.add(u.key); used.push({ name: u.name, key: u.key }); }
  for (const name of others) {
    const key = tagKey(name);
    if (key !== null && !seen.has(key)) { seen.add(key); used.push({ name: tagName(name)!, key }); }
  }
  // What is typed, spelled like a tag (a # dropped, spaces as dashes): it narrows the list, and is the new tag when it can be one.
  const q = query.trim().replace(/^[#＃]+/, '').trim().replace(/[\s,，、]+/g, '-').toLowerCase();
  const typed = q !== '';
  const fresh = tagName(query);
  const rows = used
    .filter((u) => !typed || u.key.includes(q))
    .map((u): TagRow => ({ name: u.name, key: u.key, have: state(u.key) }));
  const exact = rows.findIndex((r) => r.key === q);
  if (exact > 0) rows.unshift(...rows.splice(exact, 1));
  if (fresh !== null && exact < 0) rows.unshift({ name: fresh, key: fresh.toLowerCase(), have: 'none', isNew: true });
  return rows;
}
