"use client";
import { useEffect } from "react";
// Poll only in visible tabs, and schedule the next tick after the current one finishes.
export function useVisiblePolling(load: () => Promise<unknown>, delay: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let disposed = false, busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      if (timer) clearTimeout(timer);
      if (!disposed && !busy && document.visibilityState === "visible") timer = setTimeout(() => void tick(), delay);
    }
    async function tick() {
      if (disposed || busy || document.visibilityState !== "visible") return;
      busy = true;
      try { await load(); } catch { /* the caller owns its error UI */ }
      finally { busy = false; schedule(); }
    }
    function visibility() {
      if (timer) clearTimeout(timer);
      if (document.visibilityState === "visible") void tick();
    }
    schedule();
    document.addEventListener("visibilitychange", visibility);
    return () => { disposed = true; if (timer) clearTimeout(timer); document.removeEventListener("visibilitychange", visibility); };
  }, [load, delay, enabled]);
}
