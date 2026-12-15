/**
 * The FocusTrack logo ("Focus rings"). The single in-app drawing of it; the master is assets/logo.svg
 * and scripts/gen-icons.mjs makes every raster from that. Keep the numbers in step with the master.
 * Decorative by default (the control around it carries the name); pass `label` to make it an image.
 */
export function LogoMark({ size = 36, label }: { size?: number; label?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      className="shrink-0"
    >
      <rect width="100" height="100" rx="23" fill="#4f51d6" />
      <circle cx="50" cy="50" r="32" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="7" />
      <circle cx="50" cy="50" r="18.5" fill="none" stroke="#fff" strokeWidth="7" />
      <circle cx="50" cy="50" r="6.7" fill="#f2b66d" />
    </svg>
  );
}

export function Logo({ withName = false }: { withName?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {withName && <span className="font-display text-lg font-semibold tracking-tight">FocusTrack</span>}
    </span>
  );
}
