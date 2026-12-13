import { useEffect, useRef } from "react";

/** Phones: runs `check` now and again whenever the app comes back to the front, such as from an Android settings screen. */
export function useOnReturn(enabled: boolean, check: () => void) {
  const latest = useRef(check);
  latest.current = check;
  useEffect(() => {
    if (!enabled) return;
    const run = () => latest.current();
    run();
    const onVisible = () => document.visibilityState === "visible" && run();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled]);
}
