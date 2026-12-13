import { useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { api } from "../../lib/api";
import { useNow } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import { music } from "../../lib/music";
import type { FocusStatus } from "../../lib/types";
import { FIELD, cx } from "../ui";

export function HeroButton({
  children,
  onClick,
  tone,
  disabled,
  wide,
}: {
  children: ReactNode;
  onClick: () => void;
  tone?: "end";
  disabled?: boolean;
  /** Taller, sharing the row: the phone's Pause and End early. */
  wide?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[14px] border px-[18px] text-sm font-medium transition-colors disabled:opacity-50",
        wide ? "h-[52px] flex-1" : "h-11",
        tone === "end" ? "border-distraction/40 bg-distraction-soft text-distraction-ink hover:brightness-110" : "border-line-strong hover:bg-sunken",
      )}
    >
      {children}
    </button>
  );
}

/** Pause and mini timer, then End early, which follows the profile's rule. */
export function EndControls({
  f,
  stopPhrase,
  onChange,
  onError,
  children,
}: {
  f: FocusStatus;
  stopPhrase: string;
  onChange: () => void;
  onError: (e: string | null) => void;
  children: ReactNode;
}) {
  const phone = usePhoneLayout();
  const now = useNow(1000);
  const [ending, setEnding] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [requestedAt, setRequestedAt] = useState<number | null>(f.stopWaitSecs != null ? Date.now() - (60 - f.stopWaitSecs) * 1000 : null);
  const waitLeft = requestedAt ? Math.max(0, 60 - Math.floor((now - requestedAt) / 1000)) : null;

  const stop = async () => {
    onError(null);
    try {
      await api.stopFocus(phrase);
      music.stop();
      onChange();
    } catch (e) {
      onError(String(e));
    }
  };
  const begin = async () => {
    if (f.endEarly === "allow") return stop();
    setEnding(true);
    if (f.endEarly === "strict" && requestedAt === null) {
      try {
        await api.requestStopFocus();
        setRequestedAt(Date.now());
      } catch (e) {
        onError(String(e));
      }
    }
  };

  if (!ending) {
    return (
      <div className="flex flex-wrap justify-center gap-2.5">
        {children}
        <HeroButton tone="end" wide={phone} onClick={begin}>
          End early…
        </HeroButton>
      </div>
    );
  }
  return (
    <div role="group" aria-label="End early" className="w-full max-w-sm rounded-2xl border border-line-strong p-4 text-sm">
      {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 ? (
        <p className="text-muted">
          <Lock size={13} className="mr-1 inline" aria-hidden /> Take a breath. You can end this session in <b className="tabular text-ink">{waitLeft}s</b>.
        </p>
      ) : (
        <>
          <label className="mb-2 block text-muted">
            Type <b className="text-ink">{stopPhrase}</b> to end now. Unfinished sessions are saved as ended early.
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mt-2 w-full", phone && "min-h-12")} autoFocus />
          </label>
          <div className="flex gap-2">
            <HeroButton tone="end" onClick={stop} disabled={phrase.trim().toLowerCase() !== stopPhrase.toLowerCase()}>
              End session
            </HeroButton>
            <HeroButton onClick={() => setEnding(false)}>Keep going</HeroButton>
          </div>
        </>
      )}
      {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 && (
        <button type="button" onClick={() => setEnding(false)} className={cx("mt-2 text-xs text-focus-ink hover:underline", phone && "min-h-11")}>
          Keep going
        </button>
      )}
    </div>
  );
}
