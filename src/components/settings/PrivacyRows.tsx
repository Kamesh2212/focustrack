import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { usePhoneLayout } from "../../lib/nav";
import { usePhraseGate } from "../PhraseConfirm";
import { Button, ConfirmButton } from "../ui";
import { SettingRow, SELECT, TOUCH_SELECT, type CardProps } from "./shared";

const RETENTION_OPTIONS = [30, 90, 180, 365];

/** What FocusTrack records, shown above the privacy rows. */
export function PrivacyNote({ phone }: { phone?: boolean }) {
  if (phone)
    return (
      <p className="py-1 text-xs text-muted">Never collected: keystrokes, screenshots, window titles, full URLs or page content.</p>
    );
  return (
    <div className="flex gap-3 rounded-[18px] border border-line bg-surface p-4 text-[13px] text-muted">
      <ShieldCheck size={18} className="mt-0.5 shrink-0 text-ok" aria-hidden />
      <p>
        FocusTrack records only <b className="text-ink">which application is in the foreground</b>, the{" "}
        <b className="text-ink">domain</b> of your active browser tab (with the extension), <b className="text-ink">when</b>, and
        whether you are idle. It never records keystrokes, window contents, screenshots or passwords, and all data stays on this
        computer.
      </p>
    </div>
  );
}

/** Where the data is, and deleting it. */
export function PrivacyRows({ s, run }: CardProps) {
  const [retention, setRetention] = useState(90);
  const phone = usePhoneLayout();
  const size = phone ? "touch" : undefined;
  const gate = usePhraseGate();
  const deleteAll = () =>
    gate.run(
      (phrase) => api.deleteAllData(phrase),
      () => run(async () => {}, "All usage history was deleted."),
      (message) => run(() => Promise.reject(message)),
    );
  const deleteOld = () =>
    run(
      () => api.deleteOlderThan(retention),
      (n) => `Deleted ${n} record${n === 1 ? "" : "s"} older than ${retention} days.`,
    );
  return (
    <>
      <SettingRow title="Data location" desc={phone ? "Private app storage" : <code className="break-all">{s.dataDir}</code>} keywords="folder path database" />
      <SettingRow title="Delete old history" desc="Remove records older than this." keywords="retention records">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Delete old history"
            value={retention}
            onChange={(e) => setRetention(Number(e.target.value))}
            className={phone ? TOUCH_SELECT : SELECT}
          >
            {RETENTION_OPTIONS.map((d) => (
              <option key={d} value={d}>
                Older than {d} days
              </option>
            ))}
          </select>
          {phone ? (
            <ConfirmButton size="touch" tone="danger" label="Delete…" confirmLabel="Yes, delete" onConfirm={deleteOld} />
          ) : (
            <Button onClick={deleteOld}>Delete</Button>
          )}
        </div>
      </SettingRow>
      <SettingRow
        title="Clear all usage history"
        desc="Deletes every recorded session. App names and categories stay."
        keywords="delete erase wipe data"
        below={gate.prompt}
      >
        <ConfirmButton
          size={size}
          label="Clear…"
          confirmLabel="Yes, delete everything"
          tone="danger"
          onConfirm={deleteAll}
        />
      </SettingRow>
    </>
  );
}
