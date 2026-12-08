import { ShieldAlert } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { Button, Card } from "../ui";
import { SettingRow, type Run } from "./shared";

/** Running as administrator, to block games that do. Windows only. */
export function AdminModeCard({ run }: { run: Run }) {
  const admin = useLoad(() => api.adminMode(), [], 15000);
  return (
    <Card title="Administrator mode">
      <SettingRow
        title={
          admin.data?.enabled
            ? admin.data.elevated
              ? "On — FocusTrack is running as administrator"
              : admin.data.needsRepair
                ? "On — needs a repair"
                : "On — restart FocusTrack to apply"
            : "Off"
        }
        desc="Some games, like Genshin Impact, run as administrator. Windows doesn't let a normal app close them, so FocusTrack needs administrator rights to block them. Turning this on asks Windows for permission once and starts FocusTrack that way at sign-in."
      >
        {admin.data?.enabled ? (
          <Button onClick={() => run(() => api.disableAdminMode(), "Administrator mode turned off.")}>Turn off</Button>
        ) : (
          <Button variant="primary" onClick={() => run(() => api.enableAdminMode())}>
            <ShieldAlert size={15} /> Turn on
          </Button>
        )}
      </SettingRow>
      {admin.data?.needsRepair && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <p className="max-w-xl">
            FocusTrack is running without administrator rights: its start-up task is from an older version, which Windows
            doesn&apos;t start on battery. Repair it once (Windows asks for permission) and it starts as administrator every
            time.
          </p>
          <Button variant="primary" onClick={() => run(() => api.enableAdminMode())}>
            <ShieldAlert size={15} /> Repair
          </Button>
        </div>
      )}
      {!!admin.data?.needsAdmin.length && !admin.data.elevated && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          FocusTrack couldn't close {admin.data.needsAdmin.join(", ")} because{" "}
          {admin.data.needsAdmin.length === 1 ? "it runs" : "they run"} as administrator. Turn on Administrator mode to block{" "}
          {admin.data.needsAdmin.length === 1 ? "it" : "them"}.
        </p>
      )}
    </Card>
  );
}
