// How long a hover window takes to open or close, read from the page's own clock. The page clock (page.clock.install)
// also runs by itself, so on a slow machine a fixed wait of 150 or 400 ms may be past the delay already: a "not yet"
// check on a fixed wait is flaky. This watches the window instead: the time (the page's clock) from the first pointer
// move to the window being added to, or taken off, the page, however long the machine took to get there.

/** Watches the first element matching [selector]; [wait] moves the page clock ahead (as page.waitForTimeout does). */
export function hoverTiming(page, wait, selector) {
  const arm = (fromOpen) => page.evaluate(([sel, open]) => {
    const w = window.__hover ??= { first: null, opened: null, closed: null };
    if (!w.watching) {
      w.watching = true;
      // (leaving and entering an element come just before the move that caused them)
      for (const type of ['pointerout', 'pointerover', 'pointermove']) document.addEventListener(type, () => { if (w.first === null) w.first = Date.now(); }, true);
      new MutationObserver(() => {
        const here = document.querySelector(sel) !== null;
        if (here && w.opened === null) w.opened = Date.now();
        if (!here && w.opened !== null && w.closed === null) w.closed = Date.now();
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    w.first = null; w.closed = null;
    w.opened = open ? 0 : null; // 0: it is open already
  }, [selector, fromOpen]);
  const read = (key) => page.evaluate(([k]) => { const w = window.__hover; return w[k] === null || w.first === null ? null : w[k] - w.first; }, [key]);
  const until = async (key) => {
    for (let i = 0; i < 40; i++) {
      const t = await read(key);
      if (t !== null) return t;
      await wait(100);
    }
    return null;
  };
  return {
    /** Runs [go] (moves of the mouse); resolves to the ms (page clock) from the first move until the window appeared, or null if it never did. */
    async opens(go) { await arm(false); await go(); return until('opened'); },
    /** The window is open: runs [go]; resolves to the ms from the first move until it went away, or null if it stayed. */
    async closes(go) { await arm(true); await go(); return until('closed'); },
  };
}
