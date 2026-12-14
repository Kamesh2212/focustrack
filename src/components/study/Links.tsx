import { useState } from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { Button, Card, ErrorNote, FIELD } from "../ui";
import { FORM, useSave } from "./shared";

export function Resources() {
  const { data, reload } = useLoad(() => api.resources(), []);
  const { error, run } = useSave(reload);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [subject, setSubject] = useState("");
  const add = () =>
    run(
      () => api.addResource(title, url, subject || null),
      () => {
        setTitle("");
        setUrl("");
        setSubject("");
        setAdding(false);
      },
    );
  return (
    <Card
      title="Saved links"
      action={
        !adding && (
          <Button onClick={() => setAdding(true)}>
            <Plus size={15} /> Link
          </Button>
        )
      }
    >
      <ErrorNote error={error} />
      {adding && (
        <div className={FORM}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name" className={FIELD} aria-label="Name" autoFocus />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={FIELD} aria-label="Address" />
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" className={FIELD} aria-label="Subject" />
          <div className="flex gap-2">
            <Button variant="primary" onClick={add}>
              Save
            </Button>
            <Button onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {data?.length ? (
        <ul className="mb-3 flex flex-col gap-1.5">
          {data.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-xl bg-sunken px-3 py-2.5 text-[13px]">
              <Link2 size={14} className="shrink-0 text-muted" aria-hidden />
              <button type="button" onClick={() => run(() => api.openUrl(r.url))} className="min-w-0 flex-1 text-left hover:text-focus-ink">
                <span className="block truncate">{r.title}</span>
                <span className="block truncate text-[11px] text-muted">{r.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}</span>
              </button>
              {r.subject && <span className="hidden shrink-0 text-xs text-muted sm:block">{r.subject}</span>}
              <button type="button" onClick={() => run(() => api.deleteResource(r.id))} className="rounded-lg p-1 text-muted hover:text-distraction-ink" aria-label={`Remove ${r.title}`}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="mb-2 text-sm text-muted">No saved links yet.</p>
      )}
      <p className="text-[11px] text-muted">Course pages, videos and docs you keep coming back to. Opens in your browser.</p>
    </Card>
  );
}
