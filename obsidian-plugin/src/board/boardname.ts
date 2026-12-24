// The name at the head of a board. A board in place says the name of its Node. One beside its branch (docs/design/add-view.md)
// says it as a button that goes to the branch on the map, and what this look is in grey after it: "Thesis · Kanban view".
import type { RawTopic } from '../xmind';
import { plainTitle } from '../note/words';
import { fk, fkButton } from '../cards/dom';
import { LOOK_WORDS } from './branchview';

/** The name of the board that shows Node [scope], drawn for Node [frame] (board/frame.ts), at the end of [head]; [home]: its button is pressed. */
export function drawBoardName(head: HTMLElement, scope: RawTopic, frame: string, home: () => void): void {
  const name = plainTitle(scope.title ?? '') || 'Untitled';
  if (frame === scope.id) { fk(head, 'name', name); return; }
  const title = fk(head, 'viewhead');
  const go = fkButton(title, name, home);
  go.className = 'fk-name fk-home';
  go.title = 'Go to it on the map';
  fk(title, 'viewkind', `· ${LOOK_WORDS.kanban.box}`);
}
