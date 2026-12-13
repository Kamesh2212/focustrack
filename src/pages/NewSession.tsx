import { useState } from "react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { openPage, usePhoneLayout } from "../lib/nav";
import { rememberMode, rememberedMode, type SessionMode } from "../lib/session";
import { SessionStarter } from "../components/session/SessionStarter";
import { Card, Segmented, cx } from "../components/ui";
import { PageHeader } from "../components/PageHeader";

/** Set up a focus or study session (#113). Opened from Today, Study and Sessions. */
export default function NewSession() {
  const [mode, setMode] = useState<SessionMode>(rememberedMode);
  const focus = useLoad(() => api.focus(), []);
  const phone = usePhoneLayout();
  const pick = (m: SessionMode) => {
    setMode(m);
    rememberMode(m);
  };

  const kind = (
    <Segmented
      label="Kind"
      value={mode}
      onChange={pick}
      options={[
        { value: "focus", label: "Focus" },
        { value: "study", label: "Study" },
      ]}
    />
  );

  return (
    <>
      <PageHeader
        title="New session"
        back={{ label: "Back to Today", onClick: () => openPage("dashboard") }}
        className={phone ? "mb-3" : "mb-5"}
        rowClassName="items-center gap-3"
        titleClassName="flex-1"
        actions={phone ? undefined : kind}
        controls={phone ? <div className="[&_button]:h-11 [&_button]:px-3.5 [&_button]:text-[13px]">{kind}</div> : undefined}
      />
      {focus.data?.active ? (
        <Card>
          <p className="text-sm">
            A session is already running.{" "}
            <button type="button" onClick={() => openPage("dashboard")} className={cx("text-focus-ink hover:underline", phone && "min-h-11")}>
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
