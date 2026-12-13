import { Timer } from "lucide-react";
import { countdown, dayLabel } from "../../lib/format";
import { openPage, usePhoneLayout } from "../../lib/nav";
import type { FocusStatus } from "../../lib/types";
import { Banner, Card } from "../ui";
import { MusicPlayer } from "../FocusMusic";
import { SessionNote } from "../NotesPanel";
import { notebookOf, phaseName, useLeft } from "./running";
import { RunningOn } from "./RunningOn";
import { SessionHeldBack } from "./SessionHeldBack";
import { TimerControls, TimerFace, TimerHero } from "./TimerHero";

/** The running session, as the hero of Today (#114). */
export function ActiveSession({ f, stopPhrase, onChange }: { f: FocusStatus; stopPhrase: string; onChange: () => void }) {
  const phone = usePhoneLayout();
  const notes = (
    <Card title="Notes" action={<span className="min-w-0 break-words text-xs text-muted">{notebookOf(f)}</span>}>
      <SessionNote notebook={notebookOf(f)} title={`${f.label} · ${dayLabel(f.startedAt.slice(0, 10))}`} sessionKey={f.startedAt} />
    </Card>
  );

  // Phones: one column, with Pause and End early last.
  if (phone) {
    return (
      <div className="flex min-w-0 flex-col gap-3 [&_header]:mb-2 [&_section]:p-4">
        <div aria-label="Timer" role="group" className="flex min-w-0 flex-col items-center gap-4 break-words text-center">
          <TimerFace f={f} />
        </div>
        <SessionHeldBack f={f} />
        {f.run && <RunningOn f={f} />}
        <Card>
          <div className="[&_button]:size-11 [&_input]:h-11">
            <MusicPlayer />
          </div>
        </Card>
        {notes}
        <div className="flex min-w-0 flex-col items-center gap-3 [&>div]:w-full [&>div:not([role=group])>button]:h-[52px] [&>div:not([role=group])>button]:flex-1 [&_div[role=group]_button]:min-h-11 [&_div[role=group]_input]:h-12">
          <TimerControls f={f} stopPhrase={stopPhrase} onChange={onChange} />
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <TimerHero f={f} stopPhrase={stopPhrase} onChange={onChange} />
      <aside aria-label="During this session" className="flex min-w-0 flex-col gap-4 lg:col-span-4">
        <SessionHeldBack f={f} />
        {f.run && <RunningOn f={f} />}
        {notes}
        <Card>
          <MusicPlayer />
        </Card>
      </aside>
    </div>
  );
}

/** Elsewhere than Today: a line that leads to the running session. */
export function RunningBanner({ f }: { f: FocusStatus }) {
  const left = useLeft(f);
  return (
    <Banner icon={Timer} onClick={() => openPage("dashboard")} label={`${phaseName(f)}: ${countdown(left)} left. Open it on Today.`}>
      <span className="flex-1">
        <b>{phaseName(f)}</b> · {f.subject || f.label} · <span className="tabular">{countdown(left)}</span> left
      </span>
      <span className="text-xs font-semibold">Open on Today</span>
    </Banner>
  );
}
