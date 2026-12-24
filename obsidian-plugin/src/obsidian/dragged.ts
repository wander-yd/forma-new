// What is being dragged from one of Obsidian's own lists (the file explorer, Notebook Navigator, a link): the drop of an
// .md onto the space puts it there (docs/design/embedded-markdown.md, EM5). Obsidian keeps it in `app.dragManager`
// while the drag runs (not in its published types, so every part is looked at before it is used); the page's own drag
// data says nothing while the drag is still over the map. No Obsidian at run time.

/** The vault paths of the .md files the drag [manager] holds now carries; none for any other drag, or none at all. */
export function draggedNotes(manager: unknown): string[] {
  const d = (manager as { draggable?: unknown } | null | undefined)?.draggable as { type?: unknown; file?: unknown; files?: unknown } | null | undefined;
  if (!d) return [];
  const files = d.type === 'files' && Array.isArray(d.files) ? d.files : d.type === 'file' || d.type === 'link' ? [d.file] : [];
  return files.flatMap((f: unknown) => {
    const { path, extension } = (f ?? {}) as { path?: unknown; extension?: unknown };
    return typeof path === 'string' && extension === 'md' ? [path] : [];
  });
}
