import { useState } from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { useLoad } from "../../lib/hooks";
import { usePhoneLayout } from "../../lib/nav";
import { Button, Card, ErrorNote, FIELD, cx } from "../ui";
import { AddButton, Disclosure, FORM, FormActions, useSave } from "./shared";

export function Resources() {
  const { data, reload } = useLoad(() => api.resources(), []);
  const { error, run } = useSave(reload);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [subject, setSubject] = useState("");
  const phone = usePhoneLayout();
  const field = cx(FIELD, phone && "min-h-11");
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
  const content = (
    <>
      <ErrorNote error={error} />
      {adding && (
        <div className={FORM}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name" className={field} aria-label="Name" autoFocus />
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={field} aria-label="Address" />
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject (optional)" className={field} aria-label="Subject" />
          <FormActions onSave={add} onCancel={() => setAdding(false)} />
        </div>
      )}
      {data?.length ? (
        <ul className="mb-3 flex flex-col gap-1.5">
          {data.map((r) => (
            <li key={r.id} className={cx("flex items-center gap-3 rounded-xl bg-sunken px-3 text-[13px]", phone ? "py-1" : "py-2.5")}>
              <Link2 size={14} className="shrink-0 text-muted" aria-hidden />
              <button type="button" onClick={() => run(() => api.openUrl(r.url))} className={cx("min-w-0 flex-1 text-left hover:text-focus-ink", phone && "min-h-11")}>
                <span className="block truncate">{r.title}</span>
                <span className="block truncate text-[11px] text-muted">
                  {r.url.replace(/^https?:\/\//, "").replace(/\/.*$/, "")}
                  {phone && r.subject && ` · ${r.subject}`}
                </span>
              </button>
              {!phone && r.subject && <span className="hidden shrink-0 text-xs text-muted sm:block">{r.subject}</span>}
              <button type="button" onClick={() => run(() => api.deleteResource(r.id))} className={cx("rounded-lg text-muted hover:text-distraction-ink", phone ? "flex h-11 w-11 shrink-0 items-center justify-center" : "p-1")} aria-label={`Remove ${r.title}`}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="mb-2 text-sm text-muted">No saved links yet.</p>
      )}
      <p className="text-[11px] text-muted">Course pages, videos and docs you keep coming back to. Opens in your browser.</p>
      {phone && !adding && <AddButton onClick={() => setAdding(true)}>Add link</AddButton>}
    </>
  );
  if (phone) {
    const n = data?.length ?? 0;
    return (
      <Disclosure title="Saved links" sub={`${n} ${n === 1 ? "resource" : "resources"}`}>
        {content}
      </Disclosure>
    );
  }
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
      {content}
    </Card>
  );
}
