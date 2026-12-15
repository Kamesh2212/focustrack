import { fmtDuration } from "../../lib/format";

/** Productive time today (outer ring) and distracted time (inner ring), against Focus first's target when it's on. */
export function DayRing({ productive, distracting, target }: { productive: number; distracting: number; target: number | null }) {
  const scale = Math.max(1, target ?? productive + distracting);
  const arc = (r: number, secs: number) => {
    const len = 2 * Math.PI * r;
    return `${Math.min(1, secs / scale) * len} ${len}`;
  };
  const label = `${fmtDuration(productive)} productive${target ? ` of ${fmtDuration(target)}` : ""}, ${fmtDuration(distracting)} distracted`;
  return (
    <div className="relative h-[180px] w-[180px] shrink-0">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label={label}>
        <circle cx="90" cy="90" r="80" fill="none" className="stroke-line" strokeWidth="12" />
        {productive > 0 && <circle cx="90" cy="90" r="80" fill="none" className="stroke-focus" strokeWidth="12" strokeLinecap="round" strokeDasharray={arc(80, productive)} transform="rotate(-90 90 90)" />}
        <circle cx="90" cy="90" r="62" fill="none" className="stroke-line" strokeWidth="5" />
        {distracting > 0 && <circle cx="90" cy="90" r="62" fill="none" className="stroke-distraction" strokeWidth="5" strokeLinecap="round" strokeDasharray={arc(62, distracting)} transform="rotate(-90 90 90)" />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className="tabular font-display text-[32px] font-semibold">{fmtDuration(productive)}</span>
        <span className="text-xs text-muted">{target ? `of ${fmtDuration(target)} focus` : "productive"}</span>
      </div>
    </div>
  );
}
