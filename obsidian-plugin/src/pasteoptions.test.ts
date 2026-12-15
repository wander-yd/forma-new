// The paste options row (src/pasteoptions.ts): what the "Paste Options:" icons are, which key picks which, and
// when a lone Ctrl tap opens the row. Run with `npm test` (imported by xmind.test.ts).

import assert from 'node:assert/strict';
import { PASTE_MODES, clipSourceText, copyTopics, isPasteMode, repasteClip, textToClip } from './paste';
import { textToNote } from './note';
import type { RawSheet } from './xmind';
import { CHIP_WIDTH, CtrlTap, chipLeft, optionForKey, pasteOptionRows } from './pasteoptions';

// ---- the icon row: one icon per way to paste, the current one selected, the default one marked
{
  const rows = pasteOptionRows('map', 'note');
  assert.deepEqual(rows.map((r) => r.mode), PASTE_MODES.map((m) => m.mode), 'one icon for each way to paste, in order');
  assert.deepEqual(rows.filter((r) => r.selected).map((r) => r.mode), ['map'], 'the way this paste was done is selected');
  assert.deepEqual(rows.filter((r) => r.isDefault).map((r) => r.mode), ['note'], 'the default way is marked');
  assert.equal(new Set(rows.map((r) => r.icon)).size, rows.length, 'every icon is different');
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length, 'every key is different');
  assert.ok(rows.every((r) => r.icon && /^[a-z]$/.test(r.key) && r.label), 'icon, one-letter key and label on each');
  assert.ok(rows.every((r) => r.title.includes(r.label) && r.title.includes(r.key.toUpperCase())), 'the tooltip names the key');
  assert.ok(rows.find((r) => r.mode === 'note')!.title.includes('default'), 'the tooltip says which is the default');
}

// ---- a copy made inside Forma: the row starts with "Keep as copied" (K), selected; the default is never "copy"
{
  const rows = pasteOptionRows('copy', 'map', true);
  assert.deepEqual(rows.map((r) => r.mode), ['copy', ...PASTE_MODES.map((m) => m.mode)], 'Keep as copied comes first, then the usual four');
  assert.deepEqual(rows.filter((r) => r.selected).map((r) => r.mode), ['copy']);
  assert.deepEqual(rows.filter((r) => r.isDefault).map((r) => r.mode), ['map'], 'the default way is still one of the four');
  assert.equal(rows[0].key, 'k');
  assert.ok(rows[0].label === 'Keep as copied' && rows[0].icon, 'label and icon');
  assert.equal(new Set(rows.map((r) => r.icon)).size, rows.length, 'every icon is different');
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length, 'every key is different');
  assert.deepEqual(optionForKey('K', true), { pick: 'copy' });
  assert.equal(optionForKey('K'), null, 'K means nothing for text from another app');
  assert.ok(!pasteOptionRows('note', 'note').some((r) => r.mode === 'copy'), 'a paste from another app has no Keep as copied');
  assert.ok(!isPasteMode('copy'), 'copy can not be the default paste');
}

// ---- the text a Forma copy turns into when pasted another way: a note's whole text, a branch as an outline
{
  const note = textToNote('Shopping\n- eggs\n- milk');
  const sheet: RawSheet = { id: 's', rootTopic: { id: 'root', title: 'R', children: { attached: [], detached: [note] } } } as RawSheet;
  assert.equal(clipSourceText(copyTopics(sheet, [note.id])), 'Shopping\n- eggs\n- milk', 'a copied note keeps its whole text');
  const tree = textToClip('Plan\n- one\n- two').topics;
  assert.equal(clipSourceText({ topics: tree, relationships: [] }), 'Plan\n\tone\n\ttwo', 'a copied branch is an indented outline');
  const two = clipSourceText({ topics: [note, ...tree.map((t) => structuredClone(t))], relationships: [] });
  assert.equal(two, 'Shopping\n- eggs\n- milk\n\n\nPlan\n\tone\n\ttwo', 'several copied topics are separated by a gap of two blank lines');
}

// ---- pasting the same thing another way: the new clip, or null when there is nothing to paste that way
{
  const own = textToClip('Plan\n- one').topics;
  const clip = { topics: own, relationships: [] };
  assert.equal(repasteClip('copy', 'whatever', clip), clip, 'Keep as copied gives the copy itself');
  assert.equal(repasteClip('copy', 'x', null), null, 'there is no copy to keep when the paste was from another app');
  assert.equal(repasteClip('map', 'Plan\n- one', null)!.topics[0].title, 'Plan', 'other ways rebuild from the text');
  assert.equal(repasteClip('note', '', clip), null, 'an empty text gives nothing, so the paste must stay as it is');
  assert.equal(repasteClip('plain', '  \n ', null), null, 'blank text too');
}

// ---- keys: a letter picks a way (any case); D sets the default; anything else is not ours
{
  assert.deepEqual(optionForKey('n'), { pick: 'note' });
  assert.deepEqual(optionForKey('S'), { pick: 'separate' });
  assert.deepEqual(optionForKey('m'), { pick: 'map' });
  assert.deepEqual(optionForKey('T'), { pick: 'plain' });
  assert.deepEqual(optionForKey('d'), { setDefault: true });
  assert.equal(optionForKey('x'), null);
  assert.equal(optionForKey('Enter'), null);
  assert.equal(optionForKey('Escape'), null);
}

// ---- a lone Ctrl tap opens the row (OneNote's (Ctrl)); Ctrl with another key, or held, does not
{
  const t = new CtrlTap();
  t.down('Control', false);
  assert.equal(t.up('Control'), true, 'press and release Ctrl alone');
  assert.equal(t.up('Control'), false, 'a release with no press before it does nothing');

  t.down('Control', false); t.down('z', false);
  assert.equal(t.up('z'), false);
  assert.equal(t.up('Control'), false, 'Ctrl+Z is not a tap');

  // Ctrl+V pasted the text: its keys went down before the chip existed, and the release must not open the row.
  t.down('Control', false); t.down('v', false); t.up('v');
  assert.equal(t.up('Control'), false, 'Ctrl+V does not open the row it has just made');
  t.down('Control', false);
  assert.equal(t.up('Control'), true, 'but the next lone tap does');

  t.down('Control', false); t.down('Control', true); // key repeat while held
  assert.equal(t.up('Control'), true, 'holding Ctrl (key repeat) still ends as a tap');

  t.down('Control', false); t.cancel();
  assert.equal(t.up('Control'), false, 'a click or blur while Ctrl is down cancels the tap');

  t.down('Shift', false);
  assert.equal(t.up('Shift'), false, 'only Ctrl taps');
}

// ---- the chip stays inside the view, whichever side the note is on
{
  assert.equal(chipLeft(500, 1000), 500 - CHIP_WIDTH, 'under the note\'s right corner');
  assert.equal(chipLeft(20, 1000), 8, 'a note at the left edge: the chip does not go off the left');
  assert.equal(chipLeft(-300, 1000), 8, 'a note off to the left');
  assert.equal(chipLeft(1400, 1000), 1000 - CHIP_WIDTH - 8, 'a note off to the right: the chip does not go off the right');
}
console.log('ok - paste options');
