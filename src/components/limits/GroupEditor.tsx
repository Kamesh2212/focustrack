import { useState } from "react";
import { AppWindow, Globe, X } from "lucide-react";
import type { LimitMember } from "../../lib/types";
import { Button, cx } from "../ui";
import { FIELD, memberFromText, memberLabel } from "./limit";

/**
 * App groups (#6): the other apps and websites of a group limit, such as "Social media" = Instagram +
 * instagram.com + tiktok.com. They all count toward the limit and are all blocked when it's used up, on
 * every device it applies to. The group's name and first member are picked by the limit editor.
 */
export function GroupEditor({
  members,
  options,
  onChange,
}: {
  members: LimitMember[];
  options: { kind: "app" | "website"; key: string; name: string }[];
  onChange: (members: LimitMember[]) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const has = (m: LimitMember) => members.some((x) => x.kind === m.kind && x.key === m.key);
  const add = (m: LimitMember | null) => {
    setError(null);
    if (!m) return setError("Type an app (discord.exe, com.instagram.android) or a website (tiktok.com).");
    if (has(m)) return;
    if (members.length >= 50) return setError("A group can have at most 50 apps and websites.");
    onChange([...members, m]);
    setText("");
  };
  const choices = options.filter((o) => !has(o));
  return (
    <div className="text-sm">
      {members.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="In this group">
          {members.map((m) => (
            <li key={`${m.kind}:${m.key}`} className="flex h-[30px] min-w-0 items-center gap-1.5 rounded-full bg-line pl-3 pr-1.5 text-[13px]">
              {m.kind === "app" ? <AppWindow size={12} className="shrink-0 text-muted" /> : <Globe size={12} className="shrink-0 text-muted" />}
              <span className="truncate">{memberLabel(m)}</span>
              <button
                type="button"
                onClick={() => onChange(members.filter((x) => x !== m))}
                className="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full text-muted hover:bg-line-strong hover:text-ink"
                aria-label={`Remove ${memberLabel(m)} from the group`}
              >
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2">
        {choices.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const o = choices.find((c) => `${c.kind}:${c.key}` === e.target.value);
              if (o) add({ kind: o.kind, key: o.key });
            }}
            className={cx(FIELD, "w-full")}
            aria-label="Add an app or website you've used"
          >
            <option value="">Add one you&apos;ve used…</option>
            <optgroup label="Apps">
              {choices.filter((c) => c.kind === "app").map((c) => (
                <option key={`app:${c.key}`} value={`app:${c.key}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Websites">
              {choices.filter((c) => c.kind === "website").map((c) => (
                <option key={`website:${c.key}`} value={`website:${c.key}`}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          </select>
        )}
        <div className="flex w-full min-w-0 gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(memberFromText(text));
              }
            }}
            placeholder="or type: tiktok.com, discord.exe"
            className={cx(FIELD, "min-w-0 flex-1")}
            aria-label="Add an app or website by name"
          />
          <Button onClick={() => add(memberFromText(text))} disabled={!text.trim()}>
            Add
          </Button>
        </div>
      </div>
      {error && <p className="mt-1.5 text-xs text-distraction-ink">{error}</p>}
      <p className="mt-2 text-xs text-muted">Time on all of them adds up, and all of them are blocked when it&apos;s used up.</p>
    </div>
  );
}
