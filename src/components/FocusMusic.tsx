import { useEffect, useRef, useState } from "react";
import { ExternalLink, Music, Pause, Play } from "lucide-react";
import { api, isTauri } from "../lib/api";
import { logged } from "../lib/logged";
import { usePhoneLayout } from "../lib/nav";
import { loadPrefs, music, savePrefs, SOUNDS, type MusicPrefs, type Sound } from "../lib/music";
import { Button, Card, FIELD, Toggle, cx } from "./ui";
import { Fold } from "./session/Fold";

/** Re-renders when the player starts or stops. */
export function useMusicState() {
  const [, force] = useState(0);
  useEffect(() => {
    const off = music.onChange(() => force((n) => n + 1));
    return () => {
      off();
    };
  }, []);
  return music.playing;
}

/** Starts the chosen sound if the user wants music with sessions (call from a click). */
export function startSessionMusic() {
  const p = loadPrefs();
  if (p.autoplay) void music.play(p.sound, p.volume);
}

/**
 * Lives in the main window: lets the timer pop-up control the music, pauses it
 * during breaks and stops it when the session ends.
 */
export function useMusicController() {
  const phase = useRef<string | null>(null);
  useEffect(() => {
    if (!isTauri) return;
    let unlisten: (() => void) | undefined;
    let timer: number | undefined;
    (async () => {
      const { listen, emit } = await import("@tauri-apps/api/event");
      const report = () => emit("ft-music-state", { playing: music.playing });
      const offChange = music.onChange(report);
      const off = await listen<{ action: "toggle" | "state" }>("ft-music", ({ payload }) => {
        if (payload.action === "toggle") {
          const p = loadPrefs();
          if (music.playing) music.stop();
          else void music.play(p.sound, p.volume);
        }
        report();
      });
      unlisten = () => {
        off();
        offChange();
      };
      // Follow the session: pause during breaks, stop when it ends.
      timer = window.setInterval(async () => {
        const f = (await api.focus().catch((e) => (logged("Focus music: session")(e), null)))?.active ?? null;
        const now = f ? f.phase : null;
        const prev = phase.current;
        phase.current = now;
        const p = loadPrefs();
        if (prev && !now && music.playing) music.stop();
        if (prev === "focus" && now === "break" && p.pauseOnBreaks && music.playing) music.stop();
        if (prev === "break" && now === "focus" && p.autoplay && !music.playing) void music.play(p.sound, p.volume);
      }, 4000);
    })();
    return () => {
      unlisten?.();
      window.clearInterval(timer);
    };
  }, []);
}

/** The running session's player: play or stop, and the volume (#114). */
export function MusicPlayer() {
  const [prefs, setPrefs] = useState<MusicPrefs>(loadPrefs);
  const playing = useMusicState();
  const phone = usePhoneLayout();
  const name = SOUNDS.find((s) => s.id === prefs.sound)?.name ?? "Focus music";
  const setVolume = (volume: number) => {
    const next = { ...prefs, volume };
    setPrefs(next);
    savePrefs(next);
    music.setVolume(volume);
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-label={playing ? "Stop music" : "Play music"}
        onClick={() => (playing ? music.stop() : void music.play(prefs.sound, prefs.volume))}
        className={cx("flex shrink-0 items-center justify-center rounded-full bg-focus-soft text-focus-ink hover:brightness-110", phone ? "h-11 w-11" : "h-10 w-10")}
      >
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <div className="min-w-28 flex-1">
        <p className="text-[13px]">{name}</p>
        <p className="text-xs text-muted">{prefs.pauseOnBreaks ? "pauses on breaks" : "plays through breaks"}</p>
      </div>
      <label className="flex items-center gap-1.5 text-xs text-muted">
        Volume
        <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => setVolume(Number(e.target.value))} className={cx("w-[90px] accent-[var(--ft-focus)]", phone && "h-11")} />
      </label>
    </div>
  );
}

export function FocusMusicCard() {
  const phone = usePhoneLayout();
  const [prefs, setPrefs] = useState<MusicPrefs>(loadPrefs);
  const playing = useMusicState();
  const [error, setError] = useState<string | null>(null);
  const update = (p: Partial<MusicPrefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    savePrefs(next);
    if (p.volume !== undefined) music.setVolume(p.volume);
    if (p.sound && playing) void music.play(p.sound, next.volume);
  };

  const toggleRow = cx("flex items-center gap-2", phone && "min-h-11");
  const play = (
    <Button size={phone ? "touch" : "md"} variant={playing ? "secondary" : "primary"} onClick={() => (playing ? music.stop() : void music.play(prefs.sound, prefs.volume))}>
      {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Stop" : "Play"}
    </Button>
  );
  const body = (
    <>
      <div role="group" aria-label="Sound" className="flex flex-wrap items-center gap-2">
        {SOUNDS.map((s) => (
          <button
            key={s.id}
            type="button"
            title={s.desc}
            aria-pressed={prefs.sound === s.id}
            onClick={() => update({ sound: s.id as Sound })}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-full border px-3 text-xs transition-colors",
              phone ? "h-11" : "h-8",
              prefs.sound === s.id ? "border-transparent bg-focus-soft font-semibold text-focus-ink" : "border-line-strong text-muted hover:text-ink",
            )}
          >
            {s.name}
            {playing === s.id && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" aria-label="playing" />}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-muted">
          Volume
          <input type="range" min={0} max={1} step={0.05} value={prefs.volume} onChange={(e) => update({ volume: Number(e.target.value) })} className={cx("w-36 accent-[var(--ft-focus)]", phone && "h-11")} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <label className={toggleRow}>
          <Toggle label="Play when a session starts" checked={prefs.autoplay} onChange={(v) => update({ autoplay: v })} />
          Play when a session starts
        </label>
        <label className={toggleRow}>
          <Toggle label="Pause during breaks" checked={prefs.pauseOnBreaks} onChange={(v) => update({ pauseOnBreaks: v })} />
          Pause during breaks
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <input
          value={prefs.playlistUrl}
          onChange={(e) => update({ playlistUrl: e.target.value })}
          placeholder="Your own playlist link (Spotify, YouTube Music…)"
          className={cx(FIELD, "min-w-0 flex-1", phone && "min-h-11")}
          aria-label="Playlist link"
        />
        <Button
          size={phone ? "touch" : "md"}
          disabled={!/^https?:\/\//.test(prefs.playlistUrl)}
          onClick={() => api.openUrl(prefs.playlistUrl).then(() => setError(null), (e) => setError(String(e)))}
        >
          <ExternalLink size={14} /> Open
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">
        {error ?? "Opens in your browser. If your blocking profile blocks that site, use the built-in sounds instead."}
      </p>
    </>
  );

  if (phone) {
    return (
      <Card compact>
        <Fold title="Focus music" desc="Built in, no network" value={SOUNDS.find((s) => s.id === prefs.sound)?.name}>
          <div className="mb-3">{play}</div>
          {body}
        </Fold>
      </Card>
    );
  }

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Music size={15} /> Focus music
        </span>
      }
      action={play}
    >
      {body}
    </Card>
  );
}
