import { useCallback, useState, type ReactNode } from "react";
import { usePhoneLayout } from "../lib/nav";
import { attempt, typedPhrase } from "../lib/phrase";
import { Button, FIELD, cx } from "./ui";

/** Asks for the stop phrase before a change that would open a block. */
export function PhraseConfirm({ children, onConfirm, onKeep }: { children: ReactNode; onConfirm: (phrase: string) => void; onKeep: () => void }) {
  const [phrase, setPhrase] = useState("");
  const phone = usePhoneLayout();
  const size = phone ? "touch" : undefined;
  return (
    <div className="mt-4 w-full rounded-2xl border border-line-strong bg-sunken p-3 text-sm">
      <p className="mb-2 break-words text-muted">{children}</p>
      <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mb-2 w-full", phone && "min-h-11")} aria-label="Confirmation phrase" autoFocus />
      <div className="flex gap-2">
        <Button size={size} variant="danger" disabled={!typedPhrase(phrase)} onClick={() => onConfirm(phrase)}>
          Confirm
        </Button>
        <Button size={size} onClick={onKeep}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/**
 * Runs a change and, when it's refused for want of the stop phrase, shows
 * `prompt` and runs it again with what was typed.
 */
export function usePhraseGate() {
  const [pending, setPending] = useState<{ message: string; retry: (phrase: string) => void } | null>(null);
  const run = async (action: (phrase?: string) => Promise<unknown>, done?: () => void, failed?: (message: string) => void, phrase?: string) => {
    const r = await attempt(action, phrase);
    if (r.state === "ask") return setPending({ message: r.message, retry: (p) => run(action, done, failed, p) });
    setPending(null);
    if (r.state === "done") done?.();
    else failed?.(r.message);
  };
  const cancel = useCallback(() => setPending(null), []);
  const prompt = pending && (
    <PhraseConfirm onConfirm={pending.retry} onKeep={cancel}>
      {pending.message}
    </PhraseConfirm>
  );
  return { run, prompt, cancel };
}
