// Who draws and who moves the view (src/space/inkhand.ts).
import assert from 'node:assert/strict';
import { type HandEvent, InkHand } from './inkhand';

function made() {
  const log: string[] = [];
  const p = (v: number): number => Math.round(v * 100) / 100;
  const hand = new InkHand({
    start: (points, eraser) => log.push(`${eraser ? 'erase' : 'start'} ${points.map((q) => `${q.x},${q.y}`).join(' ')}`),
    more: (points) => log.push(`more ${points.map((q) => `${q.x},${q.y}`).join(' ')}`),
    end: () => log.push('end'),
    drop: () => log.push('drop'),
    pan: (dx, dy) => log.push(`pan ${dx},${dy}`),
    zoom: (a, b, by) => log.push(`pinch ${a.x},${a.y} ${b.x},${b.y} ${p(by)}`),
  });
  const e = (kind: HandEvent['kind'], id: number, x: number, y: number, t: number, more: Partial<HandEvent> = {}): HandEvent => ({ kind, id, x, y, t, button: 0, buttons: 1, ...more });
  const move = (ev: HandEvent): void => hand.move(ev, [{ x: ev.x, y: ev.y }]);
  return { hand, move, e, said: () => log.splice(0) };
}

{ // one finger
  const { hand, move, e, said } = made();
  hand.down(e('touch', 1, 10, 10, 0));
  move(e('touch', 1, 12, 10, 8));
  assert.deepEqual(said(), [], 'nothing before 4 px');
  move(e('touch', 1, 16, 10, 16));
  assert.deepEqual(said(), ['start 10,10 12,10 16,10'], 'then with all it went through');
  assert.equal(hand.drawing, 1);
  move(e('touch', 1, 20, 10, 24));
  hand.up(e('touch', 1, 20, 10, 30));
  assert.deepEqual(said(), ['more 20,10', 'end']);
  assert.equal(hand.drawing, null);
  hand.down(e('touch', 2, 5, 5, 100));
  hand.up(e('touch', 2, 5, 5, 140));
  assert.deepEqual(said(), ['start 5,5', 'end'], 'a tap is a dot');
}
{ // two fingers: a zoom, with nothing drawn; the one that stays goes on moving
  const { hand, move, e, said } = made();
  hand.down(e('touch', 1, 100, 100, 0));
  hand.down(e('touch', 2, 200, 100, 300));
  move(e('touch', 2, 300, 100, 310));
  assert.deepEqual(said(), ['pinch 150,100 200,100 2'], 'late, but the first had not moved: a zoom');
  hand.down(e('touch', 3, 0, 0, 320));
  move(e('touch', 3, 50, 50, 330));
  assert.deepEqual(said(), [], 'a third finger does nothing');
  hand.up(e('touch', 1, 100, 100, 340));
  move(e('touch', 2, 310, 105, 350));
  hand.up(e('touch', 2, 310, 105, 360));
  assert.deepEqual(said(), ['pan 10,5']);
  // The first drew a little already.
  hand.down(e('touch', 4, 0, 0, 1000));
  move(e('touch', 4, 6, 0, 1010));
  hand.down(e('touch', 5, 100, 0, 1100));
  move(e('touch', 5, 194, 0, 1110));
  assert.deepEqual(said(), ['start 0,0 6,0', 'drop', 'pinch 53,0 100,0 2'], 'within 150 ms the line goes again, and the zoom begins where the finger is now');
}
{ // a finger that rests while another draws
  const { hand, move, e, said } = made();
  hand.down(e('touch', 1, 0, 0, 0));
  move(e('touch', 1, 10, 0, 10));
  hand.down(e('touch', 2, 100, 0, 400));
  move(e('touch', 2, 120, 0, 410));
  move(e('touch', 1, 20, 0, 420));
  hand.up(e('touch', 1, 20, 0, 430));
  move(e('touch', 2, 140, 0, 440));
  assert.deepEqual(said(), ['start 0,0 10,0', 'more 20,0', 'end'], 'it neither moves the view nor draws');
}
{ // a pen, and the palm beside it
  const { hand, move, e, said } = made();
  hand.down(e('touch', 1, 0, 0, 0));
  move(e('touch', 1, 9, 0, 10));
  hand.down(e('pen', 2, 50, 50, 500));
  assert.deepEqual(said(), ['start 0,0 9,0', 'drop', 'start 50,50'], 'what the palm drew before the pen came goes; the pen draws at once');
  move(e('touch', 1, 20, 0, 510));
  hand.down(e('touch', 3, 1, 1, 520));
  move(e('pen', 2, 51, 50, 530));
  hand.up(e('pen', 2, 51, 50, 540));
  hand.down(e('touch', 4, 1, 1, 900));
  move(e('touch', 4, 30, 1, 910));
  assert.deepEqual(said(), ['more 51,50', 'end'], 'fingers do nothing beside it, nor for half a second after');
  assert.ok(hand.penSeen);
  assert.equal(hand.palms, 3);
  hand.down(e('touch', 5, 0, 0, 1100));
  move(e('touch', 5, 7, 3, 1110));
  hand.down(e('touch', 6, 107, 3, 1120));
  move(e('touch', 6, 207, 3, 1130));
  assert.deepEqual(said(), ['pan 7,3', 'pinch 57,3 107,3 2'], 'later one finger moves the page, two zoom');
}
{ // a pen held over the screen: never moves the view, and keeps a palm out
  const { hand, move, e, said } = made();
  move(e('pen', 9, 10, 10, 1000, { buttons: 0 }));
  move(e('pen', 9, 60, 60, 1010, { buttons: 0 }));
  hand.down(e('touch', 1, 0, 0, 1200));
  move(e('touch', 1, 30, 0, 1210));
  hand.up(e('touch', 1, 30, 0, 1220));
  hand.down(e('touch', 2, 0, 0, 2500));
  move(e('touch', 2, 30, 0, 2510));
  hand.up(e('touch', 2, 30, 0, 2520));
  assert.deepEqual(said(), [], 'also when it is held still for a while');
  assert.ok(hand.penSeen);
  hand.leave(e('pen', 9, 60, 60, 2600, { buttons: 0 }));
  hand.down(e('touch', 3, 0, 0, 3000));
  move(e('touch', 3, 30, 0, 3010));
  hand.up(e('touch', 3, 30, 0, 3020));
  hand.down(e('touch', 4, 0, 0, 3200));
  move(e('touch', 4, 30, 0, 3210));
  hand.up(e('touch', 4, 30, 0, 3220));
  assert.deepEqual(said(), ['pan 30,0'], 'half a second after it left, a finger moves the page');
  hand.down(e('pen', 9, 0, 0, 4300, { button: 5, buttons: 32 }));
  hand.up(e('pen', 9, 0, 0, 4310, { button: 5, buttons: 0 }));
  assert.deepEqual(said(), ['erase 0,0', 'end'], 'its other end erases');
}
{ // the system takes a press away
  const { hand, move, e, said } = made();
  hand.down(e('touch', 1, 0, 0, 0));
  move(e('touch', 1, 10, 0, 10));
  hand.cancel(e('touch', 1, 0, 0, 20));
  hand.down(e('touch', 2, 0, 0, 30));
  hand.cancel(e('touch', 2, 0, 0, 40));
  assert.deepEqual(said(), ['start 0,0 10,0', 'drop'], 'no line, no dot');
  assert.ok(!hand.busy);
}
{ // the mouse
  const { hand, move, e, said } = made();
  hand.down(e('mouse', 1, 0, 0, 0));
  move(e('mouse', 1, 1, 0, 10));
  hand.up(e('mouse', 1, 1, 0, 20));
  hand.down(e('mouse', 1, 0, 0, 30, { button: 2, buttons: 2 }));
  move(e('mouse', 1, 5, 6, 40, { buttons: 2 }));
  hand.up(e('mouse', 1, 5, 6, 50, { button: 2, buttons: 0 }));
  move(e('mouse', 1, 50, 60, 60, { buttons: 0 }));
  assert.deepEqual(said(), ['start 0,0', 'more 1,0', 'end', 'pan 5,6'], 'left draws, right moves the page');
}

console.log('ink hand ok');
