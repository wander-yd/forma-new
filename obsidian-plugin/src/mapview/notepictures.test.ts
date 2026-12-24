// A picture into a note box and out of it, on the map (F2): where it stays, one undo step each way, and a picture
// dragged out of the open note. The text and Node rules are in attach/intonote.test.ts. Run with `npm test`.

import assert from 'node:assert/strict';
import { type Box, NOTE, layoutTree } from '../layout';
import { isNoteBox, noteText, textToNote } from '../note';
import { type RawTopic, type XmindDoc, detachedOf, findTopic } from '../xmind';
import { ViewHost } from '../viewhost';
import { Viewport } from '../space/viewport';
import { freePicture } from '../attach/free';
import { NotePictures } from './notepictures';

// A note is measured like the view does: the picture's own size plus the padding; its anchor is the plain text's size.
const plain = (text: string): { w: number; h: number; lines: string[] } => ({ w: 20 + text.length * 4, h: 18, lines: text.split('\n') });
const pictureNote = (text: string, _w?: number): { w: number; h: number; lines: string[]; anchor: { w: number; h: number } } => {
  const m = /\|(\d+)x(\d+)/.exec(text);
  const p = plain(text);
  return m ? { w: Number(m[1]) + 2 * NOTE.padX, h: Number(m[2]) + 2 * NOTE.padY, lines: p.lines, anchor: { w: p.w, h: p.h } } : { ...p, anchor: { w: p.w, h: p.h } };
};

function setup(detached: RawTopic[]): { doc: XmindDoc; host: ViewHost; view: NotePictures; boxes: () => Box[]; drag: { on: boolean; out: { id: string; text: string; line: string } | null } } {
  const doc: XmindDoc = { entries: {}, sheets: [{ id: 's', rootTopic: { id: 'root', title: 'Root', children: { attached: [], detached } } }] } as unknown as XmindDoc;
  let boxes: Box[] = [];
  // A free picture is a panel measured at its own size with its corner as its position.
  const panels = { right: null, measure: (t: RawTopic) => (freePicture(t, true) ? { ...(({ w, h }) => ({ w, h }))(pictureNote(t.title ?? '')), w: Number(/\|(\d+)x/.exec(t.title ?? '')![1]), h: Number(/x(\d+)\]/.exec(t.title ?? '')![1]), anchor: { w: 0, h: 0 } } : undefined) };
  const layout = (): Box[] => layoutTree(doc.sheets[0].rootTopic, () => ({ w: 60, h: 20, lines: ['x'] }), pictureNote, panels);
  boxes = layout();
  const host = new ViewHost({ cancelReveal: () => {}, render: () => { boxes = layout(); }, save: () => {}, edit: () => {}, insertInEditor: () => false, plainNote: pictureNote, notice: () => {} });
  host.open(doc);
  const viewport = new Viewport({ size: () => ({ w: 800, h: 600 }), apply: () => {} });
  viewport.jumpTo({ tx: 400, ty: 300, scale: 1 });
  const drag = { on: false, out: null as { id: string; text: string; line: string } | null };
  const view = new NotePictures({
    host, viewport, boxes: () => boxes, world: () => ({} as SVGGElement), viewRect: () => ({ left: 0, top: 0 }), scale: () => 1,
    lineSpans: () => [], plain: pictureNote,
    contentEl: { addEventListener: () => {} } as unknown as HTMLElement,
    draggingPicture: () => drag.on, takePictureOut: () => drag.out,
  });
  return { doc, host, view, boxes: () => boxes, drag };
}

// Take out of note box, then Put into note box: the picture is drawn at the same place both ways, one undo step each.
{
  const note = textToNote('![[a.png|120x60]]');
  note.id = 'n';
  note.position = { x: 200, y: 100 };
  const s = setup([note]);
  const at = (id: string): { x: number; y: number } => { const b = s.boxes().find((x) => x.id === id)!; return { x: b.x, y: b.y }; };
  const start = at('n');
  const pictureAt = { x: start.x + NOTE.padX, y: start.y + NOTE.padY };
  assert.equal(s.view.takeOut('n'), true);
  const t = findTopic(s.doc.sheets[0].rootTopic, 'n')!;
  assert.ok(freePicture(t, true), 'it is a free picture');
  assert.deepEqual(at('n'), pictureAt, 'drawn where the picture was in the note');
  assert.equal(s.view.putIntoNote('n'), true);
  assert.equal(isNoteBox(t, true), true);
  assert.equal(noteText(t), '![[a.png|120x60]]');
  assert.deepEqual(at('n'), start, 'and the note box is where it was');
  s.host.undo();
  assert.ok(freePicture(findTopic(s.doc.sheets[0].rootTopic, 'n')!, true), 'one undo takes the note box back to a picture');
  s.host.undo();
  assert.equal(isNoteBox(findTopic(s.doc.sheets[0].rootTopic, 'n')!, true), true, 'and one more to the note');
  // A note with other text is not taken out.
  const words = textToNote('hello\n![[a.png|120x60]]'); words.id = 'w'; words.position = { x: 0, y: 300 };
  const s2 = setup([words]);
  assert.equal(s2.view.takeOut('w'), false);
}

// A picture dragged out of the open note and let go on empty space: a free picture there with the same line; the note's
// text without it; one undo step.
{
  const note = textToNote('Hello\n![[a.png|120x60]]');
  note.id = 'n';
  note.position = { x: 0, y: 0 };
  const s = setup([note]);
  s.drag.out = { id: 'n', text: 'Hello', line: '![[a.png|120x60]]' };
  s.view.dropOut({ x: 500.04, y: 300 });
  const root = s.doc.sheets[0].rootTopic;
  assert.equal(noteText(findTopic(root, 'n')!), 'Hello');
  const made = detachedOf(root).find((t) => t.id !== 'n')!;
  assert.ok(freePicture(made, true));
  assert.equal(made.title, '![[a.png|120x60]]');
  assert.deepEqual(made.position, { x: 500, y: 300 }, 'its top-left corner is where it was let go');
  assert.deepEqual(s.host.selectedIds, [made.id], 'the picture is selected');
  s.host.undo();
  assert.equal(noteText(findTopic(s.doc.sheets[0].rootTopic, 'n')!), 'Hello\n![[a.png|120x60]]', 'one undo puts the picture back in the note');
  assert.equal(detachedOf(s.doc.sheets[0].rootTopic).length, 1);
  // Out of a box that shows an .md in another folder: the line is written for the map.
  {
    const s4 = setup([{ ...textToNote('Hello'), id: 'm', formaDoc: { file: 'Notes/x.md', view: 'note' }, formaDocOpen: { head: '' } } as unknown as RawTopic]);
    const asked: unknown[] = [];
    s4.host.movedText = (text, from, to) => { asked.push([from, to]); return text.replace('a.png', 'Notes/a.png'); };
    s4.drag.out = { id: 'm', text: 'Hello', line: '![[a.png|120x60]]' };
    s4.view.dropOut({ x: 5, y: 5 });
    assert.deepEqual(asked, [['Notes/x.md', null]]);
    assert.equal(detachedOf(s4.doc.sheets[0].rootTopic).find((t) => t.id !== 'm')!.title, '![[Notes/a.png|120x60]]');
  }
  // Nothing taken out, nothing done.
  s.drag.out = null;
  s.view.dropOut({ x: 1, y: 1 });
  assert.equal(detachedOf(s.doc.sheets[0].rootTopic).length, 1);
  // A note that held only that picture is gone with it.
  const only = textToNote('![[a.png|120x60]]'); only.id = 'o'; only.position = { x: 0, y: 0 };
  const s3 = setup([only]);
  s3.drag.out = { id: 'o', text: '', line: '![[a.png|120x60]]' };
  s3.view.dropOut({ x: 40, y: 50 });
  assert.deepEqual(detachedOf(s3.doc.sheets[0].rootTopic).map((t) => freePicture(t, true) !== null), [true]);
}

console.log('note pictures ok');
