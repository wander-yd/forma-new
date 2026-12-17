// Tags on Nodes (design 2026-12-15, docs/design/tags.md, T1). A Tag is a trait that crosses branches ("waiting"). It is
// kept in XMind's own topic field `labels`, a list of words in the order they were added, so XMind and older Forma keep
// it. A tag follows Obsidian's spelling rules (no spaces, case does not matter); its colour comes from its name and is
// stored nowhere. Pure calculation: no page, no Obsidian.

import { BASE, FILLS, type Fill } from './note/fill';
import { RawTopic, attached, detachedOf } from './xmind';

const FIELD = 'labels';

/** A typed word as a tag name: a leading # (either width) is dropped, spaces and tabs become "-"; null when nothing is left or it is only digits (Obsidian: a tag needs a character that is not a digit). */
export function tagName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/^[#＃]+/, '').trim().replace(/[\s,，、]+/g, '-').replace(/^-+|-+$/g, '');
  return name === '' || /^[\d０-９]+$/.test(name) ? null : name;
}

/** What two spellings of one tag share: the name in lower case ("Urgent" and "urgent" are one tag); null when [raw] is no tag. */
export function tagKey(raw: unknown): string | null {
  const name = tagName(raw);
  return name === null ? null : name.toLowerCase();
}

/** The tags typed in one box, separated by commas (either width): named, without repeats (the first spelling stays). */
export function parseTags(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[,，、]/)) {
    const name = tagName(part);
    const key = name === null ? null : name.toLowerCase();
    if (name !== null && key !== null && !seen.has(key)) { seen.add(key); out.push(name); }
  }
  return out;
}

const listOf = (t: RawTopic): unknown[] | null => (Array.isArray(t[FIELD]) ? (t[FIELD] as unknown[]) : null);

/** A Node's tags in the order added, one per name whatever the case (the first spelling). Damaged values (not a list, not words) are no tags: a file always opens. */
export function tagsOf(t: RawTopic): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of listOf(t) ?? []) {
    const name = tagName(x);
    if (name !== null && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push(name); }
  }
  return out;
}

/**
 * Makes [names] the Node's tags. What stays keeps its place and spelling, new ones go last; what is in `labels` but is
 * not a tag (XMind's "2024", other values) is kept as it is. An empty list is not written. Returns whether it changed
 * (a different case alone is not a change).
 */
export function setTags(t: RawTopic, names: string[]): boolean {
  const want = new Map<string, string>();
  for (const n of names) { const name = tagName(n); if (name !== null && !want.has(name.toLowerCase())) want.set(name.toLowerCase(), name); }
  const old = listOf(t) ?? [];
  const out: unknown[] = [];
  const done = new Set<string>();
  for (const x of old) {
    const key = tagKey(x);
    if (key === null) out.push(x); // not a tag: kept
    else if (want.has(key) && !done.has(key)) { done.add(key); out.push(typeof x === 'string' && x === tagName(x) ? x : want.get(key)!); }
  }
  for (const [key, name] of want) if (!done.has(key)) out.push(name);
  // The same tags (case and repeats aside) is no change, so a file is not saved for nothing; a damaged field (not a list) is left alone unless there is a tag to write.
  const have = new Set(tagsOf(t).map((x) => x.toLowerCase()));
  if (Array.isArray(t[FIELD]) ? have.size === want.size && [...want.keys()].every((k) => have.has(k)) : want.size === 0) return false;
  if (out.length === 0) delete t[FIELD];
  else t[FIELD] = out;
  return true;
}

/** Adds a tag unless the Node has it (any case); false when nothing changed (also for a word that is no tag name). */
export function addTag(t: RawTopic, name: string): boolean {
  const n = tagName(name);
  return n !== null && setTags(t, [...tagsOf(t), n]);
}

/** Removes a tag (any case); false when the Node does not have it. */
export function removeTag(t: RawTopic, name: string): boolean {
  const key = tagKey(name);
  const have = tagsOf(t);
  return key !== null && have.some((x) => x.toLowerCase() === key) && setTags(t, have.filter((x) => x.toLowerCase() !== key));
}

/** The colour of a tag, one of the eight cell fills, from its lower-case name alone: the same in every file and on every device, nothing stored. */
export function tagColour(name: string): Fill {
  const key = tagKey(name) ?? name.toLowerCase();
  let h = 0x811c9dc5; // FNV-1a over the UTF-16 units: stable, and any language spreads over the colours
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return FILLS[h % FILLS.length];
}

/** The see-through tint of a tag's colour, as a CSS colour: the chip's fill on the map (the same hue as the cell fill of that name). */
export function tagTint(name: string): string {
  const [r, g, b] = BASE[tagColour(name)];
  return `rgba(${r}, ${g}, ${b}, 0.3)`;
}

/** One row of the tag list of a file. */
export interface TagUse { key: string; name: string; count: number }

/** Every tag used under [root] (floating branches too): one row per lower-case name, the first spelling found, how many Nodes have it, in the order first found. */
export function allTags(root: RawTopic): TagUse[] {
  const rows = new Map<string, TagUse>();
  const walk = (t: RawTopic): void => {
    for (const name of tagsOf(t)) {
      const key = name.toLowerCase();
      const row = rows.get(key);
      if (row) row.count++;
      else rows.set(key, { key, name, count: 1 });
    }
    for (const c of attached(t)) walk(c);
    for (const f of detachedOf(t)) walk(f);
  };
  walk(root);
  return [...rows.values()];
}

/** The names of the vault's tags ("#idea" as Obsidian lists them): spelled as a Forma tag, those that are no tag left out, without repeats. */
export function vaultNames(raw: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const name = tagName(r);
    if (name !== null && !seen.has(name.toLowerCase())) { seen.add(name.toLowerCase()); out.push(name); }
  }
  return out;
}

/** [uses] (Forma's tags, with counts) followed by the vault's tags [raw] that Forma does not have, with count 0: one list for both sides. */
export function withVaultTags(uses: TagUse[], raw: string[]): TagUse[] {
  const seen = new Set(uses.map((u) => u.key));
  const extra: TagUse[] = [];
  for (const name of vaultNames(raw)) {
    const key = name.toLowerCase();
    if (!seen.has(key)) { seen.add(key); extra.push({ key, name, count: 0 }); }
  }
  return [...uses, ...extra];
}

/** Can the sync merge treat [v] as a tag list? A list of words, or no field at all. */
export const isTagList = (v: unknown): v is string[] | undefined => v === undefined || (Array.isArray(v) && v.every((x) => typeof x === 'string'));

/**
 * The sync merge of a tag list changed on two devices: a set, without regard to case. What either side added is in, what
 * either side removed is out, so two devices that each added a tag keep both. One tag spelled two ways is one tag: the
 * base's spelling, else the side that was not changed last. The later side's order first. Undefined when nothing is left.
 */
export function mergeTagLists(base: string[] | undefined, mine: string[] | undefined, theirs: string[] | undefined, later: 'mine' | 'theirs'): string[] | undefined {
  const keyOf = (x: string): string => tagKey(x) ?? x.trim().toLowerCase(); // the same name as everywhere else ("my label" and "my-label" are one tag)
  const keys = (l: string[] | undefined): Set<string> => new Set((l ?? []).map(keyOf).filter((k) => k !== ''));
  const b = keys(base), m = keys(mine), t = keys(theirs);
  const final = new Set<string>();
  for (const k of [...b, ...m, ...t]) {
    const gone = (b.has(k) && !m.has(k)) || (b.has(k) && !t.has(k)); // removed by a side that had it
    if (!gone) final.add(k);
  }
  const lateList = (later === 'mine' ? mine : theirs) ?? [], earlyList = (later === 'mine' ? theirs : mine) ?? [];
  const spelling = new Map<string, string>();
  for (const l of [base ?? [], earlyList, lateList]) for (const x of l) if (!spelling.has(keyOf(x))) spelling.set(keyOf(x), x.trim());
  const out: string[] = [];
  for (const l of [lateList, earlyList]) for (const x of l) {
    const k = keyOf(x);
    if (k !== '' && final.has(k) && !out.some((y) => keyOf(y) === k)) out.push(spelling.get(k)!);
  }
  return out.length > 0 ? out : undefined;
}
