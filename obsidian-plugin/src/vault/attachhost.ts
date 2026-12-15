// Where a new attachment goes and which file a link means (src/attach/store.ts AttachHost), through the platform.

import type { AttachHost } from '../attach/store';
import type { VaultPlatform } from '../core/platform';

export function attachHost(platform: VaultPlatform): AttachHost {
  return {
    available: (name, sourcePath) => platform.vault.attachmentPath(name, sourcePath),
    find: (target, sourcePath) => platform.links.resolve(target.split('#')[0], sourcePath),
  };
}
