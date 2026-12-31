/**
 * A self-contained page to look around in: plain colors, no network,
 * no textures. The blocks travel as one deflated byte string: the
 * position of every 16x16x16 section (three int32), then every
 * section's 4096 block ids (uint16), all little-endian. Ids index
 * `looks`; 0 is empty.
 */
import { endianness } from "node:os";
import { deflateRawSync } from "node:zlib";
import type { Remark } from "./evaluate.js";
import type { Look } from "./looks.js";
import { VIEWER } from "./viewer.js";
import { type Bounds, type VoxelMap, stateKey } from "./voxels.js";

/** Pages above this open too slowly to be useful. */
const MAX_PAGE_BYTES = 24_000_000;
const MAX_LISTED = 50;

export interface PageOptions {
  title: string;
  /** One line shown until the pointer is over a block. */
  summary: string;
  map: VoxelMap;
  looks: readonly Look[];
  bounds: Bounds;
  /** What the picture leaves out; listed in the page as well. */
  skipped: readonly Remark[];
  /** Formats one remark as text. */
  describe(remark: Remark): string;
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderPage(options: PageOptions): string {
  if (endianness() !== "LE") throw new Error("--html needs a little-endian machine");
  const { map, looks, bounds, skipped } = options;
  const { min, max } = bounds;
  const drawn = looks.map((look) => look.boxes.length > 0);

  // Copy the sections in view, with everything invisible or out of bounds as 0.
  const positions: number[] = [];
  const blocks: Uint16Array[] = [];
  for (const { cx, cy, cz, data } of map.sections()) {
    const copy = new Uint16Array(4096);
    let any = false;
    for (let i = 0; i < 4096; i++) {
      const id = data[i] as number;
      if (id < 2 || drawn[id] !== true) continue;
      const x = cx * 16 + (i & 15);
      const y = cy * 16 + (i >> 8);
      const z = cz * 16 + ((i >> 4) & 15);
      if (x < min[0] || y < min[1] || z < min[2]) continue;
      if (x > max[0] || y > max[1] || z > max[2]) continue;
      copy[i] = id;
      any = true;
    }
    if (!any) continue;
    positions.push(cx, cy, cz);
    blocks.push(copy);
  }
  const packed = deflateRawSync(
    Buffer.concat([
      Buffer.from(Int32Array.from(positions).buffer),
      ...blocks.map((ids) => Buffer.from(ids.buffer)),
    ]),
  ).toString("base64");
  if (packed.length > MAX_PAGE_BYTES) {
    throw new Error(
      `the interactive page would be ${Math.round(packed.length / 1e6)} MB; ` +
        "show a part of the build with --slice",
    );
  }

  const data = {
    summary: options.summary,
    min,
    max,
    sections: blocks.length,
    looks: looks.map((look, id) => ({
      name: stateKey(map.palette.states[id] as (typeof map.palette.states)[number]),
      boxes: look.boxes,
      ...look.color,
      alpha: look.alpha,
      solid: look.solid,
      glows: look.glows,
    })),
  };
  const listed = skipped.slice(0, MAX_LISTED).map((remark) => options.describe(remark));
  if (skipped.length > listed.length) listed.push(`and ${skipped.length - listed.length} more`);
  const missing =
    listed.length === 0
      ? ""
      : `<details><summary>Not shown (${skipped.length})</summary><ul>` +
        listed.map((text) => `<li>${escapeHtml(text)}</li>`).join("") +
        "</ul></details>";
  const title = escapeHtml(options.title);
  const views = ["iso", "south", "north", "east", "west", "top"]
    .map((name) => `<button type="button" data-view="${name}">${name}</button>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
<style>
:root { color-scheme: light dark; --ink: #18232d; --panel: #ffffff; --edge: #8294a3; --accent: #14618f; --sky: linear-gradient(#99b5d1, #d6e0eb); }
@media (prefers-color-scheme: dark) {
  :root { --ink: #e4ebf1; --panel: #1b242c; --edge: #718392; --accent: #7cc4f0; --sky: linear-gradient(#1d2a38, #3a4b5c); }
}
* { box-sizing: border-box; }
body { margin: 0; height: 100dvh; display: grid; grid-template-rows: auto minmax(0, 1fr); font: 1rem/1.4 system-ui, sans-serif; color: var(--ink); background: var(--panel); accent-color: var(--accent); }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.6rem 1rem; }
h1 { margin: 0; font-size: 1rem; overflow-wrap: anywhere; }
[role="group"], label { display: flex; align-items: center; gap: 0.4rem; }
button { min-height: 1.9rem; padding: 0.1rem 0.6rem; font: inherit; color: inherit; background: none; border: 1px solid var(--edge); border-radius: 0.35rem; cursor: pointer; }
button:hover { border-color: var(--accent); color: var(--accent); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
#layer { width: min(16rem, 40vw); }
output, #status { font-variant-numeric: tabular-nums; }
output { min-width: 4.5rem; }
details { flex-basis: 100%; }
details ul { max-height: 30vh; overflow: auto; margin: 0.3rem 0; padding-left: 1.2rem; overflow-wrap: anywhere; }
main { position: relative; background: var(--sky); }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: grab; }
canvas:active { cursor: grabbing; }
canvas:focus-visible { outline-offset: -3px; }
#status { position: absolute; left: 0.75rem; bottom: 0.75rem; max-width: calc(100% - 1.5rem); margin: 0; padding: 0.25rem 0.6rem; background: var(--panel); border-radius: 0.35rem; overflow-wrap: anywhere; pointer-events: none; }
</style>
</head>
<body>
<header>
<h1>${title}</h1>
<div role="group" aria-label="View from">${views}</div>
<label for="layer">Layers<input id="layer" type="range" min="${min[1]}" max="${max[1]}" value="${max[1]}" step="1"></label>
<output id="layer-value" for="layer">y ≤ ${max[1]}</output>
${missing}
</header>
<main>
<canvas tabindex="0" role="application" aria-label="3D preview. Arrow keys turn it, Shift and arrow keys move it, plus and minus zoom."></canvas>
<p id="status">Preparing…</p>
<noscript><p>This page needs JavaScript to draw the preview.</p></noscript>
</main>
<script type="application/json" id="data">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>
<script type="text/plain" id="blocks">${packed}</script>
<script type="text/plain" id="vertex">${VIEWER.vertexShader}</script>
<script type="text/plain" id="fragment">${VIEWER.fragmentShader}</script>
<script type="module">${VIEWER.program}</script>
</body>
</html>
`;
}
