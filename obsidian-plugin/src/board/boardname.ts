// The name at the head of a board, with what kind of box it is in grey after it. A board in place says the name of its Node:
// "Thesis Kanban". One beside its branch (docs/design/add-view.md) says it as a button that goes to the branch on the map:
// "Thesis · Kanban view". A phone's list in place says the name alone.
import type { RawTopic } from '../xmind';
import { plainTitle } from '../note/words';
import { fk, fkButton } from '../cards/dom';
import { LOOK_WORDS } from './branchview';

/**
 * The name of the board that shows Node [scope], drawn for Node [frame] (board/frame.ts), at the end of [head]; [home]:
 * its button is pressed. [kind]: a board in place says "Kanban" too (a desktop).
 */
export function drawBoardName(head: HTMLElement, scope: RawTopic, frame: string, home: () => void, kind = false): void {
  const name = plainTitle(scope.title ?? '') || 'Untitled';
  if (frame === scope.id && !kind) { fk(head, 'name', name); return; }
  const title = fk(head, 'viewhead');
  if (frame === scope.id) {
    fk(title, 'name', name);
    fk(title, 'viewkind', LOOK_WORDS.kanban.menu);
    return;
  }
  const go = fkButton(title, name, home);
  go.className = 'fk-name fk-home';
  go.dataset.look = '';
  go.title = 'Go to it on the map';
  fk(title, 'viewkind', `· ${LOOK_WORDS.kanban.box}`);
}
