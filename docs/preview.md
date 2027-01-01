# Preview

`skript-ts preview` draws the blocks a script places, without starting a
Minecraft server.

```sh
bin/skript-ts.mjs preview examples/paint.ts --at 0,64,0
```

It imports the script the way `build` does, follows the statements that
place blocks, and writes `build/preview/paint.png`. The text output
lists the block counts, the bounding box and, most importantly, what the
picture leaves out:

```text
ran /paintfloor, /paintfloor2, /paintmix, /paintwall, /painttrim, /paintgild, /paintline, /paintball, /painttower
98 blocks in world "world", -6,63,-3 to 6,69,4

blocks:
          33  glass
          25  gold_block
          15  cobblestone
          14  dirt
          11  gravel

wrote build/preview/paint.png (iso: from the south-east, looking north-west and down)
```

Without `--at`, `examples/world.ts` has nothing to stand on, and says so:

```text
NOT SHOWN: 4 statements
  examples/world.ts:87:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:90:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:100:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
  examples/world.ts:103:3  setBlockAt: only known at run time (pass --at x,y,z to assume a position)
```

A preview is a drawing aid, not a verification: `verify` on a real
server is still what proves a script.

## Options

| Option                                       | Meaning                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `--at x,y,z`                                 | Where the player or event is. Without it, positions that depend on one are not shown.                                           |
| `--run <entry>`                              | Run only this entry. Repeatable, in order: `"/tower 5"`, `"on join"`. Default: every entry, in source order, `"on load"` first. |
| `--world <name>`                             | The world to draw. Default: `world`, or the first one with blocks.                                                              |
| `--view <names>`                             | `iso` (default), `iso-se`, `iso-sw`, `iso-ne`, `iso-nw`, `north`, `south`, `east`, `west`, `top`. Several write one image each. |
| `--eye x,y,z --target x,y,z [--fov degrees]` | A perspective view from a point, instead of `--view`.                                                                           |
| `--size WxH`                                 | Image size, default `1200x900`.                                                                                                 |
| `--slice y=70`                               | Only the layers up to 70. Also ranges (`y=60..70`) and the axes `x` and `z`; repeatable.                                        |
| `--out <file.png>`                           | Default `build/preview/<name>.png`.                                                                                             |
| `--html <file.html>`                         | Also write a page to look around in: turn, zoom, move, hide upper layers, point at a block for its name and position.           |
| `--textures <path>`                          | Use the block textures of your own client jar (or an unpacked resource pack) in the PNG.                                        |
| `--json`                                     | One JSON object: blocks by material, bounds, images, everything not shown, timings.                                             |

Views are named after the side the camera stands on; `iso` is the view
from the south-east. The page is one file and loads nothing from the
network. It always uses plain colors.

The exit code is 1 when there is nothing to draw.

If a script both builds and clears (`/build`, `/raze`), running every
entry ends with nothing. Use `--run /build`.

## What it follows

- `paint` with every shape and fill, including `replace`. Mix and noise
  fills give the blocks the engine places: they depend only on seed and
  position.
- `setBlockAt`, `fillBlocks`, and `executeConsoleCommand` with `setblock` or `fill` in
  any mode, with block states. In a command body these commands run after
  the rest of the body, as on a server (see
  [Console command execution](reference/effects.md)).
- Fences, panes, bars and walls join their neighbours after `setBlockAt`,
  `fillBlocks`, `setblock` and `fill`, and stay lone posts after `paint`,
  `physics: false` and `strict`.
- Variables, lists, arithmetic, text, `if`, all loops, functions, and the
  scripts' own commands issued with `executeConsoleCommand`. In `onLoad`
  such a command is listed as not shown until the handler has waited: Skript
  cannot run it yet (see [onLoad](reference/on-load.md)), though the engine can.

## What it approximates or leaves out

Each case that applies is reported, with the source position where there
is one. The terminal shows the first 12 entries of each list and counts
the rest; `--json` carries all of them.

- **Values only a server has** (online players, permissions, HTTP, the
  world outside the script). A statement that needs one is listed as not
  shown. The same holds for a variable that an extension, or code the
  preview cannot follow, may have changed. An `if` that depends on one
  shows both branches, and a guard such as `stopIf`, or a loop that may
  return, is shown as if the script went on.
- **Where players and entities stand** is `--at` when an entry starts. After
  a `teleport`, `setVelocity`, a command such as `tp` or `data merge entity`,
  an extension statement, or code the preview cannot follow, it is unknown,
  also when the destination is written in the script.
- **Random numbers and chances** come from a fixed seed. The picture is
  the same every time, and differs from what a server draws.
- **Ground the script did not place counts as air** for `replace` and
  `keep`.
- Console commands other than `setblock` and `fill` that could place
  blocks, such as `execute` or `clone`.
- Particles, fireworks, entities and dropped items.
- `setBlockData` writes (listed as not shown; their block states are not drawn).
- A `wait` inside a function: on a server the caller goes on meanwhile; in
  a preview the rest of the function runs first.

Not printed, because it holds for every preview:

- Every chunk counts as loaded, and waiting takes no time. Entries run
  one after another, never interleaved.
- No physics: sand does not fall, water does not flow, and plants without
  support stay.
- Block states are not checked. A server refuses a `setblock` or `fill`
  with a state the block does not have; the preview draws the block.
- Doors, stairs, plants and similar blocks have simplified shapes. Stairs
  do not turn corners unless the script writes `shape=`.

## Colors and textures

This project contains no Minecraft textures. The plain colors in
`src/preview/colors.ts` were chosen by hand, in 16 steps per channel, as
approximations of how each block looks; no game file was read to make
them.

`--textures` reads the textures from a file you already have, for example
`~/Library/Application Support/minecraft/versions/1.21.11/1.21.11.jar`
(macOS) or `%APPDATA%\.minecraft\versions\1.21.11\1.21.11.jar` (Windows).
An unpacked resource pack works too. One without block models, which is
most of them, colors the blocks whose texture carries their own name
(stone, planks, logs); the others, such as stairs and slabs, keep their
plain color. The textures only color your PNG. Do not commit or publish the assets themselves.

## Accuracy

`tests/preview-build.ts` was run once by the engine on a Paper 1.21.11
server. The recorded blocks are in `tests/fixtures/preview-server.json`,
and a test compares the preview with them: every position and block, how
fences and walls join, and the direction of stairs, slabs and logs.
`tests/preview-record.ts` explains how to record them again. It counts the
differences and lists the first 40 by position.

## Time

Measured on an Apple silicon laptop, whole command, one 1200x900 image:

| Build                               | Time  |
| ----------------------------------- | ----- |
| `examples/paint.ts`, 98 blocks      | 0.3 s |
| A castle, 706,496 blocks            | 3 s   |
| A whole island, 15.5 million blocks | 10 s  |

## For contributors

`src/preview/` has four stages, each usable alone: `evaluate.ts` turns
scripts into a voxel map (`voxels.ts`), `looks.ts` gives each block state
its boxes and colors, `camera.ts` places the viewer, `render.ts` draws.

Effects that move over time plug in at `Scene.points` in `render.ts`: a
list of colored points drawn over the blocks and hidden by blocks in
front of them. Render one image per moment, each with that moment's
points.
