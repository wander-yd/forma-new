// How a menu row names its key. Only calculates.

/** 'Mod+X' as the user's keyboard names it: Ctrl+X, or Cmd+X on a Mac. */
export function hintText(hint: string, mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)): string {
  return hint.replace(/Mod\+/g, mac ? 'Cmd+' : 'Ctrl+');
}

