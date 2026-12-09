"use client";

import { useEffect, useRef } from "react";

/**
 * Calls `load` immediately, then every `intervalMs` while the tab is visible.
 * Also reloads straight away when the tab becomes visible again or the window
 * regains focus, so a change saved in another tab shows up without waiting
 * for the next tick. Hidden tabs skip polling to spare the engine.
 */
export function usePolling(load: () => unknown, intervalMs: number, shouldPoll: () => boolean = () => true) {
  const loadRef = useRef(load);
  const shouldPollRef = useRef(shouldPoll);
  loadRef.current = load;
  shouldPollRef.current = shouldPoll;

  useEffect(() => {
    let lastRun = 0;
    const run = () => {
      lastRun = Date.now();
      void loadRef.current();
    };
    const tick = () => {
      if (!document.hidden && shouldPollRef.current()) run();
    };
    // Focus and visibilitychange often fire together; collapse them into one reload.
    const onReturn = () => {
      if (!document.hidden && Date.now() - lastRun > 1000) run();
    };
    run();
    const timer = window.setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [load, intervalMs]);
}
