import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "../../lib/api";
import { Button, Card, ConfirmButton } from "../ui";
import { SettingRow, SELECT, type CardProps } from "./shared";

const RETENTION_OPTIONS = [30, 90, 180, 365];

/** What FocusTrack records, where, and deleting it. */
export function PrivacyCard({ s, run }: CardProps) {
  const [retention, setRetention] = useState(90);
  return (
    <Card title="Privacy & data" className="xl:col-span-2">
      <div className="mb-2 flex gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-600" />
        <div>
          FocusTrack records only <b>which application is in the foreground</b>, the <b>domain</b> of your active
          browser tab (with the extension), <b>when</b>, and whether you are idle. It never records keystrokes, window contents, screenshots or passwords, and all data stays
          on this computer.
        </div>
      </div>
      <SettingRow title="Data location" desc={<code className="break-all">{s.dataDir}</code>}>
        <span />
      </SettingRow>
      <SettingRow title="Delete old history" desc="Remove usage records older than the selected age.">
        <div className="flex items-center gap-2">
          <select
            value={retention}
            onChange={(e) => setRetention(Number(e.target.value))}
            className={SELECT}
          >
            {RETENTION_OPTIONS.map((d) => (
              <option key={d} value={d}>
                Older than {d} days
              </option>
            ))}
          </select>
          <Button
            onClick={() =>
              run(
                () => api.deleteOlderThan(retention),
                (n) => `Deleted ${n} record${n === 1 ? "" : "s"} older than ${retention} days.`,
              )
            }
          >
            Delete
          </Button>
        </div>
      </SettingRow>
      <SettingRow title="Clear all usage history" desc="Permanently deletes every recorded session. App names and categories are kept.">
        <ConfirmButton
          label="Clear history…"
          confirmLabel="Yes, delete everything"
          onConfirm={() => run(() => api.deleteAllData(), "All usage history was deleted.")}
        />
      </SettingRow>
    </Card>
  );
}
