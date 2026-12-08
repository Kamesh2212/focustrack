import { api } from "../../lib/api";
import type { AdminMode } from "../../lib/types";
import { Button } from "../ui";
import type { Run } from "./shared";

/** Games FocusTrack couldn't close because they run as administrator. Windows only. */
export function AdminWarning({ admin, run }: { admin: AdminMode | null; run: Run }) {
  if (!admin || admin.elevated || admin.needsAdmin.length === 0) return null;
  const one = admin.needsAdmin.length === 1;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-[14px] bg-distraction-soft px-4 py-3.5 text-[13px] text-distraction-ink">
      <span className="min-w-0 flex-[1_1_300px]">
        FocusTrack couldn&apos;t close {admin.needsAdmin.join(", ")} because {one ? "it runs" : "they run"} as administrator.
      </span>
      <Button variant="danger" onClick={() => run(() => api.enableAdminMode())}>
        Turn on Administrator mode
      </Button>
    </div>
  );
}
