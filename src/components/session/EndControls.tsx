import { useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { api } from "../../lib/api";
import { useBackToClose, useNow } from "../../lib/hooks";
import { countdown } from "../../lib/format";
import { usePhoneLayout } from "../../lib/nav";
import { music } from "../../lib/music";
import type { FocusStatus } from "../../lib/types";
import { Button, Dialog, ErrorNote, FIELD, cx } from "../ui";
import { useLeft } from "./running";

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

/** Phones: ending early is confirmed in a bottom sheet. The strict wait comes first. */
export function PhoneEndConfirm({
  name,
  left,
  waitSecs,
  stopPhrase,
  phrase,
  ready,
  error,
  onPhrase,
  onKeep,
  onEnd,
}: {
  name: string;
  left: number;
  /** Seconds still to wait; 0 when the phrase can be typed. */
  waitSecs: number;
  stopPhrase: string;
  phrase: string;
  ready: boolean;
  error: string | null;
  onPhrase: (value: string) => void;
  onKeep: () => void;
  onEnd: () => void;
}) {
  return (
    <Dialog title={`End ${name} early?`} onClose={onKeep}>
      {waitSecs > 0 ? (
        <p className="text-[13px] text-muted">
          Take a breath. You can end this session in <b className="tabular text-ink">{waitSecs}s</b>.
        </p>
      ) : (
        <>
          <p className="break-words text-[13px] text-muted">
            <span className="tabular">{countdown(left)}</span> left. Type <b className="text-ink">{stopPhrase}</b> to end now. Unfinished sessions are saved as ended early.
          </p>
          <label className="text-xs text-muted">
            Phrase
            <input value={phrase} onChange={(e) => onPhrase(e.target.value)} className={cx(FIELD, "mt-1.5 min-h-12 w-full")} autoFocus />
          </label>
        </>
      )}
      <ErrorNote error={error} />
      <Button size="touch" variant="primary" onClick={onKeep}>
        Keep focusing
      </Button>
      {waitSecs <= 0 && (
        <HeroButton tone="end" onClick={onEnd} disabled={!ready}>
          End session
        </HeroButton>
      )}
    </Dialog>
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

  const [failed, setFailed] = useState<string | null>(null);
  const sheet = useBackToClose(() => setEnding(false));
  const left = useLeft(f);
  const ready = phrase.trim().toLowerCase() === stopPhrase.toLowerCase();
  const keep = () => (phone ? sheet.back() : setEnding(false));
  const fail = (e: unknown) => {
    setFailed(String(e));
    onError(String(e));
  };

  const stop = async () => {
    setFailed(null);
    onError(null);
    try {
      await api.stopFocus(phrase);
      music.stop();
      onChange();
    } catch (e) {
      fail(e);
    }
  };
  const begin = async () => {
    if (f.endEarly === "allow") return stop();
    setEnding(true);
    setFailed(null);
    if (phone) sheet.show();
    if (f.endEarly === "strict" && requestedAt === null) {
      try {
        await api.requestStopFocus();
        setRequestedAt(Date.now());
      } catch (e) {
        fail(e);
      }
    }
  };

  const buttons = (
    <div className="flex flex-wrap justify-center gap-2.5">
      {children}
      <HeroButton tone="end" wide={phone} onClick={begin}>
        End early…
      </HeroButton>
    </div>
  );
  if (!ending) return buttons;
  if (phone)
    return (
      <>
        {buttons}
        <PhoneEndConfirm
          name={f.subject || f.label}
          left={left}
          waitSecs={f.endEarly === "strict" ? (waitLeft ?? 0) : 0}
          stopPhrase={stopPhrase}
          phrase={phrase}
          ready={ready}
          error={failed}
          onPhrase={setPhrase}
          onKeep={keep}
          onEnd={stop}
        />
      </>
    );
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
            <input value={phrase} onChange={(e) => setPhrase(e.target.value)} className={cx(FIELD, "mt-2 w-full")} autoFocus />
          </label>
          <div className="flex gap-2">
            <HeroButton tone="end" onClick={stop} disabled={!ready}>
              End session
            </HeroButton>
            <HeroButton onClick={keep}>Keep going</HeroButton>
          </div>
        </>
      )}
      {f.endEarly === "strict" && waitLeft !== null && waitLeft > 0 && (
        <button type="button" onClick={() => setEnding(false)} className="mt-2 text-xs text-focus-ink hover:underline">
          Keep going
        </button>
      )}
    </div>
  );
}
