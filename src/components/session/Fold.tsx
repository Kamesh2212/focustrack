import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/** A phone row that opens to show more. */
export function Fold({ title, desc, value, open, children }: { title: string; desc?: string; value?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group min-w-0">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 break-words">
          <span className="block text-sm">{title}</span>
          {desc && <span className="block text-xs text-muted">{desc}</span>}
        </span>
        {value && <span className="min-w-0 max-w-[45%] truncate text-[13px] text-muted">{value}</span>}
        <ChevronRight size={18} className="shrink-0 text-muted group-open:rotate-90" aria-hidden />
      </summary>
      <div className="min-w-0 pt-3">{children}</div>
    </details>
  );
}
