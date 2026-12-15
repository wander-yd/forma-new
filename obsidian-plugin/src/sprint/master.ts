// Which file is the master map. Sprints live in that one file in the first version (docs/design/sprint-view.md, decision
// 5), and the plugin keeps the path (Settings → Master map). The views ask here, so they need not know the plugin.

let masterPath: () => string = () => '';

/** main.ts gives the way to read the Master map setting (a vault path; '' when none is picked). */
export function setMasterMap(read: () => string): void { masterPath = read; }

/** The vault path of the master map, or '' when none is picked. */
export const masterMapPath = (): string => masterPath();

/** Is [path], the open file's path, the master map? */
export function isMasterMap(path: string | null | undefined): boolean {
  const master = masterPath();
  return !!path && master !== '' && path === master;
}
