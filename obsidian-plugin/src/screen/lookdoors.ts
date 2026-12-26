// What a look-only screen (sharing) has in place of the app's stores: its own copy of the map, never saved, and of what is
// behind the doors that were sent along. A Pitch of such a screen (the friend's page, Preview; pitch-mode.md section 8)
// goes through those doors here.
import type { Files } from '../core/files';
import type { Vault } from '../core/platform';
import { type DoorLook, type DoorRef, doorsIn, lookOf } from '../door';
import { readMap } from '../forma';
import { LookMemory } from '../space/lookmemory';
import type { KeyValue } from '../space/viewmemory';
import { MapStore } from '../store/mapstore';
import type { Saver } from '../store/saver';
import { NOT_SHARED } from '../viewonly';
import type { RawSheet, XmindDoc } from '../xmind';
import type { PitchedDoor, TabSpace } from './shell';

/** The copy of the map a look-only screen shows: read once, and whatever is done to it stays here. [docGone]: Saver.docGone. */
export function lookStore(doc: XmindDoc, docGone?: Saver['docGone']): MapStore {
  const never: Saver = { save: () => {}, idle: () => Promise.resolve(), pending: 0, failures: 0, readOnly: true, docGone };
  return new MapStore(doc, never);
}

/** How the doors of a look-only screen look: of most, what is behind them is not there; [has]: that one was sent along. */
export function lookOnlyDoors(doc: XmindDoc | null, has: (path: string) => boolean): ReadonlyMap<string, DoorLook> {
  return new Map(doc ? doorsIn(doc.sheets[0].rootTopic).map((d) => [d.id, has(d.door.file) ? lookOf(d.door.file, undefined) : { count: null, lost: false, tip: NOT_SHARED }]) : []);
}

export interface SentFiles {
  files: Pick<Files, 'readBytes'>;
  vault: Pick<Vault, 'get'>;
  kept: KeyValue;
  /** The screen's own, which a look-only one has nothing in. */
  tabDoors: Pick<TabSpace, 'doors' | 'sprintDoors'>;
}

/** The file behind [door], for a Pitch of a look-only screen; null: it was not sent along. */
export async function lookThrough(sent: SentFiles, door: DoorRef): Promise<PitchedDoor | null> {
  const path = door.file, has = (p: string): boolean => !!sent.vault.get(p);
  if (!has(path)) return null;
  let doc: XmindDoc;
  try { doc = readMap(await sent.files.readBytes(path)); } catch { return null; }
  const store = lookStore(doc);
  return {
    store, file: { path, name: path, extension: path.slice(path.lastIndexOf('.') + 1) },
    tab: {
      doc: () => ({ sheets: JSON.parse(JSON.stringify(store.doc.sheets)) as RawSheet[], entries: {} }), docGone: () => false,
      look: new LookMemory(sent.kept).get(path), byHand: { opened: [], kept: [] }, shownAs: new Map(), alone: false,
      doors: sent.tabDoors.doors, sprintDoors: sent.tabDoors.sprintDoors, doorLooks: () => lookOnlyDoors(doc, has), master: false, kept: sent.kept,
    },
    release: () => {},
  };
}
