// Moving a picture with a finger in the note editor (note/pm/pictures.ts: dropSlot, moveEmbed). No browser: the
// blocks' rectangles are plain numbers. Run with `npm test`.

import assert from 'node:assert/strict';
import { EditorState, NodeSelection } from 'prosemirror-state';
import { history, undo } from 'prosemirror-history';
import { docFromText, textOf } from './convert';
import { Slot, dropSlot, moveEmbed } from './pictures';
import { nodes } from './schema';

const TEXT = '![[a.png|100x50]]\n![[b.png|100x50]]\nhello\n![[c.png|100x50]]';

function setup(text: string): { state: EditorState; md: ReturnType<typeof docFromText>['md']; at: number[] } {
  const { doc, md } = docFromText(text);
  const at: number[] = [];
  doc.forEach((_, pos) => at.push(pos));
  return { state: EditorState.create({ doc, plugins: [history()] }), md, at };
}
const out = (s: ReturnType<typeof setup>, tr: ReturnType<typeof moveEmbed>): string => textOf(s.state.apply(tr!).doc, s.md);

// Pictures a and b side by side in one row (x 0-100, 106-206), then a line of text, then c on its own row.
function slots(s: ReturnType<typeof setup>): Slot[] {
  const end = (i: number): number => (i + 1 < s.at.length ? s.at[i + 1] : s.state.doc.content.size);
  const rects = [
    { left: 0, top: 0, right: 100, bottom: 50, inline: true },
    { left: 106, top: 0, right: 206, bottom: 50, inline: true },
    { left: 0, top: 60, right: 300, bottom: 80, inline: false },
    { left: 0, top: 90, right: 100, bottom: 140, inline: true },
  ];
  return rects.map((r, i) => ({ pos: s.at[i], end: end(i), ...r }));
}

// ---- where a dragged picture would land
{
  const s = setup(TEXT), b = slots(s);
  assert.equal(dropSlot(b, 20, 20), b[0].pos, 'left half of a picture: before it');
  assert.equal(dropSlot(b, 80, 20), b[0].end, 'right half of a picture: after it');
  assert.equal(dropSlot(b, 150, 25), b[1].pos, 'left half of the second picture of a row: before it');
  assert.equal(dropSlot(b, 190, 25), b[1].end, 'right half: after it');
  assert.equal(dropSlot(b, 40, 62), b[2].pos, 'upper half of a text line: before it');
  assert.equal(dropSlot(b, 40, 78), b[2].end, 'lower half: after it');
  assert.equal(dropSlot(b, 40, 85), b[2].end, 'in the gap between two lines: the nearer one decides');
  assert.equal(dropSlot(b, 40, -30), b[0].pos, 'above everything: the very top');
  assert.equal(dropSlot(b, 40, 500), b[3].end, 'below everything: the very end');
  assert.equal(dropSlot(b, 250, 20), b[1].end, 'beside a row of pictures: after the last one');
  assert.equal(dropSlot([], 5, 5), 0, 'no blocks: the start');
}

// ---- the move itself
{
  const s = setup(TEXT), [a, b, t, c] = s.at;
  const toEnd = moveEmbed(s.state, a, s.state.doc.content.size);
  assert.equal(out(s, toEnd), '![[b.png|100x50]]\nhello\n![[c.png|100x50]]\n![[a.png|100x50]]', 'a picture goes to the end');
  assert.equal(out(s, moveEmbed(s.state, c, a)), '![[c.png|100x50]]\n![[a.png|100x50]]\n![[b.png|100x50]]\nhello', 'a picture goes to the start');
  assert.equal(out(s, moveEmbed(s.state, a, t)), '![[b.png|100x50]]\n![[a.png|100x50]]\nhello\n![[c.png|100x50]]', 'a picture goes down one line, before the text');
  assert.equal(moveEmbed(s.state, b, b), null, 'dropped where it was: nothing');
  assert.equal(moveEmbed(s.state, b, t), null, 'dropped just after itself: nothing');
  assert.equal(moveEmbed(s.state, t, a), null, 'only an attachment moves');
  assert.equal(moveEmbed(s.state, 9999, 0), null, 'no such place');
  const tr = moveEmbed(s.state, a, t)!;
  const sel = s.state.apply(tr).selection;
  assert.ok(sel instanceof NodeSelection && sel.node.type === nodes.embed && sel.node.attrs.target === 'a.png', 'the moved picture stays selected');
  // one undo step puts it back
  let state = s.state.apply(tr);
  undo(state, (u) => { state = state.apply(u); });
  assert.equal(textOf(state.doc, s.md), TEXT, 'one undo puts it back');
}
// A sized, indented picture keeps its size and level.
{
  const s = setup('x\n\t![[p.png|30x20]]\ny');
  const [, p] = s.at;
  const moved = out(s, moveEmbed(s.state, p, s.state.doc.content.size));
  assert.equal(moved, 'x\ny\n\t![[p.png|30x20]]', 'size and indent come along');
}
