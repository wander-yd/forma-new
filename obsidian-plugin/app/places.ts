// How Forma's own app gets the folder it has open: the Rust side asks for it in a window of the system, remembers it, and
// tells what changes in it. The page is never told where it is on the disk, only its name.

import type { Place, Places } from '../web/places';
import { AppFiles, type Invoke } from './files';

interface Picked { id: string; name: string }
/** Hears an event of the Rust side; gives the way to stop. */
export type Listen = <T>(event: string, on: (e: { payload: T }) => void) => Promise<() => void>;

const dirOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

export class AppPlaces implements Places {
  constructor(private readonly invoke: Invoke, private readonly listen: Listen) {}

  private place({ id, name }: Picked): Place {
    return {
      id,
      name,
      files: (written) => new AppFiles(this.invoke, id, written),
      // The system tells of the whole place at once: all that changed in a moment. No paths: too much changed to be named.
      watch: (folder, changed) => this.listen<{ folder: string; paths: string[] }>('changed', ({ payload }) => {
        if (payload.folder === id) changed(payload.paths.length > 0 ? [...new Set(payload.paths.map(dirOf))] : [folder]);
      }),
    };
  }

  async saved(): ReturnType<Places['saved']> {
    const p = (await this.invoke('folder_saved')) as Picked | null;
    return p && { place: this.place(p) };
  }

  async pick(): Promise<Place | null> {
    try {
      const p = (await this.invoke('folder_pick')) as Picked | null;
      return p && this.place(p);
    } catch (e) {
      throw e instanceof Error ? e : new Error(String(e));
    }
  }
}
