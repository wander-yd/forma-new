// Picks the loaded views out of workspace leaves.

/**
 * The views of class [cls] among [leaves]. Obsidian keeps a placeholder (DeferredView) in a leaf until its tab is
 * shown, so `leaf.view as T` can hand back an object without T's methods; this skips those.
 */
export function viewsOf<T>(leaves: { view: unknown }[], cls: abstract new (...args: never[]) => T): T[] {
  const out: T[] = [];
  for (const l of leaves) if (l.view instanceof cls) out.push(l.view);
  return out;
}
