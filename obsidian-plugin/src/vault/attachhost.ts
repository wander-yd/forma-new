// Where a new attachment goes and which file a link means (src/attach/store.ts AttachHost), through the platform.

import { type AttachHost, type Saved, saveAttachment } from '../attach/store';
import type { VaultPlatform } from '../core/platform';
import type { Files } from '../core/files';
import type { VaultPictures } from './pictures';

export function attachHost(platform: Pick<VaultPlatform, 'vault' | 'links'>): AttachHost {
  return {
    available: (name, sourcePath) => platform.vault.attachmentPath(name, sourcePath),
    find: (target, sourcePath) => platform.links.resolve(target.split('#')[0], sourcePath),
  };
}

/** Saves a new attachment for a text in the file at [from], and lets [pictures] find it at once (the app's link index comes later). */
export function saverFor(platform: VaultPlatform & { files: Pick<Files, 'writeBytes'> }, pictures: VaultPictures): (name: string, bytes: Uint8Array, from: string) => Promise<Saved> {
  const host = attachHost(platform);
  return async (name, bytes, from) => {
    const saved = await saveAttachment({ host, files: platform.files }, name, bytes, from);
    pictures.remember(saved.path);
    return saved;
  };
}
