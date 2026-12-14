import { useEffect, useState } from "react";
import { PAGES, loadCommands, type Command } from "../lib/commands";
import { logged } from "../lib/logged";
import { startSessionMusic } from "./FocusMusic";

/**
 * What Ctrl K and the phone's search share: the commands (pages at once, the
 * rest when loaded) and running one. A failure stays in `error`; success calls
 * `onRan`.
 */
export function useCommands(onRan: () => void) {
  const [all, setAll] = useState<Command[]>(PAGES);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadCommands(startSessionMusic).then(setAll).catch(logged("Jump to: commands"));
  }, []);

  const pick = async (c: Command | undefined) => {
    if (!c || busy) return;
    setBusy(true);
    setError(null);
    try {
      await c.run();
      onRan();
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  };

  return { all, error, pick };
}
