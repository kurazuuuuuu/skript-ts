# Using npm libraries at build time

Japanese version: [libraries.ja.md](libraries.ja.md)

A skript-ts script is ordinary TypeScript that runs **once, in Node, while
you build it**. What it produces is a `.sk` file (for the Skript plugin) or
an IR file (for the engine). It follows that any npm library can run while
you build, as long as it only needs data that exists at build time. The
library never runs on the Minecraft server, and neither runtime needs it
installed. Install these packages in **your own project** (a devDependency
is fine, since they are only needed while building); they are not part of
the `skript-ts` package and must not be added to its `package.json`.

## The rule: build-time data only

A library can work on anything you already know when you run the build:
files on disk (YAML quest tables, `.nbt` structures, PNG images, `.nbs`
songs), shapes and layouts you generate from a seed, tables you compute.
It cannot work on values that only exist while the game is running —
players, variables, event values — because at build time there is no
server and no player. Those stay skript-ts expressions (`player()`,
`variable(...)`, `argument(1)`, …), and library output reaches them only
by being baked into statements as literals.

Right — validate a file at build time, then use the validated values to
build statements:

```ts
const raw = parseYaml(readFileSync(new URL("../data/quests.yaml", import.meta.url), "utf8"));
const config = ConfigSchema.parse(raw);
```

Wrong — call a runtime-looking library function at build time and bake in
whatever it returns. `Math.random()` here runs once while building, so
every player gets the same forever-fixed number:

```ts
import { onJoin, player, script, send } from "skript-ts";
import type { Script } from "skript-ts";

// Math.random() runs now, at build time, so this literal is baked
// into the script forever -- every player gets the same number.
const roll = Math.floor(Math.random() * 6) + 1;
export const wrongRollScript: Script = script(onJoin([send(player(), `Dice roll: ${roll}`)]));
```

For a per-player runtime roll, use the builder instead (the loot table
below uses `randomInteger(...)`).

## Recipes

Each recipe below is a complete script file. Recipes that read data assume
this layout: the script in `src/`, its data files in `data/` next to
`src/` (read with `new URL("../data/...", import.meta.url)`, so the paths
work wherever you run the build from). The first seven recipes were built
with the CLI and run once on a sandbox server (engine mode, plus Skript
mode for the ones marked both) while this page was written. Recipe 8 was
added with the particle-curve API: its statements (one `spawnParticles`
per frame, one spawn call per sampled point inside it) were built and
checked in Node against the real `three` curve classes, and the same
statement forms run in the particles sample's sandbox verification
(packet-for-packet identical to the former one-spawnParticle-per-point
form, verified on the sandbox).

### 1. Quest and drop tables — `zod` + `yaml`

What you get in Minecraft: `/claimquest <id>` pays the reward listed for
that quest id in `data/quests.yaml`; `/lootbox` gives a weighted-random
item from the same file's loot pool.
The data file, `data/quests.yaml` (two quests, three loot entries):

```yaml
quests:
  - id: slime_hunt
    title: "スライム討伐"
    rewardItem: "emerald"
    rewardAmount: 5
    announcement: "&aクエスト達成: &fスライム討伐!"
  - id: iron_forge
    title: "鉄の鍛冶"
    rewardItem: "iron ingot"
    rewardAmount: 8
    announcement: "&bクエスト達成: &f鉄の鍛冶!"
lootPool:
  - item: "coal"
    amount: 4
    weight: 50
  - item: "iron ingot"
    amount: 2
    weight: 30
  - item: "diamond"
    amount: 1
    weight: 5
```

```sh
pnpm add zod yaml
```

Runtime: **Skript + engine** (plain `give`/`send`/command builders).

```ts
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  argument,
  command,
  equals,
  give,
  ifElse,
  lessOrEqual,
  localVar,
  player,
  randomInteger,
  script,
  send,
  set,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const ConfigSchema = z.object({
  quests: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_]+$/),
        title: z.string().min(1),
        rewardItem: z.string().min(1),
        rewardAmount: z.number().int().positive(),
        announcement: z.string().min(1),
      }),
    )
    .min(1),
  lootPool: z
    .array(
      z.object({
        item: z.string().min(1),
        amount: z.number().int().positive(),
        weight: z.number().int().positive(),
      }),
    )
    .min(1),
});

const raw = parseYaml(readFileSync(new URL("../data/quests.yaml", import.meta.url), "utf8"));
const config = ConfigSchema.parse(raw);

// Build /claimquest <text> branch chain from validated YAML
let questChain: Stmt[] = [send(player(), "&cUnknown quest id.")];
for (const q of [...config.quests].reverse()) {
  questChain = [
    ifElse(
      equals(argument(1), q.id),
      [give(player(), q.rewardItem, q.rewardAmount), send(player(), q.announcement)],
      questChain,
    ),
  ];
}

// Build weighted /lootbox command using cumulative weights
const totalWeight = config.lootPool.reduce((sum, e) => sum + e.weight, 0);
const roll = localVar("roll");
let cumulative = totalWeight;
let lootChain: Stmt[] = [];
for (const entry of [...config.lootPool].reverse()) {
  const threshold = cumulative;
  const grant: Stmt[] = [
    give(player(), entry.item, entry.amount),
    send(player(), `&6Loot: &f${entry.amount}x ${entry.item}`),
  ];
  lootChain =
    lootChain.length === 0 ? grant : [ifElse(lessOrEqual(roll, threshold), grant, lootChain)];
  cumulative -= entry.weight;
}

export const gameDataScript: Script = script(
  command("claimquest", "text", questChain),
  command("lootbox", null, [set(roll, randomInteger(1, totalWeight)), ...lootChain]),
);
```

Limits:

- `zod` validates the YAML file only. Values that arrive at run time
  (command arguments, player names, variables) are not validated by it;
  the builder types are the guardrail there.
- A malformed file fails the build with the schema error, before any
  `.sk` or IR is written. That is the point: fix the data, not the server.
- Static text: the announcement and reward in each quest are baked in
  as literals; there is no per-player variation beyond the command body
  the builders produce.
- A misspelled item name in the YAML does not fail the build: `give()`
  names only warn (see the Avoid list), so read the build warnings.
- `/claimquest` has no once-per-player guard: run it repeatedly and it
  pays repeatedly. Add your own variable check for once-only rewards.

### 2. Structure files — `deepslate`

What you get in Minecraft: `/watchtower` paints the structure stored in
`data/watchtower.nbt` anchored at the executing player plus a fixed
(2, 0, 2) world-axis offset (not facing-relative), merging runs of the
same material into cuboids instead of emitting one statement per block.
To supply your own structure, save one with a structure block in-game and
copy the `.nbt` the server writes under its world `generated/` folder
into `data/`.

```sh
pnpm add deepslate
```

Runtime: **engine only** (`paint` is an engine builtin with no `.sk` form).

```ts
import { readFileSync } from "node:fs";
import { NbtFile, Structure } from "deepslate";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const raw = readFileSync(new URL("../data/watchtower.nbt", import.meta.url));
const nbt = NbtFile.read(new Uint8Array(raw));
const structure = Structure.fromNbt(nbt.root);
const [sx, sy, sz] = structure.getSize();

// Build a 3D grid of material names and greedily merge into cuboids
const grid: (string | null)[][][] = Array.from({ length: sy }, () =>
  Array.from({ length: sz }, () => Array.from({ length: sx }, () => null)),
);
for (const b of structure.getBlocks()) {
  const mat = b.state.getName().path.replace(/_/g, " ");
  if (mat === "air") continue;
  const [x, y, z] = b.pos;
  grid[y]![z]![x] = mat;
}

const visited = Array.from({ length: sy }, () =>
  Array.from({ length: sz }, () => Array.from({ length: sx }, () => false)),
);
const boxes: {
  mat: string;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
}[] = [];

for (let y = 0; y < sy; y++) {
  for (let z = 0; z < sz; z++) {
    for (let x = 0; x < sx; x++) {
      const mat = grid[y]![z]![x];
      if (!mat || visited[y]![z]![x]) continue;
      let x2 = x;
      while (x2 + 1 < sx && !visited[y]![z]![x2 + 1] && grid[y]![z]![x2 + 1] === mat) x2++;
      let z2 = z;
      outerZ: while (z2 + 1 < sz) {
        for (let ix = x; ix <= x2; ix++) {
          if (visited[y]![z2 + 1]![ix] || grid[y]![z2 + 1]![ix] !== mat) break outerZ;
        }
        z2++;
      }
      let y2 = y;
      outerY: while (y2 + 1 < sy) {
        for (let iz = z; iz <= z2; iz++) {
          for (let ix = x; ix <= x2; ix++) {
            if (visited[y2 + 1]![iz]![ix] || grid[y2 + 1]![iz]![ix] !== mat) break outerY;
          }
        }
        y2++;
      }
      for (let iy = y; iy <= y2; iy++)
        for (let iz = z; iz <= z2; iz++)
          for (let ix = x; ix <= x2; ix++) visited[iy]![iz]![ix] = true;
      boxes.push({ mat, x1: x, y1: y, z1: z, x2, y2, z2 });
    }
  }
}

const o = localVar("o");
const stmts: Stmt[] = [
  set(o, offsetLocation(locationOf(player()), 2, 0, 2)),
  ...boxes.map((b) =>
    paint(
      cuboid(offsetLocation(o, b.x1, b.y1, b.z1), offsetLocation(o, b.x2, b.y2, b.z2)),
      uniformFill(item(b.mat)),
    ),
  ),
  send(player(), `Watchtower built (${boxes.length} cuboids)`),
];

export const structureDeepslateScript: Script = script(command("watchtower", null, stmts));
```

Limits:

- Only block materials are read (`b.state.getName().path`). `paint` with
  `uniformFill` carries no block state, so stair facing, slab top/bottom
  and similar state is lost; the material is kept.
- Entities, chest contents and sign text are not read — the recipe only
  walks `structure.getBlocks()`.
- Air positions are not painted: blocks already standing where the
  structure has air stay as they are. Clear the area first if you want
  an exact copy.
- `deepslate` reads vanilla structure `.nbt`. For `.schem` / `.litematic`
  files you need a converter first (see Other candidates).

### 3. Seeded dungeons — `rot-js`

What you get in Minecraft: `/dungeon` paints a size-28x28x5 dungeon (seed
42 in the recipe) at the executing player: one stone-bricks shell, an oak
floor and hollow interior per generated room, and carved corridors.

```sh
pnpm add rot-js
```

Runtime: **engine only** (`paint`).

```ts
import * as ROT from "rot-js";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const W = 28;
const H = 28;
ROT.RNG.setSeed(42);
const digger = new ROT.Map.Digger(W, H, {
  roomWidth: [4, 7],
  roomHeight: [4, 7],
  dugPercentage: 0.35,
});
digger.create();

const o = localVar("o");
const stmts: Stmt[] = [
  set(o, offsetLocation(locationOf(player()), 2, 0, 2)),
  // 1. Solid outer shell (single bulk operation)
  paint(
    cuboid(offsetLocation(o, 0, 0, 0), offsetLocation(o, W - 1, 4, H - 1)),
    uniformFill(item("stone bricks")),
  ),
];

// 2. Carve each generated room as one cuboid (floor + 3-block air interior)
for (const room of digger.getRooms()) {
  const x1 = room.getLeft();
  const z1 = room.getTop();
  const x2 = room.getRight();
  const z2 = room.getBottom();
  stmts.push(
    paint(
      cuboid(offsetLocation(o, x1, 0, z1), offsetLocation(o, x2, 0, z2)),
      uniformFill(item("oak planks")),
    ),
    paint(
      cuboid(offsetLocation(o, x1, 1, z1), offsetLocation(o, x2, 3, z2)),
      uniformFill(item("air")),
    ),
  );
}

// 3. Carve each corridor as one cuboid
for (const cor of digger.getCorridors()) {
  stmts.push(
    paint(
      cuboid(
        offsetLocation(o, cor._startX, 1, cor._startY),
        offsetLocation(o, cor._endX, 3, cor._endY),
      ),
      uniformFill(item("air")),
    ),
  );
}

stmts.push(
  send(
    player(),
    `Dungeon built (${digger.getRooms().length} rooms, ${digger.getCorridors().length} corridors)`,
  ),
);

export const dungeonRotScript: Script = script(command("dungeon", null, stmts));
```

Limits:

- Rooms are painted as rectangles and each corridor as the rectangle
  spanned by its endpoints (`_startX`, `_startY`, `_endX`, `_endY`) — the
  recipe does not trace bent corridor paths cell by cell.
- `ROT.RNG` is global state. The recipe seeds it immediately before
  generating, so its output does not depend on what other script files
  the same build imported earlier.

### 4. Shapes from SVG paths — `svg-path-properties` + `gl-matrix`

What you get in Minecraft: `/svgstar` shows a tilted 3D star as particles
around the executing player; `/svgframe` draws the same star's outline
with gold blocks (`blockLine` paints).

```sh
pnpm add svg-path-properties gl-matrix
```

Runtime: **engine only** (`spawnParticles` and `paint` are engine
builtins).

```ts
import { mat4, vec3 } from "gl-matrix";
import { svgPathProperties } from "svg-path-properties";
import {
  blockLine,
  command,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  spawnParticles,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

// 5-pointed star in SVG coordinates (centered around 0,0, radius ~3)
const starSvg =
  "M 0 -3 L 0.7 -1 L 2.85 -0.93 L 1.15 0.37 L 1.76 2.43 L 0 1.2 L -1.76 2.43 L -1.15 0.37 L -2.85 -0.93 L -0.7 -1 Z";

const props = new svgPathProperties(starSvg);
const totalLen = props.getTotalLength();

// Tilt the 2D star in 3D space at build time using gl-matrix
const rot = mat4.create();
mat4.rotateX(rot, rot, Math.PI / 6);
mat4.rotateY(rot, rot, Math.PI / 4);

const origin = localVar("o");

// Sample the tilted star into offsets, then emit all of them in
// one spawnParticles statement (the engine evaluates the centre
// once and makes one spawn call per point).
const starPoints: [number, number, number][] = [];
const samples = 30;
for (let i = 0; i < samples; i++) {
  const pt = props.getPointAtLength((totalLen * i) / samples);
  const v = vec3.fromValues(pt.x, -pt.y, 0);
  vec3.transformMat4(v, v, rot);
  starPoints.push([
    Math.round(v[0] * 100) / 100,
    Math.round(v[1] * 100) / 100,
    Math.round(v[2] * 100) / 100,
  ]);
}
const particleStmts: Stmt[] = [
  set(origin, offsetLocation(locationOf(player()), 0, 2.5, 0)),
  spawnParticles("END_ROD", origin, starPoints),
  send(player(), "3D SVG star spawned!"),
];

// Compact block-outline version: 10 vertices -> 10 blockLine paint calls
const vertices = Array.from({ length: 10 }, (_, i) => {
  const pt = props.getPointAtLength((totalLen * i) / 10);
  return [Math.round(pt.x * 2), Math.round(-pt.y * 2)] as const;
});
const frameStmts: Stmt[] = [set(origin, offsetLocation(locationOf(player()), 0, 4, 0))];
for (let i = 0; i < vertices.length; i++) {
  const a = vertices[i]!;
  const b = vertices[(i + 1) % vertices.length]!;
  frameStmts.push(
    paint(
      blockLine(offsetLocation(origin, a[0], a[1], 0), offsetLocation(origin, b[0], b[1], 0)),
      uniformFill(item("gold block")),
    ),
  );
}

export const particlesSvgScript: Script = script(
  command("svgstar", null, particleStmts),
  command("svgframe", null, frameStmts),
);
```

Limits:

- All 30 sampled points ride in one `spawnParticles` statement, but
  every point is still baked into the file as an `[x, y, z]` triple
  (~19 bytes of IR per point, measured on a sampled circle), so the
  file grows in proportion to the sample count — past 10000 points
  the build warns.
  The run-time cost is one spawn call per point in one tick (the
  builder warns past 1000 particles in a tick). The block frame exists
  precisely because a line is one `paint` per edge instead.
- The particle star is tilted with `gl-matrix` at build time; the frame
  is the flat outline, scaled by 2. Both are static — nothing is animated
  at run time.

### 5. Pixel art from PNG — `fast-png` + `culori`

What you get in Minecraft: `/heartart` paints `data/heart.png` as an
upright picture running along +X from the executing player plus a fixed
(2, 1, 0) world-axis offset (not facing-relative), each pixel mapped to
the closest palette block by colour distance. The same build also writes a
quantized preview to `data/heart-preview.png` so you can check the
mapping without booting a server. Point it at any small 8-bit RGB/RGBA
PNG of your own, resized to the size you want to build first.

```sh
pnpm add fast-png culori
pnpm add -D @types/culori
```

Runtime: **engine only** (`paint`).

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { differenceEuclidean, parse } from "culori";
import { decode, encode } from "fast-png";
import {
  command,
  cuboid,
  item,
  localVar,
  locationOf,
  offsetLocation,
  paint,
  player,
  script,
  send,
  set,
  uniformFill,
} from "skript-ts";
import type { Script, Stmt } from "skript-ts";

const PALETTE = [
  { block: "red concrete", rgb: [142, 33, 33] as const },
  { block: "pink concrete", rgb: [213, 101, 143] as const },
  { block: "white concrete", rgb: [207, 213, 214] as const },
  { block: "black concrete", rgb: [8, 10, 15] as const },
  { block: "gold block", rgb: [246, 208, 61] as const },
].map((p) => ({
  ...p,
  color: parse(`rgb(${p.rgb[0]}, ${p.rgb[1]}, ${p.rgb[2]})`)!,
}));

const distOklab = differenceEuclidean("oklab");

const png = decode(readFileSync(new URL("../data/heart.png", import.meta.url)));
const previewData = new Uint8Array(png.width * png.height * 4);
const rows: (string | null)[][] = [];

for (let y = 0; y < png.height; y++) {
  const row: (string | null)[] = [];
  for (let x = 0; x < png.width; x++) {
    const idx = (y * png.width + x) * png.channels;
    const r = png.data[idx]!;
    const g = png.data[idx + 1]!;
    const b = png.data[idx + 2]!;
    const a = png.channels === 4 ? png.data[idx + 3]! : 255;
    if (a < 128) {
      row.push(null);
      continue;
    }
    const c = parse(`rgb(${r}, ${g}, ${b})`)!;
    let best = PALETTE[0]!;
    let bestD = Infinity;
    for (const p of PALETTE) {
      const d = distOklab(c, p.color);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    row.push(best.block);
    const pIdx = (y * png.width + x) * 4;
    previewData[pIdx] = best.rgb[0];
    previewData[pIdx + 1] = best.rgb[1];
    previewData[pIdx + 2] = best.rgb[2];
    previewData[pIdx + 3] = 255;
  }
  rows.push(row);
}

// Write a quantized preview PNG at build time
writeFileSync(
  fileURLToPath(new URL("../data/heart-preview.png", import.meta.url)),
  encode({ width: png.width, height: png.height, data: previewData, depth: 8, channels: 4 }),
);

// Merge horizontal runs into cuboids
const o = localVar("o");
const stmts: Stmt[] = [set(o, offsetLocation(locationOf(player()), 2, 1, 0))];
for (let y = 0; y < png.height; y++) {
  const row = rows[y]!;
  const worldY = png.height - 1 - y;
  let x = 0;
  while (x < png.width) {
    const mat = row[x];
    if (!mat) {
      x++;
      continue;
    }
    let xEnd = x;
    while (xEnd + 1 < png.width && row[xEnd + 1] === mat) xEnd++;
    stmts.push(
      paint(
        cuboid(offsetLocation(o, x, worldY, 0), offsetLocation(o, xEnd, worldY, 0)),
        uniformFill(item(mat)),
      ),
    );
    x = xEnd + 1;
  }
}
stmts.push(send(player(), "Heart pixel art built!"));

export const pixelArtScript: Script = script(command("heartart", null, stmts));
```

Limits:

- `culori` ships no types of its own; `@types/culori` provides them.
- The palette is the five blocks listed in the recipe — add entries to
  widen the colours. Pixels with alpha below 128 are skipped.
- Expects an 8-bit RGB/RGBA PNG: the recipe reads pixel bytes as RGB(A),
  so convert palette, grayscale or 16-bit PNGs first.
- `fast-png` does not resize: one image pixel becomes one block. Resize
  large images beforehand (or with a candidate such as `jimp`).
- Horizontal runs of one block are merged into a single cuboid paint;
  the preview PNG is overwritten on every build.

### 6. Chords and a scale as a song — `tonal`

What you get in Minecraft: `/chordsong` plays a song privately to you — a
C-major progression (Cmaj7, Am7, Dm7, G7) as harp chords over bass roots,
one chord per measure, then a C-major scale on the harp. `/chordstop`
stops your playback.

```sh
pnpm add tonal
```

Runtime: **Skript + engine** (songs are core language: `defineSong` builds
`playSound` statements with volume and pitch).

```ts
import { Chord as TonalChord, Note, Progression, Scale } from "tonal";
import { chord, command, defineSong, noteBlock, player, script, sequence } from "skript-ts";
import type { NoteName, Script } from "skript-ts";

const progression = Progression.fromRomanNumerals("C", ["Imaj7", "vi7", "ii7", "V7"]);
const chordNotes: NoteName[][] = progression.map((sym) =>
  TonalChord.get(sym).notes.map((n) => `${n}4` as NoteName),
);
// Bass roots: each tonic moved into the bass range (F#1-F#3).
const roots = progression.map((sym) => {
  let midi = Note.midi(`${TonalChord.get(sym).tonic ?? "C"}3`) ?? 48;
  while (midi > 53) midi -= 12;
  while (midi < 42) midi += 12;
  return midi;
});
const scale: NoteName[] = Scale.get("C major").notes.map((n) => `${n}4` as NoteName);

const song = defineSong("chords", {
  bpm: 120,
  tracks: [
    {
      instrument: noteBlock("harp"),
      part: [
        sequence(
          chordNotes.map((notes) => chord(...notes)),
          "1m",
        ),
        sequence(scale, "4n", { start: "4m" }),
      ],
    },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: sequence(roots, "1m"),
    },
  ],
});

export const musicTonalScript: Script = script(
  ...song.defs,
  command("chordsong", null, [song.play({ to: player() })]),
  command("chordstop", null, [song.stop({ to: player() })]),
);
```

Limits:

- Chord and scale notes are taken in octave 4 (each pitch class with `4`
  appended), so the chord tones are not a root-position voicing. The bass
  roots are moved into the bass instrument's range instead.
- Each note-block instrument covers only two octaves, and not the same
  two (harp F#3-F#5, bass F#1-F#3; see
  [Sound and music](reference/audio.md)). A note outside an
  instrument's range is a build-time error; it is never shifted to
  another octave.
- tonal's note names are plain strings, so the recipe casts them to
  `NoteName` where the skript-ts types need it.

### 7. Note Block Studio songs — `@nbsjs/core`

What you get in Minecraft: `/fanfare` plays `data/fanfare.nbs` privately
to you, with one track per instrument from the song; `/fanfarestop` stops
your playback. To supply your own song, export it from Note Block Studio
(OpenNBS) as `.nbs` and put the file in `data/`.
Conversion: a note's time is `tick / getTempo()` seconds. NBS keys run
0-87 with 0 = A0, so key 45 is the centre (F#4 — MIDI number = key + 21,
and pitch 1). Each note is shifted from its instrument's own base note by
(key - 45) semitones, which gives the same pitch factor
(`2^((key - 45) / 12)`) a real note block gives at that click. A note's
velocity is its own velocity multiplied by its layer's volume.

```sh
pnpm add @nbsjs/core
```

Runtime: **Skript + engine**.

```ts
import { readFileSync } from "node:fs";
import { fromArrayBuffer } from "@nbsjs/core";
import { command, defineSong, noteBlock, part, player, script } from "skript-ts";
import type { NoteBlockName, PartEvent, Script, Track } from "skript-ts";

// NBS instrument index -> noteBlock() name, in index order (0-15).
const INSTRUMENTS: readonly NoteBlockName[] = [
  "harp",
  "bass",
  "basedrum",
  "snare",
  "hat",
  "guitar",
  "flute",
  "bell",
  "chime",
  "xylophone",
  "iron_xylophone",
  "cow_bell",
  "didgeridoo",
  "bit",
  "banjo",
  "pling",
];
// Each instrument's base note (pitch 1) as a MIDI number:
// harp F#4 = 66, bass F#2 = 42, guitar F#3 = 54, flute F#5 = 78, bell F#6 = 90, ...
const BASE_MIDI: readonly number[] = [
  66, 42, 66, 66, 66, 54, 78, 90, 90, 90, 66, 78, 42, 66, 66, 66,
];

const buf = readFileSync(new URL("../data/fanfare.nbs", import.meta.url));
const song = fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const tempo = song.getTempo();
if (!(tempo > 0)) {
  throw new RangeError(`fanfare.nbs: tempo must be more than 0, got ${String(tempo)}`);
}

const eventsByInstrument = new Map<number, PartEvent[]>();
let skipped = 0;
for (const layer of song.layers.all) {
  const layerVolume = (layer.volume ?? 100) / 100;
  for (const [tickText, note] of Object.entries(layer.notes.all)) {
    const base = BASE_MIDI[note.instrument];
    const key = note.key;
    if (base === undefined || key === undefined || key < 33 || key > 57) {
      skipped++;
      continue;
    }
    const velocity = Math.min(1, Math.max(0, ((note.velocity ?? 100) / 100) * layerVolume));
    // NBS key 45 is the centre (F#4, pitch 1); shift from the
    // instrument's own base note by (key - 45) semitones.
    const event: PartEvent = {
      time: Number(tickText) / tempo,
      note: base + key - 45,
      velocity,
    };
    const list = eventsByInstrument.get(note.instrument) ?? [];
    list.push(event);
    eventsByInstrument.set(note.instrument, list);
  }
}
if (skipped > 0) {
  console.warn(
    `fanfare.nbs: skipped ${String(skipped)} note(s) (instrument 16 or above, or key outside 33-57)`,
  );
}

const tracks: Track[] = [];
INSTRUMENTS.forEach((name, index) => {
  const events = eventsByInstrument.get(index);
  if (events !== undefined && events.length > 0) {
    tracks.push({ instrument: noteBlock(name), part: part(events) });
  }
});

const fanfare = defineSong("fanfare", { tracks });
export const musicNbsScript: Script = script(
  ...fanfare.defs,
  command("fanfare", null, [fanfare.play({ to: player() })]),
  command("fanfarestop", null, [fanfare.stop({ to: player() })]),
);
```

Limits:

- Keys outside 33-57 — the note block's two-octave range — are skipped,
  with a build-time warning counting them. They are not clamped or
  shifted to another octave.
- Instruments 16 and above are skipped the same way. Those are custom
  instruments, including the newer copper trumpets that `noteBlock()` has
  no name for.
- Files saved with fewer than 16 built-in instruments (older format
  versions, where custom instruments start at a lower number) cannot be
  told apart by `@nbsjs/core`: their custom notes would play as the
  vanilla instrument of the same number. Re-save such songs with a
  current Note Block Studio first.
- Fine pitch (detune, in cents) and panning are ignored.
- Tempo changes inside a song are ignored: the whole song plays at the
  tempo it starts with. Note Block Studio writes a Tempo Changer as a
  custom instrument, so the build-time warning only counts it as a
  skipped note.
- Every note is rounded to a game tick (50 ms), so it can sound up to
  25 ms off; `fanfare.timing` tells how much at build time.
- The song becomes at least one statement per note. A song with
  thousands of notes makes a large script: shorten it or split it up.
- A song with no playable notes fails the build (`defineSong` needs at
  least one note), as does a tempo of 0.

### 8. Particle curves — `three`

What you get in Minecraft: `/ribbons` draws a smooth ribbon of
`END_ROD` particles through four control points around the
executing player; `/ribbonsin` plays the same ribbon animated —
drawn on progressively while it turns and its dust shifts from
orange to pink.

```sh
pnpm add -D three @types/three
```

Runtime: **engine only** (`spawnParticle` is an engine builtin).
No `three` code reaches the server: the curve is sampled while
you build, and only the fixed offsets from the centre are baked
into statements ([Particles and fireworks](reference/particles.md)).

```ts
import { CatmullRomCurve3, Vector3 } from "three";
import {
  animateParticles,
  broadcast,
  command,
  locationOf,
  particleShape,
  player,
  script,
  str,
} from "skript-ts";
import type { Script } from "skript-ts";

// three.js's Curve<Vector3> satisfies skript-ts's structural
// CurveLike as-is: getPoint(t) returns a point with numeric x/y/z.
const ribbon = new CatmullRomCurve3([
  new Vector3(-3, 0, 0),
  new Vector3(-1, 1.5, 1),
  new Vector3(1, 0.5, -1),
  new Vector3(3, 1, 0),
]);

export const particlesThreeScript: Script = script(
  command("ribbons", null, [
    ...particleShape("END_ROD", locationOf(player()), ribbon, { points: 40 }),
    broadcast(str("ribbon spawned")),
  ]),
  command("ribbonsin", null, [
    ...animateParticles("DUST", locationOf(player()), ribbon, {
      points: 40,
      frames: 16,
      intervalTicks: 2,
      rotate: Math.PI / 16,
      reveal: true,
      color: (_along, t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
      size: 1.5,
    }),
    broadcast(str("ribbon done")),
  ]),
);
```

Limits:

- Only `getPoint(t)` is read. Curve length (`getLength()`,
  arc-length parameterization) is not used, so points bunch up
  where the curve bends tightly — raise `points` there if the
  ribbon looks dotted.
- One statement per frame (the engine still makes one spawn
  call per point inside it): `/ribbonsin` draws on
  progressively (`reveal`), so it spawns about half of
  40 × 16 in total. The builders warn at build time past
  1000 particles in one tick, or past 10000 baked points
  (`spawnParticles` used directly warns under the same budgets).
- `three` is a devDependency of your project only, and only
  its curve classes: importing the renderer would need a DOM
  the build does not have (see the pitfalls below).

## Other candidates

"Tried" means the package was installed and built into a script while the
survey behind this page was run (or, for `three`, import-checked as noted
below). "Not tried" means only its registry page / documentation was
checked.

### Tried

| Package                                   | Build-time use                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `simplex-noise`                           | Seeded terrain heightmaps (a 16x16 island was built from it).              |
| `pure-rand`                               | Seeded random generators; see the import pitfall below.                    |
| `graphology` + `graphology-shortest-path` | Reachability checks and shortest roads between points at build time.       |
| `nbtify`                                  | Lightweight NBT reading (its `read` is async; top-level `await` works).    |
| `opentype.js`                             | Font glyphs as SVG paths — via `parse()` only; see pitfalls.               |
| `fast-check`                              | Property tests for your own generator (used to test a drop-table builder). |
| `csv-parse`                               | CSV tables as build-time data, like the YAML recipe.                       |
| `three`                                   | Curve classes only — see the note below.                                   |

The curve classes (`CatmullRomCurve3`, `*BezierCurve3`) import and
compute in plain Node with no DOM present, so use `three` for 3D curves.
The SVG recipe above stays with `gl-matrix` because a 2D path needs no
more.

### Not tried

| Package                   | Intended build-time use                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `open-simplex-noise`      | Newer simplex-noise variant for terrain.                           |
| `@xmcl/schematic`         | Reading `.schem` / `.litematic` / structure files.                 |
| `@taku128/java-schematic` | Converting `.schem` / `.litematic` to Java structure NBT.          |
| `@thi.ng/geom`            | Curve/SVG geometry helpers, plus SVG previews of layouts.          |
| `d3-delaunay`             | Voronoi districts for town/island layouts.                         |
| `colord`                  | Colour matching with bundled types (an alternative to `culori`).   |
| `jimp`                    | Pure-JS image resizing/format conversion before pixel-art mapping. |
| `midi-file`               | Low-level MIDI parsing with no dependencies.                       |
| `read-excel-file`         | Reading `.xlsx` at build time (the safe stand-in for npm `xlsx`).  |
| `valibot`, `smol-toml`    | Schema validation / TOML config as data sources.                   |

## Avoid list and import pitfalls

Avoid:

- **`tone`** — it is built on the Web Audio API
  (`standardized-audio-context`) and cannot run in a plain Node build,
  which has no audio device or DOM. Use `tonal` for the theory side.
- **`@strudel/mini`** — licensed AGPL-3.0-or-later (npm registry). If you
  distribute what you build with it, its copyleft obligations apply to
  you, so check the license first; the skript-ts repository itself does
  not accept it.
- **`minecraft-data`** — about 530 MB unpacked (npm `dist.unpackedSize`),
  because it ships data for many Minecraft versions. skript-ts already
  checks item names against Paper 1.21.11 at build time (a near-miss
  `item()` name fails the build; other unknown names only warn), so you
  rarely need the rest.
- **`xlsx` on npm** — the latest npm release (0.18.5) dates from March
  2022; the package is frozen there. Use `csv-parse` for CSV or
  `read-excel-file` for spreadsheets.
- **Packages with no license field** — e.g. `pathfinding`, `noisejs` and
  `delta-e` publish no `license` on npm. Without a license there is no
  permission to redistribute, so treat them as unusable.

Import pitfalls that were really observed (Node 24, current versions):

- **`minimessage-js`** declares `"type": "module"` but its `main` points
  at a CommonJS bundle and it has no `exports` map, so a named import
  (`import { MiniMessage } from "minimessage-js"`) throws a `SyntaxError`
  at build time.
- **`@tonejs/midi`** — a named import (`import { Midi } ...`) fails the
  same way; its entry is CommonJS. The working form is a default import
  followed by destructuring the object it carries.
- **`opentype.js`** — in v2 `loadSync()` logs a deprecation warning and
  returns `undefined`, while `@types/opentype.js` still describes the old
  API, so the type checker does not warn. Use `parse()` on a buffer
  sliced from `readFileSync(...)` instead.
- **`fast-check`** v5 removed the default export; use
  `import * as fc from "fast-check"`.
- **`pure-rand`** v8 has no root export; import from subpaths such as
  `pure-rand/generator/xoroshiro128plus`, and note `uniformFloat64(rng)`
  returns a plain `number`.
- **`culori`** ships no bundled types — add `@types/culori` (as in the
  pixel-art recipe).

## Keeping output small

Generated scripts are only as small as the statements you emit, and the
recipes above share one habit: **merge blocks into shapes for `paint()`
instead of one statement per block.**

- Same-material neighbours become one `cuboid(...)` (the greedy merge in
  the `deepslate` recipe, horizontal runs in the pixel-art recipe), a
  room or corridor becomes one cuboid (the `rot-js` recipe), and an
  outline edge becomes one `blockLine(...)` (the SVG frame). See
  [World paint](reference/paint.md) for the shapes.
- `paint` is one engine operation for the whole region, so 100 blocks in
  one cuboid cost one statement, not a hundred.
- Particles are the exception in one way: the engine still makes one
  spawn call per point, and every point is baked into the IR as an
  `[x, y, z]` triple, so the file grows in proportion to the sample
  count. Cap the sample count (30 in the recipe) for both the tick
  cost and the file size.

Because the script runs at build time, all of this merging happens on
your machine; the server only ever sees the few resulting statements.
