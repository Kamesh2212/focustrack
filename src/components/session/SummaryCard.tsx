import type { ReactNode } from "react";
import { Play } from "lucide-react";
import { useNow } from "../../lib/hooks";
import { fmtDuration } from "../../lib/format";
import { planBlocks, planMinutes, type Timing } from "../../lib/session";
import type { BlockPreview, Profile, SyncDevice } from "../../lib/types";
import { Card, ErrorNote, cx } from "../ui";
import { BlockList } from "./BlockList";
import { END_EARLY_TEXT } from "./profile";
import type { SessionForm } from "./useSessionForm";

/** What you're about to start, and the button that starts it. */
export function SummaryCard({ form }: { form: SessionForm }) {
  const { mode, timing, preset, profile, preview, signedIn, others, alsoOn, setAlsoOn, error, starting, start } = form;
  return (
    <Card>
      <div className="flex flex-col gap-[18px]">
        <Summary timing={timing} title={preset.title} />
        <Divided>
          <HeldBack profile={profile} preview={preview} />
        </Divided>
        {signedIn && others.length > 0 && (
          <Divided>
            <AlsoRunOn others={others} picked={alsoOn} onPicked={setAlsoOn} />
          </Divided>
        )}
        <ErrorNote error={error} />
        <button
          type="button"
          onClick={start}
          disabled={starting}
          className="inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-focus text-[15px] font-semibold text-on-focus transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Play size={16} /> {mode === "study" ? "Start studying" : "Start focusing"}
        </button>
      </div>
    </Card>
  );
}

function Divided({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2.5 border-t border-line pt-4">{children}</div>;
}

/** Name, length, end time and the rounds as a strip. */
function Summary({ timing, title }: { timing: Timing; title: string }) {
  const now = useNow(30_000);
  const mins = planMinutes(timing);
  const ends = new Date(now + mins * 60_000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <p className="text-xs text-muted">You're about to start</p>
      <p className="mt-1 font-display text-2xl font-semibold">
        {title} · {fmtDuration(mins * 60)}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        {timing.rounds > 1 ? `${timing.rounds} × ${timing.focusMins} min · ` : ""}ends around {ends}
      </p>
      <div className="mt-3.5 flex h-2.5 gap-1" aria-hidden="true">
        {planBlocks(timing).map((b, i) => (
          <span key={i} style={{ flex: b.mins }} className={cx("rounded", b.kind === "focus" ? "bg-focus" : "bg-line-strong")} />
        ))}
      </div>
    </div>
  );
}

/** What the chosen profile blocks, and how the session can end early. */
function HeldBack({ profile, preview }: { profile: Profile | null; preview: BlockPreview | null }) {
  if (!profile) return <p className="text-xs text-muted">No blocking: just a timer. Everything stays open.</p>;
  return (
    <>
      <span className="text-xs text-muted">{profile.mode === "allow_only" ? `${profile.name} allows only` : `${profile.name} holds back`}</span>
      {preview ? <BlockList preview={preview} /> : <p className="text-xs text-muted">Working out what will be blocked…</p>}
      <p className="text-xs leading-relaxed text-muted">
        {profile.unblockOnBreaks ? "Opens again during breaks." : "Stays on through breaks."} {END_EARLY_TEXT[profile.endEarly]}.
      </p>
    </>
  );
}

/** Other devices to run the session on (#71). */
function AlsoRunOn({ others, picked, onPicked }: { others: SyncDevice[]; picked: string[]; onPicked: (ids: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-xs text-muted">Also run on</legend>
      {others.map((d) => (
        <label key={d.id} className="flex items-center gap-2.5 text-[13px]">
          <input
            type="checkbox"
            checked={picked.includes(d.id)}
            onChange={(e) => onPicked(e.target.checked ? [...picked, d.id] : picked.filter((x) => x !== d.id))}
            className="h-4 w-4 accent-[var(--ft-focus)]"
          />
          {d.name}
          <span className="ml-auto text-[11px] text-muted">{d.online ? "online" : "offline"}</span>
        </label>
      ))}
      {picked.length > 0 && (
        <p className="text-xs leading-relaxed text-muted">
          They join at their next sync, usually within a minute, with the same blocking. Ending the session on any of them ends it everywhere.
        </p>
      )}
    </fieldset>
  );
}
