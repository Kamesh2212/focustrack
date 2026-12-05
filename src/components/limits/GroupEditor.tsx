import { useState } from "react";
import { AppWindow, Globe, Layers, X } from "lucide-react";
import type { LimitMember } from "../../lib/types";
import { Button, cx } from "../ui";
import { FIELD, memberFromText, memberLabel } from "./limit";

/**
 * App groups (#6): one limit for several apps and websites, such as "Social
 * media" = Instagram + instagram.com + tiktok.com. They all count toward the
 * limit and are all blocked when it's used up, on every device it applies to.
 */
export function GroupEditor({
  label,
  members,
  options,
  onChange,
}: {
  label: string;
  members: LimitMember[];
  options: { kind: "app" | "website"; key: string; name: string }[];
  onChange: (label: string, members: LimitMember[]) => void;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const has = (m: LimitMember) => members.some((x) => x.kind === m.kind && x.key === m.key);
  const add = (m: LimitMember | null) => {
    setError(null);
    if (!m) return setError("Type an app (discord.exe, com.instagram.android) or a website (tiktok.com).");
    if (has(m)) return;
    if (members.length >= 50) return setError("A group can have at most 50 apps and websites.");
    onChange(label, [...members, m]);
    setText("");
  };
  const choices = options.filter((o) => !has(o));
  return (
    <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm dark:border-slate-700">
      <div className="mb-1 flex items-center gap-1.5 font-medium">
        <Layers size={14} className="text-indigo-500" /> Group (optional)
      </div>
      <p className="mb-2 text-xs text-slate-500">
        Add more apps and websites to share this limit: time on all of them adds up, and all of them are blocked when it&apos;s used up.
      </p>
      <input
        value={label}
        onChange={(e) => onChange(e.target.value, members)}
        placeholder="Group name, e.g. Social media"
        maxLength={60}
        className={cx(FIELD, "mb-2 w-full")}
        aria-label="Group name"
      />
      {members.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="In this group">
          {members.map((m) => (
            <li
              key={`${m.kind}:${m.key}`}
              className="flex items-center gap-1 rounded-full bg-indigo-50 py-0.5 pl-2 pr-1 text-xs text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
            >
              {m.kind === "app" ? <AppWindow size={11} /> : <Globe size={11} />}
              {memberLabel(m)}
              <button
                type="button"
                onClick={() => onChange(label, members.filter((x) => x !== m))}
                className="rounded-full p-0.5 hover:bg-indigo-100 dark:hover:bg-indigo-900"
                aria-label={`Remove ${memberLabel(m)} from the group`}
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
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
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
