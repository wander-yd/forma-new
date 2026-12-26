// A page listener that goes when the thing that asked for it does.

/** Listens to [type] on [el]; [until] is handed what takes the listener off again. */
export function listen<K extends keyof HTMLElementEventMap>(until: (off: () => void) => void, el: HTMLElement, type: K, f: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void;
export function listen<K extends keyof DocumentEventMap>(until: (off: () => void) => void, el: Document, type: K, f: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions): void;
export function listen(until: (off: () => void) => void, el: EventTarget, type: string, f: (e: never) => void, opts?: AddEventListenerOptions): void {
  const run = f as unknown as EventListener;
  el.addEventListener(type, run, opts);
  until(() => el.removeEventListener(type, run, opts));
}

/** [target] as an element, also one of a pop-out window (its Element is another one). */
export const elementOf = (target: EventTarget | null): Element | null => (target && 'closest' in target ? target as Element : null);
