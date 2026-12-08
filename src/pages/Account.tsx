import { useEffect } from "react";
import { X } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import { useLoad } from "../lib/hooks";
import type { SyncStatus } from "../lib/types";
import { AccountForm, type AccountFormProps } from "../components/account/AccountForm";
import { cx } from "../components/ui";
import { FOCUS_RING } from "../components/insights/shared";

/** Tells the main window the account changed, then closes this window (destroyed by the backend). */
export async function finishAccount() {
  await accountWindow.notifyMain();
  await api.closeAccountWindow();
}

/** Kept on an object so tests can watch it. */
export const accountWindow = {
  /** Settings in the main window reloads its sync status. */
  notifyMain: async () => {
    if (!isTauri) return;
    const { emitTo } = await import("@tauri-apps/api/event");
    await emitTo("main", "ft-sync-changed").catch(logged("Account: notify"));
  },
};

/** The X: also tells the main window, since an account may exist by now (created, recovery key not yet confirmed). */
export const closeAccount = () => finishAccount().catch(logged("Account: close"));

/**
 * The sign-in window (#125): sign in to sync or create an account, opened from
 * Settings on desktop. After creating an account it shows the recovery key and
 * stays open until Done.
 */
export default function Account() {
  const { data: status } = useLoad(() => api.syncStatus(), []);

  // Follow the app's light/dark setting.
  useEffect(() => {
    api.settings()
      .then((s) => {
        const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", dark);
      })
      .catch(logged("Account: theme"));
  }, []);

  return <AccountWindowView status={status ?? null} onClose={closeAccount} onDone={() => void finishAccount().catch(logged("Account: done"))} />;
}

export function AccountWindowView({
  status,
  onClose,
  onDone,
  initial,
}: {
  status: SyncStatus | null;
  onClose: () => void;
  onDone: () => void;
  initial?: AccountFormProps["initial"];
}) {
  return (
    <div className="flex h-screen flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface text-ink">
      <div data-tauri-drag-region className="flex h-9 shrink-0 cursor-move select-none items-center border-b border-line pl-4 pr-1.5 text-xs text-muted">
        <span data-tauri-drag-region className="min-w-0 flex-1 truncate">
          FocusTrack
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          title="Close"
          className={cx("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink", FOCUS_RING)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-[26px] py-6">
        <h1 className="font-display text-xl font-semibold">Sync your devices</h1>
        {status ? (
          <AccountForm status={status} onDone={onDone} initial={initial} />
        ) : (
          <p className="text-sm text-muted">Loading…</p>
        )}
      </main>
    </div>
  );
}
