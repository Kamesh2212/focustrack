import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { api } from "../../lib/api";
import { Button, ConfirmButton, cx } from "../ui";
import { SELECT, SettingRow, TOUCH_SELECT } from "./shared";

const RETENTION: { days: number | null; label: string }[] = [
  { days: null, label: "Forever" },
  { days: 730, label: "2 years" },
  { days: 365, label: "1 year" },
  { days: 180, label: "6 months" },
  { days: 90, label: "3 months" },
  { days: 30, label: "30 days" },
];

const DELETE_RANGES: { value: string; label: string; days: number | null }[] = [
  { value: "all", label: "Everything", days: null },
  { value: "30", label: "Older than 30 days", days: 30 },
  { value: "90", label: "Older than 3 months", days: 90 },
  { value: "365", label: "Older than 1 year", days: 365 },
];

function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Runs one sync action, then words how it ended. */
export type SyncRun = (what: string, fn: () => Promise<string | void>) => void;

/** The synced history and the account itself: how long it's kept, exporting it and deleting it. */
export function SyncDataRows({
  retention,
  retentionLoading,
  reloadRetention,
  busy,
  run,
  initialPassword = "",
  touch,
}: {
  /** Days of synced history the server keeps (null: forever). */
  retention: number | null;
  retentionLoading?: boolean;
  reloadRetention: () => void;
  /** The action running now. */
  busy: string | null;
  run: SyncRun;
  initialPassword?: string;
  /** Phones: 44px controls. */
  touch?: boolean;
}) {
  const [range, setRange] = useState("all");
  const [password, setPassword] = useState(initialPassword);
  const deleteRange = DELETE_RANGES.find((x) => x.value === range) ?? DELETE_RANGES[0];

  const select = touch ? TOUCH_SELECT : SELECT;
  const size = touch ? "touch" : undefined;

  return (
    <>
      <SettingRow
        title="Keep synced history"
        desc="Older history is deleted from the server automatically. History already on your devices isn't affected."
        keywords="retention"
      >
        <select
          value={retention === null ? "" : String(retention)}
          disabled={!!busy || retentionLoading}
          onChange={(e) => {
            const days = e.target.value === "" ? null : Number(e.target.value);
            run("retention", async () => {
              await api.syncSetRetention(days);
              reloadRetention();
              return days
                ? `History older than ${RETENTION.find((r) => r.days === days)?.label} is now deleted from the server.`
                : "Synced history is kept until you delete it.";
            });
          }}
          className={select}
          aria-label="Keep synced history"
        >
          {RETENTION.map((r) => (
            <option key={r.label} value={r.days ?? ""}>
              {r.label}
            </option>
          ))}
        </select>
      </SettingRow>

      <SettingRow title="Export synced data" desc="Download everything in your account, decrypted, as a JSON file." keywords="download backup json">
        <Button size={size} disabled={!!busy} onClick={() => run("export", async () => `Saved to ${await api.syncExport()}`)}>
          {busy === "export" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export
        </Button>
      </SettingRow>

      <SettingRow
        title="Delete synced history"
        desc="Removes it from the server and from all your devices. Limits, goals and settings stay."
        keywords="clear erase"
      >
        <div className="flex flex-wrap items-center gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value)} className={select} aria-label="What to delete">
            {DELETE_RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <ConfirmButton
              size={size}
            tone="danger"
            label="Delete…"
            confirmLabel="Delete from all devices"
            onConfirm={() =>
              run("delete", async () => {
                const n = await api.syncDeleteHistory(deleteRange.days === null ? null : daysAgo(deleteRange.days), null);
                return `Deleted ${n} record${n === 1 ? "" : "s"} from the server. Your other devices remove their copies when they next sync.`;
              })
            }
          />
        </div>
      </SettingRow>

      <SettingRow
        title="Delete account"
        desc="Deletes your account and everything stored in it, and signs out all your devices. History already on each device stays there until you clear it under Privacy and data."
        keywords="remove close account"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
            className={cx(select, "w-44 min-w-0 max-w-full")}
            aria-label="Password to delete the account"
          />
          {password && (
            <ConfirmButton
              size={size}
              tone="danger"
              label="Delete account…"
              confirmLabel="Delete my account"
              onConfirm={() =>
                run("account", async () => {
                  await api.syncDeleteAccount(password);
                  setPassword("");
                })
              }
            />
          )}
        </div>
      </SettingRow>
    </>
  );
}
