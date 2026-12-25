// The line on a Sprint box that names the Nodes its priority marks for it but that are not in it
// (docs/design/priority-as-time.md, PP2; which ones: sprint/cards.ts waitingFor). A desktop's line has Add; a phone's is
// only to look at: a tap opens the names, a name goes to its Node. Neither is a <button>: the box answers those taps itself
// (tapAt), as it does a card's, so a finger can still move the map from them, and no click has to follow the press (the
// map stops a press on a box's button, after which WebKit under test sends no click). Plain DOM.
import type { WaitingNode } from '../sprint/cards';
import { priorityBadge } from './badges';
import { button, part } from './dom';

export interface WaitingLine { priority: 1 | 2; nodes: WaitingNode[] }

/** "2 P1 not in this Sprint". */
const said = (line: WaitingLine): string => `${line.nodes.length} P${line.priority} not in this Sprint`;

/** The desktop's line: the count, the names (cut when long) and Add, which takes exactly the ones counted. */
export function drawWaitingLine(parent: HTMLElement, line: WaitingLine, add: (ids: string[]) => void): void {
  const el = part(parent, 'fsb-wait');
  el.dataset.priority = String(line.priority);
  const text = part(el, 'fsb-waittext', `${said(line)}: ${line.nodes.map((n) => n.title).join(', ')}`);
  text.title = line.nodes.map((n) => n.title).join('\n');
  const n = line.nodes.length;
  const all = button(el, n === 1 ? 'Add' : `Add ${n}`, () => add(line.nodes.map((x) => x.id)));
  all.className = 'fsb-waitadd';
  all.setAttribute('aria-label', `Add ${n} P${line.priority} to this Sprint`);
}

/** The phone's: one 44 px line that opens into the names. No Add: planning is for a desktop. */
export function drawPhoneWaiting(parent: HTMLElement, line: WaitingLine, open: boolean): void {
  const el = part(parent, 'fsp-wait');
  el.dataset.priority = String(line.priority);
  const head = part(el, 'fsp-waithead');
  head.setAttribute('role', 'button');
  head.setAttribute('aria-expanded', String(open));
  part(head, 'fsp-waittext', said(line));
  part(head, 'fsp-waitarrow', open ? '▾' : '▸');
  if (!open) return;
  for (const node of line.nodes) {
    const row = part(el, 'fsp-waitname');
    row.dataset.wait = node.id;
    row.setAttribute('role', 'button');
    priorityBadge(row, line.priority);
    part(row, 'fsp-waittitle', node.title);
  }
}
