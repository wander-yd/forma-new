// Copy / paste rules (src/paste.ts). Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { RawSheet, RawTopic, attached, findTopic } from './xmind';
import { setNoteText } from './note/model';
import { textToNote } from './note';
import {
  copyTopics, cut, duplicate, paste, materialize, topLevelSelection,
  clipSourceText, clipToText, clipToPlain, textToClip, TopicClipboard, walk, pasteFloating, DUPLICATE_FLOATING_OFFSET, outlineText,
} from './paste';
import { childPicture, hasFileKey } from './attach/free';
import { drawnPlace, layoutTree } from './layout';

function sheet(): RawSheet {
  // root
  //   a (a1 (a1x), a2)    relationship a1x -> a2, and a1 -> b
  //   b
  //   c (folded: c1)      c has a summary label "s" over c1
  return {
    id: 's',
    rootTopic: {
      id: 'root',
      title: 'Root',
      children: {
        attached: [
          {
            id: 'a', title: 'A', structureClass: 'org.xmind.ui.logic.right',
            children: { attached: [
              { id: 'a1', title: 'A1', children: { attached: [{ id: 'a1x', title: 'A1x' }] } },
              { id: 'a2', title: 'A2' },
            ] },
          },
          { id: 'b', title: 'B' },
          {
            id: 'c', title: 'C', branch: 'folded',
            summaries: [{ id: 'sum', range: '(0,0)', topicId: 's' }],
            children: { attached: [{ id: 'c1', title: 'C1' }], summary: [{ id: 's', title: 'S' }] },
          },
        ],
      },
    },
    relationships: [
      { id: 'r1', end1Id: 'a1x', end2Id: 'a2' },
      { id: 'r2', end1Id: 'a1', end2Id: 'b' },
    ],
  };
}
const ids = (t: RawTopic): string[] => attached(t).map((c) => c.id);
const titles = (t: RawTopic): string[] => attached(t).map((c) => c.title ?? '');

// topLevelSelection: children of a selected topic are skipped, document order
{
  const s = sheet();
  assert.deepEqual(topLevelSelection(s.rootTopic, ['b', 'a1x', 'a']).map((t) => t.id), ['a', 'b']);
}
console.log('ok - topLevelSelection');

// copyTopics: whole branch, only relationships inside it
{
  const s = sheet();
  const clip = copyTopics(s, ['a']);
  assert.equal(clip.topics.length, 1);
  assert.deepEqual([...walk(clip.topics[0])].map((t) => t.id), ['a', 'a1', 'a1x', 'a2']);
  assert.deepEqual(clip.relationships.map((r) => r.id), ['r1'], 'a1 -> b leaves the branch');
  clip.topics[0].title = 'changed';
  assert.equal(findTopic(s.rootTopic, 'a')!.title, 'A', 'the clip is a copy');
}
console.log('ok - copyTopics');

// materialize: new ids everywhere, relationships and summaries remapped, layout cleared
{
  const s = sheet();
  const m = materialize(copyTopics(s, ['a', 'c']));
  const all = m.topics.flatMap((t) => [...walk(t)]);
  for (const t of all) assert.ok(!findTopic(s.rootTopic, t.id), `fresh id for ${t.title}`);
  assert.equal(m.topics[0].structureClass, undefined);
  const byTitle = new Map(all.map((t) => [t.title, t.id]));
  assert.deepEqual(m.relationships[0].end1Id, byTitle.get('A1x'));
  assert.deepEqual(m.relationships[0].end2Id, byTitle.get('A2'));
  const sum = (m.topics[1].summaries as Record<string, unknown>[])[0];
  assert.equal(sum.topicId, byTitle.get('S'));
  assert.notEqual(sum.id, 'sum');
}
console.log('ok - materialize');

// materialize: the ids a folded note keeps (formaKeep) are new in a copy too, so two copies never share them (V1, A8)
{
  const kept = (id: string): Record<string, unknown> => ({
    v: 1,
    lines: [{ n: 0, h: 'x', id }, { n: 1, h: 'y', id: 'k1', task: { sprint: 'now' }, title: 'Email' }],
    orphans: [{ n: -1, h: 'z', id: 'k2', title: 'Old', of: 'k1' }],
    links: [{ id: 'r1', end1Id: 'k1', end2Id: 'k2' }, { id: 'r2', end1Id: 'k1', end2Id: 'outside' }],
  });
  const s: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'R', children: { detached: [{ id: 'note', title: 'Note', formaKeep: kept('note') }] } } } as unknown as RawSheet;
  const a = materialize(copyTopics(s, ['note'])).topics[0];
  const b = materialize(copyTopics(s, ['note'])).topics[0];
  const idsOf = (t: RawTopic): string[] => {
    const k = t.formaKeep as { lines: { id: string }[]; orphans: { id: string }[] };
    return [...k.lines, ...k.orphans].map((r) => r.id);
  };
  const orig = new Set(['note', 'k1', 'k2']);
  for (const id of [...idsOf(a), ...idsOf(b)]) assert.ok(!orig.has(id), 'a kept id is new');
  assert.equal(idsOf(a).filter((id) => idsOf(b).includes(id)).length, 0, 'two copies share no kept id');
  const ka = a.formaKeep as { lines: { id: string; of?: string }[]; orphans: { of?: string }[]; links: Record<string, string>[] };
  assert.equal(ka.lines[0].id, a.id, 'the line of the note itself has the copy\'s id');
  assert.equal(ka.orphans[0].of, ka.lines[1].id, 'what points at a kept id follows it');
  assert.equal(ka.links[0].end1Id, ka.lines[1].id);
  assert.equal(ka.links[0].end2Id, (ka as unknown as { orphans: { id: string }[] }).orphans[0].id);
  assert.equal(ka.links.length, 1, 'a line to a thing outside the copy stays with the original (connectors.md: one end copied, no line)');
  // A record that was folded itself carries orphans: those ids are new too. A cut paste that keeps ids leaves them alone.
  const nested = (): RawSheet => ({ id: 's', rootTopic: { id: 'root', title: 'R', children: { detached: [{ id: 'note', title: 'Note', formaKeep: { v: 1, lines: [{ n: 0, h: 'x', id: 'note', fold: { orphans: [{ n: -1, h: 'q', id: 'deep' }] } }] } }] } } } as unknown as RawSheet);
  const deep = (t: RawTopic): string => ((t.formaKeep as { lines: { fold: { orphans: { id: string }[] } }[] }).lines[0].fold.orphans[0].id);
  assert.notEqual(deep(materialize(copyTopics(nested(), ['note'])).topics[0]), 'deep', 'ids inside a folded record are new');
  const cutSheet = nested();
  const clip = copyTopics(cutSheet, ['note']);
  clip.keepIds = true;
  const same = materialize(clip, { id: 's2', rootTopic: { id: 'root', title: 'R' } } as unknown as RawSheet).topics[0];
  assert.equal(deep(same), 'deep', 'a cut paste keeps the kept ids');
  assert.equal(same.id, 'note');
  assert.deepEqual(kept('note'), (s.rootTopic.children!.detached as RawTopic[])[0].formaKeep, 'the copied note is not changed');
}
console.log('ok - materialize: kept ids are new');

// paste: last children of each selected topic, unfolds, returns the new ids
{
  const s = sheet();
  const clip = copyTopics(s, ['a1']);
  const pasted = paste(s, ['b', 'c'], clip);
  assert.equal(pasted.length, 2);
  assert.deepEqual(titles(findTopic(s.rootTopic, 'b')!), ['A1']);
  assert.deepEqual(titles(findTopic(s.rootTopic, 'c')!), ['C1', 'A1']);
  assert.equal(findTopic(s.rootTopic, 'c')!.branch, undefined, 'unfolded');
  // Pasting twice gives different ids.
  const again = paste(s, ['b'], clip);
  assert.notEqual(again[0], pasted[0]);
  assert.deepEqual(paste(s, [], clip), [], 'nothing selected: nothing pasted (no floating topics yet)');
}
console.log('ok - paste');

// A paste onto the Node of a summary goes under it, as onto any Node (boundary-summary.md section 15; Xmind hands it to the parent).
{
  const s = sheet();
  const [made] = paste(s, ['s'], copyTopics(s, ['a1']));
  assert.equal(findTopic(s.rootTopic, 's')!.children!.attached![0].id, made);
}
console.log('ok - paste under a summary');

// cut: removes the branch, keeps the root, drops dangling relationships
{
  const s = sheet();
  const clip = cut(s, ['a1', 'root']);
  assert.deepEqual(clip.topics.map((t) => t.id), ['a1']);
  assert.deepEqual(ids(findTopic(s.rootTopic, 'a')!), ['a2']);
  assert.ok(findTopic(s.rootTopic, 'root'));
  assert.deepEqual((s.relationships as Record<string, unknown>[]).map((r) => r.id), []);
  paste(s, ['b'], clip);
  assert.deepEqual(titles(findTopic(s.rootTopic, 'b')!), ['A1']);
}
console.log('ok - cut');

// duplicate: copy right after the original; root is not duplicated
{
  const s = sheet();
  const d = duplicate(s, ['a1', 'root']);
  assert.equal(d.length, 1);
  assert.deepEqual(titles(findTopic(s.rootTopic, 'a')!), ['A1', 'A1', 'A2']);
  assert.notEqual(ids(findTopic(s.rootTopic, 'a')!)[1], 'a1');
  assert.equal((s.relationships as unknown[]).length, 2, 'a1 -> b is not inside the copy');
}
console.log('ok - duplicate');

// plain text both ways
{
  const s = sheet();
  assert.equal(clipToText(copyTopics(s, ['a'])), 'A\n\tA1\n\t\tA1x\n\tA2');
  // A Node in the map with a note of its own is copied as its title (only a floating note box copies its whole text).
  const leaf = findTopic(s.rootTopic, 'b')!;
  leaf.notes = { plain: { content: 'details' } };
  assert.equal(clipToText(copyTopics(s, ['b'])), 'B');
  // Smart paste nests by indent (more in outline.test.ts).
  const c = textToClip('- one\n\n  2. two\r\n• three\n   ');
  assert.deepEqual(c.topics.map((t) => t.title), ['one', 'three']);
  assert.deepEqual(attached(c.topics[0]).map((t) => t.title), ['two']);
}
console.log('ok - plain text');

// TopicClipboard: our own copy while the system text is ours, else text
{
  const s = sheet();
  const cb = new TopicClipboard();
  const clip = copyTopics(s, ['a']);
  const text = cb.put(clip);
  assert.equal(cb.get(text), clip, 'same text: full copy (keeps relationships, notes...)');
  assert.deepEqual(cb.get('x\n- y')!.topics.map((t) => t.title), ['x']);
  assert.deepEqual(cb.get('x\ny', true)!.topics.map((t) => t.title), ['x'], 'on empty space: one note');
  assert.equal(cb.get(text, true), clip, 'our own copy stays topics on empty space too');
  assert.equal(cb.get(null), clip, 'clipboard unreadable: fall back to our copy');
}
console.log('ok - TopicClipboard');

// Floating topics: paste on empty space, duplicate, cut
{
  const s = sheet();
  const clip = copyTopics(s, ['a1']);
  const made = pasteFloating(s, { topics: [...clip.topics, { id: 'zz', title: 'Z' }], relationships: [] }, { x: 120.4, y: -50 });
  const det = s.rootTopic.children!.detached as RawTopic[];
  assert.deepEqual(det.map((t) => t.id), made);
  assert.deepEqual(det.map((t) => t.position), [{ x: 120, y: -50 }, { x: 140, y: -30 }]);
  assert.ok(findTopic(s.rootTopic, made[0]));
  const dup = duplicate(s, [made[0]]);
  assert.deepEqual((s.rootTopic.children!.detached as RawTopic[]).map((t) => t.id), [made[0], dup[0], made[1]]);
  assert.deepEqual(findTopic(s.rootTopic, dup[0])!.position, { x: 120, y: -50 + DUPLICATE_FLOATING_OFFSET });
  cut(s, [made[1]]);
  assert.equal(findTopic(s.rootTopic, made[1]), null);
}
console.log('ok - floating paste / duplicate / cut');

// A cut keeps the ids of what it took, so links to it (and its relationships) still find it when it is pasted back
// into the same file. Only the first paste: every later one is a copy with new ids.
{
  const s = sheet();
  const clip = cut(s, ['a1']);
  const made = paste(s, ['b'], clip);
  assert.deepEqual(made, ['a1'], 'pasted with the ids it had');
  assert.ok(findTopic(s.rootTopic, 'a1x'), 'also the ones below');
  assert.equal(findTopic(findTopic(s.rootTopic, 'b')!, 'a1x')?.title, 'A1x');
  const again = paste(s, ['a'], clip);
  assert.notEqual(again[0], 'a1', 'the second paste is a copy');
  const ids = [...walk(s.rootTopic)].map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
}
// Cut, then undo, then paste: the ids are in the file again, so the paste is a copy.
{
  const s = sheet();
  const before = structuredClone(s);
  const clip = cut(s, ['a1']);
  const restored = structuredClone(before); // what undo gives back
  const made = paste(restored, ['b'], clip);
  assert.notEqual(made[0], 'a1');
  const ids = [...walk(restored.rootTopic)].map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
}
// A cut pasted on empty space keeps ids too; a copy never does.
{
  const s = sheet();
  const clip = cut(s, ['b']);
  assert.deepEqual(pasteFloating(s, clip, { x: 0, y: 0 }), ['b']);
  const c = copyTopics(s, ['a']);
  assert.notEqual(paste(s, ['c'], c)[0], 'a', 'a copy gets new ids');
}
console.log('ok - cut keeps ids');

// A copy of a note box has no line ids; a Node whose title only looks like one keeps its title.
{
  const mk = (id: string, title: string, text?: string): RawTopic => {
    const t: RawTopic = { id, title };
    if (text) setNoteText(t, text);
    return t;
  };
  const s = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [mk('plan', 'Plan ^2024')], detached: [mk('nb', 'Trip ^k3x9ab', 'Trip ^k3x9ab\nline ^zzzz99')] } } } as unknown as RawSheet;
  const out = materialize(copyTopics(s, ['plan', 'nb']));
  assert.equal(out.topics[0].title, 'Plan ^2024');
  assert.equal(out.topics[1].title, 'Trip');
}
console.log('ok - copies drop line ids of notes only');
{
  // A Node made from a note keeps the note's lines in its title: a copy drops their ids too.
  const made = { id: 'made', title: 'Trip\nBook the flight ^k3x9ab', formaNote: false, position: { x: 0, y: 0 } } as RawTopic;
  const s = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [made] } } } as unknown as RawSheet;
  assert.equal(materialize(copyTopics(s, ['made'])).topics[0].title, 'Trip\nBook the flight');
}
console.log('ok - a copy of a Node made from a note has no line ids');

// A picture line pasted under a Node (Ctrl+X of a picture in a note box, then paste on a Node) is a picture Node that
// shows the picture, not a Node whose title is the raw ![[...]] text. Other lines stay plain Nodes.
{
  const s = sheet();
  const [pic] = paste(s, ['b'], textToClip('![[Pasted image 1.png|157x262]]')).map((id) => findTopic(s.rootTopic, id)!);
  assert.ok(childPicture(pic), 'a line that is only a picture becomes a picture Node');
  assert.equal(pic.title, '![[Pasted image 1.png|157x262]]');
  // A list (an outline) with a picture line in it: only that line is a picture Node.
  const [list] = paste(s, ['b'], textToClip('- Trip\n  - ![[a.png]]\n  - words ![[a.png]] more')).map((id) => findTopic(s.rootTopic, id)!);
  const [leaf, mixed] = attached(list);
  assert.ok(childPicture(leaf), 'a picture line in an outline is a picture Node');
  assert.ok(!hasFileKey(mixed) && !hasFileKey(list), 'a line with words, or one with children, is a plain Node');
  // A copy of that Node pasted again is still a picture Node.
  const again = paste(s, ['c'], copyTopics(s, [pic.id])).map((id) => findTopic(s.rootTopic, id)!);
  assert.ok(childPicture(again[0]), 'a copy of it shows the picture too');
}
// On empty space a note box that holds only a picture stays a note box (it draws the picture itself); under a Node it
// is a plain Node, so it shows the picture as a picture Node. A picture Node pasted on empty space is marked too.
{
  const s = sheet();
  const note = textToNote('![[a.png|100x50]]');
  note.id = 'only';
  note.position = { x: 0, y: 0 };
  s.rootTopic.children!.detached = [note];
  const [kept] = pasteFloating(s, copyTopics(s, ['only']), { x: 5, y: 6 }).map((id) => findTopic(s.rootTopic, id)!);
  assert.ok(!hasFileKey(kept), 'a copied picture-only note box pasted on empty space stays a note box');
  const [under] = paste(s, ['b'], copyTopics(s, ['only'])).map((id) => findTopic(s.rootTopic, id)!);
  assert.ok(childPicture(under), 'pasted under a Node it is a picture Node');
  const [floating] = pasteFloating(s, { topics: [{ id: 'p', title: '![[a.png|100x50]]' }], relationships: [] }, { x: 5, y: 6 }).map((id) => findTopic(s.rootTopic, id)!);
  assert.ok(hasFileKey(floating), 'a picture Node pasted on empty space is marked too');
}
console.log('ok - a pasted picture line becomes a picture Node');

// A child kept on the left of a floating Node (PG4a), copied: it lands on the side of where it is pasted.
{
  const s: RawSheet = { id: 's', rootTopic: { id: 'r', title: 'R', children: { detached: [{ id: 'f', title: 'F', position: { x: 1, y: 1 }, children: { attached: [{ id: 'l', title: 'L', formaAway: 1 }] } }] } } };
  assert.equal(materialize(copyTopics(s, ['l'])).topics[0].formaAway, undefined);
  console.log('ok - a pasted branch takes the side of where it lands');
}

// Duplicate of a child on the other side of a floating Node (PG4a): the copy is next to it, on its side.
{
  const s: RawSheet = { id: 's', rootTopic: { id: 'r', title: 'R', children: { detached: [{ id: 'f', title: 'F', position: { x: 1, y: 1 }, children: { attached: [{ id: 'l', title: 'L', formaAway: 1 }, { id: 'h', title: 'H' }] } }] } } };
  const [copy] = duplicate(s, ['l']);
  assert.equal(findTopic(s.rootTopic, copy)!.formaAway, 1);
  const [plain] = duplicate(s, ['h']);
  assert.equal(findTopic(s.rootTopic, plain)!.formaAway, undefined);
  console.log('ok - a duplicate keeps its side');
}

// Duplicate of a floating Node whose tree a page moved down (layout.ts keepOnPage): the copy is put a little below where
// the original is drawn, not below its stored place, where both would be drawn on the same spot.
{
  const measure = (t: string): { w: number; h: number } => ({ w: 20 + t.length * 8, h: 30 });
  const kids = Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, title: `K${i}` }));
  const s: RawSheet = { id: 's', rootTopic: { id: 'r', title: 'R', formaPage: { created: '' }, children: { detached: [{ id: 'f', title: 'F', position: { x: 100, y: 120 }, children: { attached: kids } }] } } };
  const [copy] = duplicate(s, ['f'], (t) => drawnPlace(layoutTree(s.rootTopic, measure), t));
  const at = new Map(layoutTree(s.rootTopic, measure).map((b) => [b.id, b]));
  assert.equal(at.get(copy)!.y - at.get('f')!.y, 80);
  console.log('ok - a duplicate on a page is put below where the original is drawn');
}

// Copy out to share: the words as the box shows them, with none of the symbols the note is stored with
// (backslash escapes, <br>, ** and comment markers).
{
  const s = sheet();
  const note = textToNote('1\\. not a list\n\\# not a heading\n**bold** and a \\* star<br>second line\n| one<br>two | a \\| b |\n|---|---|\n| <!--bg:red-->x | [site](https://example.com) |');
  s.rootTopic.children!.detached = [note];
  const shared = '1. not a list\n# not a heading\nbold and a * star\nsecond line\none two\ta | b\nx\tsite (https://example.com)';
  const c = new TopicClipboard();
  const text = c.put(copyTopics(s, [note.id]));
  assert.equal(text, shared);
  assert.equal(c.isOwn(text), true, 'a paste back in Forma is still the copy itself');
  findTopic(s.rootTopic, 'b')!.title = 'b \\* star **bold**';
  assert.equal(c.put(copyTopics(s, ['b'])), 'b * star bold');
  assert.equal(outlineText(s, ['b']), '1. b * star bold');
  assert.equal(outlineText(s, [note.id]).includes('\\'), false, 'Copy as outline has no escapes');
  assert.equal(outlineText(s, [note.id]).includes('<br>'), false, 'Copy as outline has no <br>');
  console.log('ok - a copy to share has no Markdown symbols');
}
// A copy of a Node made from a note is words for other apps line by line, as its note box's was.
{
  const made = { id: 'made', title: '# Shopping\n- **milk**\n- eggs', formaNote: false, position: { x: 0, y: 0 } } as RawTopic;
  const s = { id: 's', title: 's', rootTopic: { id: 'root', title: 'Root', children: { detached: [made] } } } as unknown as RawSheet;
  assert.equal(clipToPlain(copyTopics(s, ['made'])), 'Shopping\n- milk\n- eggs');
  assert.equal(outlineText(s, ['made']).split('\n').length, 3);
  assert.equal(clipSourceText(copyTopics(s, ['made'])), made.title, 'paste options read the text as written');
}
console.log('ok - a copy of a Node made from a note keeps its lines');
