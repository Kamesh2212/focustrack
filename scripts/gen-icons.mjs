// Regenerates every raster logo from assets/logo.svg.  Run: node scripts/gen-icons.mjs
// Then (Windows icons): npx tauri icon assets/logo-1024.png   (done by this script too)
import { Resvg } from "@resvg/resvg-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const INDIGO = "#4f51d6";
const AMBER = "#f2b66d";
const logo = readFileSync(join(root, "assets/logo.svg"), "utf8");

/** Rings + dot only (no tile), in a 100-unit box. `ink` recolours for the monochrome layer. */
const marks = (ink, dot) =>
  `<circle cx="50" cy="50" r="32" fill="none" stroke="${ink}" stroke-opacity=".45" stroke-width="7"/>` +
  `<circle cx="50" cy="50" r="18.5" fill="none" stroke="${ink}" stroke-width="7"/>` +
  `<circle cx="50" cy="50" r="6.7" fill="${dot}"/>`;

function png(svg, size) {
  return new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
}
function out(rel, buf) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
}

// Full-bleed tile (square, rounded) at any size.
const tile = (size) => png(logo, size);
// Round launcher icon: the tile's colours cropped to a circle.
const round = (size) =>
  png(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="${INDIGO}"/>${marks("#fff", AMBER)}</svg>`,
    size,
  );
// Adaptive layers are a 108dp canvas, but launchers (MIUI, circles, squircles) show only the centre 72dp,
// and the logo tile should fill exactly that: the 100-unit master maps onto 72/108 of the canvas.
const SCALE = 72 / 108;
const layer = (size, ink, dot) =>
  png(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(50 50) scale(${SCALE}) translate(-50 -50)">${marks(ink, dot)}</g></svg>`,
    size,
  );

// Master 1024 (kept in assets/) -> Windows icon set (png, ico, icns, Store logos).
out("assets/logo-1024.png", tile(1024));
execFileSync("npx", ["tauri", "icon", "assets/logo-1024.png", "-o", "src-tauri/icons"], { cwd: root, stdio: "inherit", shell: true });

// iOS is not shipped yet; keep tauri's iOS set out of the tree.
rmSync(join(root, "src-tauri/icons/ios"), { recursive: true, force: true });

// Browser extension.
for (const s of [16, 32, 48, 128]) out(`extension/icons/${s}.png`, tile(s));

// Android launcher: legacy (square + round), adaptive foreground and monochrome, per density.
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const base = `src-tauri/icons/android/mipmap-${d}`;
  out(`${base}/ic_launcher.png`, tile(48 * k));
  out(`${base}/ic_launcher_round.png`, round(48 * k));
  out(`${base}/ic_launcher_foreground.png`, layer(108 * k, "#fff", AMBER));
  out(`${base}/ic_launcher_monochrome.png`, layer(108 * k, "#000", "#000"));
}
console.log("done");
