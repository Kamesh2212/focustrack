import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { openPage } from "../lib/nav";
import { rememberMode, rememberedMode, type SessionMode } from "../lib/session";
import { SessionStarter } from "../components/session/SessionStarter";
import { Card, Segmented } from "../components/ui";

/** Set up a focus or study session (#113). Opened from Today, Study and Sessions. */
export default function NewSession() {
  const [mode, setMode] = useState<SessionMode>(rememberedMode);
  const focus = useLoad(() => api.focus(), []);
  const pick = (m: SessionMode) => {
    setMode(m);
    rememberMode(m);
  };

  return (
    <>
      <header className="mb-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label="Back to Today"
          onClick={() => openPage("dashboard")}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong text-ink hover:bg-sunken"
        >
          <ChevronLeft size={18} />
        </button>
        <h1 className="flex-1 font-display text-[26px] font-semibold tracking-tight">New session</h1>
        <Segmented
          label="Kind"
          value={mode}
          onChange={pick}
          options={[
            { value: "focus", label: "Focus" },
            { value: "study", label: "Study" },
          ]}
        />
      </header>
      {focus.data?.active ? (
        <Card>
          <p className="text-sm">
            A session is already running.{" "}
            <button type="button" onClick={() => openPage("dashboard")} className="text-focus-ink hover:underline">
              See it on Today
            </button>
          </p>
        </Card>
      ) : (
        // A new form for each kind, so each starts with its own usual profile.
        <SessionStarter key={mode} mode={mode} onStarted={() => openPage("dashboard")} />
      )}
    </>
  );
}
