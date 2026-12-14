import { LockKeyhole } from "lucide-react";
import type { SyncStatus } from "../../lib/types";
import { AccountForm, RecoveryKey } from "../account/AccountForm";
import { Dialog, ErrorNote } from "../ui";

const SENT =
  "Synced: app names, website domains (never full addresses), times and durations, focus sessions, limits, goals, blocking profiles and the categories you pick. Never: keystrokes, window contents, notes or private browsing.";

/** What sync sends, shown beside the computer's sign-in button. */
export function SyncPrivacyNote() {
  return (
    <div className="flex gap-2.5 rounded-[14px] bg-sunken p-3">
      <LockKeyhole size={16} className="mt-0.5 shrink-0 text-ok" />
      <div>
        <b className="text-ink">End-to-end encrypted.</b> Your devices encrypt everything before it leaves this computer; the
        server can't read it. {SENT}
      </div>
    </div>
  );
}

/** Phones: signing in or creating an account on a full screen, then the recovery key. */
export function PhoneSignIn({
  status,
  recoveryKey,
  onRecoveryKey,
  onDone,
  onClose,
}: {
  status: SyncStatus;
  /** Set once an account has just been created. */
  recoveryKey: string | null;
  onRecoveryKey: (key: string) => void;
  onDone: () => void;
  onClose: () => void;
}) {
  // Counts as a row, so its settings group stays visible whatever is searched.
  return (
    <div data-setting-row data-setting-block>
      <Dialog full title="Sync your devices" onClose={onClose}>
        {recoveryKey ? (
          <RecoveryKey value={recoveryKey} onDone={onDone} />
        ) : (
          <>
            {status.state === "signed_out" && <ErrorNote error={status.lastError} />}
            <AccountForm variant="inline" status={status} onDone={onDone} onRecoveryKey={onRecoveryKey} />
            {/* The form already says it's end-to-end encrypted. */}
            <p className="text-xs leading-relaxed text-muted">{SENT}</p>
          </>
        )}
      </Dialog>
    </div>
  );
}
