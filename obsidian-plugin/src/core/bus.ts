// Typed events shared by the presentation modes of one open document.

/** Event name → the arguments its listeners get. Only the names listed are allowed (a typo does not compile). */
export type EventMap<E> = { [K in keyof E]: unknown[] };

export class Bus<E extends EventMap<E>> {
  private listeners = new Map<keyof E, Set<(...args: E[keyof E]) => void>>();

  /** Listens for [name]; returns a function that stops listening. */
  on<K extends keyof E>(name: K, f: (...args: E[K]) => void): () => void {
    let set = this.listeners.get(name);
    if (!set) this.listeners.set(name, (set = new Set()));
    const g = f as unknown as (...args: E[keyof E]) => void;
    set.add(g);
    return () => { set!.delete(g); };
  }

  /** Calls every listener of [name], in the order they started listening. */
  emit<K extends keyof E>(name: K, ...args: E[K]): void {
    const set = this.listeners.get(name);
    if (!set) return;
    for (const f of [...set]) f(...args);
  }

  /** Stops every listener (the view closed). */
  clear(): void {
    this.listeners.clear();
  }
}
