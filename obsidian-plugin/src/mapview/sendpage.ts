// Move to… another page (src/pagesend.ts): the second list (its Inbox first, then its branches), the move itself and the
// notice's Undo. The other page is written first, so that a move cut off leaves the Nodes in both, never in none. No
// undo step, as for every move between files (owner, 2026-12-19). Used by Move to… (screen/filing.ts).
import { type RawTopic, findTopic } from '../xmind';
import { fileLabel } from '../door';
import { pickBranch } from '../mapview/branchpicker';
import { type BranchItem } from '../branchpick';
import { INBOX } from '../capture';
import { type Sent, noteFrames, sendRefusal, takeToSend } from '../pagesend';
import { savedOf } from '../store/doorfiles';
import { isConflictCopy } from '../store/saves';
import { taskOf } from '../board/model';
import type { Dialogs } from '../core/platform';
import type { DoorFiles } from '../store/doorfiles';
import type { MapStore } from '../store/mapstore';
import type { XmindDoc } from '../xmind';

/** What moving to another page needs of the map screen. */
export interface SendDeps {
  readonly dialogs: Dialogs;
  readonly doorFiles: DoorFiles;
  readonly host: { readonly doc: XmindDoc | null; selectedIds: string[]; change(edit: () => string | null, editAfter?: boolean, keepSelection?: boolean): boolean };
  readonly linkFiles: { readonly index: { knownFiles(): { path: string }[] } };
  render(): void;
  readonly shell: { readonly platform: { notice(message: string): void; undoNotice?(message: string, undo: () => void): void }; file(): { path: string } | null };
  readonly store: MapStore | null;
}

/** The first list's id of a page: no Node's. */
const PAGE = 'page:';
const INBOX_ID = 'inbox:';

/** The other pages, as Move to…'s list shows them after this map's branches. */
export function pageItems(s: Pick<SendDeps, 'linkFiles' | 'shell'>): BranchItem[] {
  const here = s.shell.file()?.path ?? '';
  return s.linkFiles.index.knownFiles()
    .map((f) => f.path)
    .filter((path) => path !== here && !isConflictCopy(path))
    .sort((a, b) => fileLabel(a).localeCompare(fileLabel(b)))
    .map((path) => ({ id: PAGE + path, title: fileLabel(path), path: `${path.replace(/\.[^./]*$/, '')} ›`, file: path }));
}

export const isPageItem = (item: BranchItem): boolean => item.id.startsWith(PAGE);

/** The page [path] was picked for the Nodes [ids]: asks where on it, then moves them. */
export async function sendToPage(s: SendDeps, path: string, ids: string[]): Promise<void> {
  const doc = s.host.doc, here = s.shell.file()?.path ?? '';
  if (!doc || here === '') return;
  const said = (words: string): void => { s.shell.platform.notice(words); };
  if (s.store?.readOnly) { said('Forma: this is a read-only copy; nothing was moved'); return; }
  const refusal = sendRefusal(doc.sheets[0].rootTopic, ids, path);
  if (refusal) { said(`Forma: not moved: ${refusal}`); return; }
  const branches = await s.doorFiles.branchesFor(path);
  if (!branches) return;
  const name = fileLabel(path);
  const items: BranchItem[] = [{ id: INBOX_ID, title: INBOX, path: `${name} › ${INBOX}` }, ...branches.map((b) => ({ ...b, path: `${name} › ${b.path}` }))];
  await pickBranch(s.dialogs, path, items, (item) => { void send(s, here, path, item, ids); }, `Where on ${name}? (type a branch)`, INBOX_ID);
}

async function send(s: SendDeps, here: string, path: string, to: BranchItem, ids: string[]): Promise<void> {
  const doc = s.host.doc, store = s.store;
  if (!doc || !store || s.shell.file()?.path !== here) return;
  const said = (words: string): void => { s.shell.platform.notice(words); };
  const refusal = sendRefusal(doc.sheets[0].rootTopic, ids, path);
  if (refusal) { said(`Forma: not moved: ${refusal}`); return; }
  /** What would be taken now, from a copy. */
  const look = (): Sent => takeToSend(JSON.parse(JSON.stringify(doc.sheets[0])) as typeof doc.sheets[0], ids);
  const sent = look();
  const got = await s.doorFiles.sendInto(path, to.id === INBOX_ID ? null : to.id, sent);
  if (!got) return;
  const wanted = JSON.stringify(sent), failed = store.saver.failures;
  const ok = s.shell.file()?.path === here && s.host.doc === doc && s.host.change(() => {
    const sheet = doc.sheets[0]; // (an undo meanwhile puts in other sheets)
    // Changed while the other page was written: it gives them back, nothing moves.
    if (ids.some((id) => !findTopic(sheet.rootTopic, id)) || JSON.stringify(look()) !== wanted) return null;
    takeToSend(sheet, ids);
    return ''; // nothing to select: they are on another page
  }, false, true);
  if (!ok) {
    said((await s.doorFiles.unsend(path, got)) ? 'Forma: the Nodes changed meanwhile; nothing was moved' : `Forma: the Nodes changed meanwhile and stay here; ${fileLabel(path)} may have them too`);
    return;
  }
  noteFrames(doc.sheets[0], sent);
  s.host.selectedIds = [];
  store.restartUndo();
  s.render();
  const where = `${fileLabel(path)} › ${to.title}`;
  // Done once this map is on disk without them: until then both pages have them.
  if (!(await savedOf({ get failures() { return store.saver.failures; }, idle: () => store.idle(), asFile: (sheets) => sheets }, failed))) {
    said(`Forma: this map could not be saved; ${fileLabel(path)} has the Nodes too`);
    return;
  }
  const undo = async (): Promise<void> => {
    if (!(await s.doorFiles.stillThere(path, got))) { said(`Forma: they were changed on ${fileLabel(path)} since, or it cannot be opened; nothing was undone`); return; }
    // Back here first, then away from there.
    const back = await s.doorFiles.sendBack(here, sent);
    if (back === 'no') { said('Forma: they could not be put back here (their place is gone, or this map cannot be changed); nothing was undone'); return; }
    if (back === 'unsaved') { said(`Forma: they are back here but this map could not be saved; ${fileLabel(path)} keeps them too`); return; }
    said((await s.doorFiles.unsend(path, got)) ? 'Forma: moved back' : `Forma: they are back here; ${fileLabel(path)} could not be saved and may still have them`);
  };
  // (A card pinned to a Sprint of this map leaves its box.)
  const inSprint = (t: RawTopic): boolean => typeof taskOf(t).sprint === 'string' || Object.values(t.children ?? {}).some((l) => Array.isArray(l) && (l as RawTopic[]).some(inSprint));
  const pinned = sent.topics.some(inSprint) ? '. Sprint cards among them left the Sprint box' : '';
  const words = `Moved to ${where}${pinned}`;
  if (s.shell.platform.undoNotice) s.shell.platform.undoNotice(words, () => { void undo(); });
  else said(words);
}
