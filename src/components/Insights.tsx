import { AlertCircle, CheckCircle2, Lightbulb } from "lucide-react";
import type { Insight } from "../lib/types";
import { Empty, cx } from "./ui";

export function InsightList({ insights }: { insights: Insight[] }) {
  if (!insights.length) return <Empty>Insights appear after a few days of tracking.</Empty>;
  return (
    <ul className="space-y-2.5">
      {insights.map((i) => {
        // Not arrows: "usage went up" is bad news for a distracting app and good news for a productive one.
        const Icon = i.tone === "good" ? CheckCircle2 : i.tone === "warn" ? AlertCircle : Lightbulb;
        return (
          <li key={i.text} className="flex gap-3 text-sm">
            <span
              className={cx(
                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
                i.tone === "good" && "bg-ok-soft text-ok-ink",
                i.tone === "warn" && "bg-distraction-soft text-distraction-ink",
                i.tone === "info" && "bg-focus-soft text-focus-ink",
              )}
            >
              <Icon size={13} />
            </span>
            <span className="leading-relaxed">{i.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
