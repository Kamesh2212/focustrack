import { Medal } from "lucide-react";
import type { Achievement } from "../../lib/types";
import { Card, cx } from "../ui";

function AchievementTile({ a }: { a: Achievement }) {
  const pct = Math.round(Math.max(0, Math.min(1, a.progress)) * 100);
  return (
    <li className={cx("flex min-w-0 flex-col gap-2 rounded-2xl bg-sunken p-4", !a.earned && a.progress <= 0 && "opacity-60")}>
      <span
        className={cx(
          "flex h-9 w-9 items-center justify-center rounded-full",
          a.earned ? "bg-focus-soft text-focus-ink" : "bg-line text-muted",
        )}
      >
        <Medal size={18} aria-hidden fill={a.earned ? "currentColor" : "none"} fillOpacity={a.earned ? 0.25 : 0} />
      </span>
      <p className="text-sm font-medium">
        {a.title}
        <span className="sr-only">{a.earned ? " (earned)" : ` (${pct}%)`}</span>
      </p>
      <p className="text-xs leading-snug text-muted">{a.detail}</p>
      <div className="mt-auto h-1 overflow-hidden rounded-sm bg-line" aria-hidden>
        <div className={cx("h-full rounded-sm", a.earned ? "bg-focus" : "bg-focus/60")} style={{ width: `${a.earned ? 100 : pct}%` }} />
      </div>
    </li>
  );
}

/** Every achievement, earned or not, with how far along each is. */
export function AchievementGrid({ achievements }: { achievements: Achievement[] }) {
  const earned = achievements.filter((a) => a.earned).length;
  return (
    <Card title="Achievements" action={<span className="text-xs text-muted">{earned} of {achievements.length}</span>}>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {achievements.map((a) => (
          <AchievementTile key={a.id} a={a} />
        ))}
      </ul>
    </Card>
  );
}
