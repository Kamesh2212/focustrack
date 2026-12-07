import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import { isPhone, usePlatform } from "../lib/platform";
import { useLoad } from "../lib/hooks";
import type { LimitStatus } from "../lib/types";
import { Button, Card, Dialog, Empty, ErrorNote, PageHeader } from "../components/ui";
import { LimitEditor } from "../components/limits/LimitEditor";
import { LimitRow } from "../components/limits/LimitRow";
import { draftFrom, emptyDraft, type Draft } from "../components/limits/limit";

export default function Limits() {
  const { data, error, reload } = useLoad(() => api.limits(), [], 15000);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ draft: Draft; key: number } | null>(null);
  const limits = data ?? [];

  const phone = isPhone(usePlatform());
  // Phones can't see websites (only block them): apps first.
  const openNew = () => setEditor({ draft: emptyDraft(phone ? "app" : "website"), key: Date.now() });
  const openEdit = (l: LimitStatus) => setEditor({ key: Date.now(), draft: draftFrom(l) });

  return (
    <>
      <PageHeader
        title="Usage Limits"
        subtitle="Daily limits reset at midnight, weekly ones on Monday. Choose whether each limit just notifies you or actually blocks the app or website."
        actions={
          !editor && (
            <Button variant="primary" onClick={openNew}>
              <Plus size={15} /> Add limit
            </Button>
          )
        }
      />
      <ErrorNote error={error ?? actionError} />
      {editor && (
        <Dialog title={editor.draft.targetId === null ? "New limit" : "Edit limit"} onClose={() => setEditor(null)}>
          <LimitEditor
            key={editor.key}
            initial={editor.draft}
            existing={limits}
            onCancel={() => setEditor(null)}
            onDone={() => {
              setEditor(null);
              reload();
            }}
          />
        </Dialog>
      )}
      <Card>
        {limits.length === 0 ? (
          <Empty>No limits yet. Add one for an app or website you'd like to spend less time on.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
            {limits.map((l) => (
              <LimitRow key={l.id} l={l} onEdit={() => openEdit(l)} onChange={() => { setActionError(null); reload(); }} onError={setActionError} />
            ))}
          </ul>
        )}
      </Card>
      <p className="mt-3 text-xs text-slate-500">
        {phone
          ? "A blocked app shows FocusTrack's block screen and goes to the home screen; websites are blocked by Website blocking on this phone. The phone app, emergency calls and Settings are never blocked. "
          : "Blocked apps are asked to close first (so you can save), then closed if they're still open; they're closed again if reopened. Websites are blocked by the FocusTrack browser extension. Windows tools, File Explorer and Task Manager are never blocked. "}
        How many &quot;+15 min&quot; extensions you get per day is set in Settings.
      </p>
    </>
  );
}
