import type { Insight } from "../../lib/types";
import { Card } from "../ui";

const DOT: Record<Insight["tone"], string> = { good: "var(--ft-ok)", warn: "var(--ft-distraction)", info: "var(--ft-focus)" };

/** Short sentences about what moved; a dot colours each by its tone. */
export function ChangesCard({ insights }: { insights: Insight[] }) {
  return (
    <Card className="min-[900px]:col-span-4" title="What changed">
      {insights.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">Nothing stands out yet.</p>
      ) : (
        <ul className="space-y-3">
          {insights.map((i) => (
            <li key={i.text} className="flex items-start gap-2.5 text-[13px] leading-normal">
              <span aria-hidden className="mt-[7px] h-2 w-2 shrink-0 rounded-full" style={{ background: DOT[i.tone] }} />
              <span className="min-w-0">{i.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
