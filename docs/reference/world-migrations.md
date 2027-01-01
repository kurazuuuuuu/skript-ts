# World migrations: a world as code (engine-only)

Part of the [supported subset](../reference.md), and an
[addon](addons.md): import it from `skript-ts/addons/world`.

Describe the finished world in TypeScript, and apply only
what changed since the last time, the way SQL migrations
work. Each difference is a numbered **Ver.** kept as a
file; the world remembers which Ver. it is at. There is
no `.sk` form: the world's server must run the engine.
[world-migration.md](../world-migration.md) covers the file
format and what the engine does.

```ts
// world.ts
import { cuboid, item, location, mixFill } from "skript-ts";
import { defineWorld } from "skript-ts/addons/world";

export default defineWorld({
  world: "world",
  connect: true, // fences, walls, panes and stairs join their neighbours
  draw(canvas) {
    canvas.paint(
      cuboid(location(0, 63, 0), location(31, 63, 31)),
      mixFill([
        [item("stone bricks"), 3],
        [item("andesite"), 1],
      ]),
    );
    canvas.set(4, 64, 4, "oak_stairs[facing=north,half=top]");
  },
});
```

```sh
skript-ts world make "plaza"                # world.migrations/0001-plaza.stsworld
skript-ts world up --server-dir ./server    # to the newest Ver.
# edit world.ts, then
skript-ts world make "wider plaza"          # Ver.2 holds only the difference
skript-ts world up --server-dir ./server
skript-ts world up 1 --server-dir ./server  # back to Ver.1
skript-ts world status --server-dir ./server
```

| `defineWorld` option | Meaning                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `draw(canvas)`       | draws the **whole finished world**, from nothing, every time                                                 |
| `world`              | name of the Minecraft world (default `"world"`)                                                              |
| `base`               | what an undrawn cell is taken to hold: a block, or `(x, y, z) => block` (default air)                        |
| `height`             | lowest and highest drawable y (default `[-64, 319]`)                                                         |
| `connect`            | join fences, walls, panes and the like, see [below](#blocks-that-join-their-neighbours) (default `false`)    |
| `checks`             | functions run on the canvas before `make`; a returned list of texts or a throw stops it, and no Ver. is made |

| Canvas method                      | Meaning                                                              |
| ---------------------------------- | -------------------------------------------------------------------- |
| `paint(shape, fill, { replace? })` | the shapes and fills of [`paint()`](paint.md), with the same results |
| `set(x, y, z, block)`              | one block; `null` makes the cell undrawn again                       |
| `get(x, y, z)`                     | the block as text, or `null` when undrawn                            |
| `forEach((x, y, z, block) => ...)` | every drawn cell                                                     |

- **Blocks** are names with optional states,
  `"stone bricks"` or `"oak_stairs[facing=north]"`, as a
  text or in `item(...)`. States left out take the
  server's default, except that leaves are
  `persistent=true` unless stated: other leaves decay.
  Block entity data (`{...}`) is not supported.
- **Positions** are fixed numbers in `location(x, y, z)`,
  without a world. `replace` with a bare name matches any
  state, as in `paint()`; with states written out, it
  matches only cells drawn with exactly the same states.
  An undrawn cell counts as its base block. Painting over
  a block of the same material gives it the fill's states,
  where `paint()` on the server would leave it alone.
- **Drawn and undrawn cells.** Only drawn cells are ever
  written; drawn `air` clears a cell. A cell that stops
  being drawn, or that a step back to an older Ver.
  leaves undrawn, becomes its `base` block — what the
  world held before Ver.1 is not recorded.
- **What a migration touches.** Only the cells that
  differ between two Vers. Blocks players placed or broke
  anywhere else stay as they are; inside the difference
  the migration wins. A block that already is what it
  should be is not rewritten, so a chest keeps its items.
- Writes apply **no physics**, like `paint()`. The game
  goes on afterwards: grass under a solid block still
  turns to dirt, for example. Nor do blocks join their
  neighbours on their own, hence the next section.

### Blocks that join their neighbours

A fence placed by hand joins the fence beside it. A fence
written by a migration stays a lone post, until something
next to it changes. With `connect: true`, `make` works out
the states that come from the blocks around:

| Blocks                                         | States                               |
| ---------------------------------------------- | ------------------------------------ |
| fences, glass panes, iron bars and copper bars | `north`, `east`, `south`, `west`     |
| walls                                          | the sides (`low` or `tall`) and `up` |
| stairs                                         | `shape`, the corners                 |
| fence gates                                    | `in_wall`                            |

- **A state you write stays.** Only those left out are
  worked out, one by one: `"oak_fence[east=false]"` keeps
  its gap to the east and joins on the other sides.
- **Blocks outside the drawing** are seen only with
  `make --server-dir <dir>`, which reads the saved world:
  run `save-all flush` first, and bring the world to the
  newest Ver. Without it, a cell that is not drawn counts
  as its `base` block. Fences and the like that stand
  beside a block the Ver. changes then join it too, or
  let go of it; `make` says how many. They get no other
  change, stay unmanaged, and are put back by going down.
  Where the world holds another block by then, as on
  another server, `up` leaves it alone.
  `connect: { outside: false }` leaves them alone. Once a
  Ver. was made with a server in view, later ones need
  `--server-dir` as well. A `base` function is also asked
  about the cells beside and above the drawing, outside its
  own range; where it throws or has no answer, the cell
  counts as air there. A cell the last Ver. drew and this
  one no longer does becomes its `base` block by the diff
  alone — it is not joined from outside as well.
- **Existing worlds.** Turning `connect` on puts every
  block that should have joined into the next Ver. To keep
  the Vers. so far reproducible from the definition, name
  the first one that connects: `connect: { from: 6 }`.
  Files that are made already never change. Without
  `connect`, `make` tells how many blocks do not join.

The rules are those of Minecraft 26.4.1, measured by
placing every block beside and on top of the others. 1.21.11
differs for honey blocks, which nothing joins there, and for
mushrooms on top of a wall, which do not raise its post.

Everything else is left as written. Write these states
yourself where the default is wrong: both halves of doors,
beds and tall plants; `type` of large chests; `shape` of
rails; the sides of redstone wire, tripwire, vines, glow
lichen, sculk veins, mushroom blocks and chorus plants;
`snowy`; `thickness` of pointed dripstone; `distance` of
leaves.

### Commands

| Command                 | Notes                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `world make <name>`     | needs no server; makes nothing when nothing changed; `--server-dir`, see above                                                                 |
| `world up [Ver.]`       | needs a running server and an explicit `--server-dir`; `--budget-ms <n>` is the time per tick to use (default 25); `--from-scratch`, see below |
| `world status`          | without `--server-dir`, lists the files only; warns when the world's Ver. is not from these files                                              |
| `world baseline <Ver.>` | records a Ver. without writing blocks, for a world that already looks like it; refused once a Ver. is recorded                                 |

All take `--file` (default `world.ts`), `--dir` (default:
the definition's name with `.migrations`) and `--json`.
Keep the migration files in version control and never edit
them: each one names its predecessor by hash, and a
damaged, missing or foreign file stops `up` before a block
changes. To redo the newest Ver. before it was applied
anywhere, delete its file and `make` again.

`make` refuses names and states that Minecraft 1.21.11
does not have. If the server still refuses a Ver. for its
blocks or its height, `up` stops before writing any more of
it and names the file; Vers. made on top of it cannot get past
it. As long as no server has it, delete that file and any
newer ones, fix the definition, and `make` again. `up`
without any migration files is an error.

A world that is already built but has no record needs
`baseline`, not `up`: starting over would write every drawn
cell, players' changes included. So on a world without a
record `up` first looks at up to 64 chunks of the drawing,
and stops before writing when a quarter or more of its
blocks are there already (air and blocks equal to `base` do
not count). `--from-scratch` skips that look and writes
everything; a new world needs it when the drawing mostly
repeats the terrain, such as grass on a flat world's
surface. The look cannot recognize a world that has become
very different from Ver.1.

`up` over several Vers. applies and records them one at a
time. If the server stops halfway, only the Ver. it was
working on stays unrecorded; the ones before it are done.
Run the same command again to finish, or name the Ver. you
came from to undo. Nothing is said in chat.

Newer versions of Minecraft keep every world in a folder inside the main
one, and move older worlds there when the server is updated (measured from
Paper 1.21.11 to 26.4.1). The main world keeps its Ver. The records of other worlds
are deleted together with their old folders: note what `world status` says
before the update, and record it again with `world baseline <Ver.>` after it.

`examples/worldmap.ts` is the sample definition.
`examples/behavior/worldmap.behavior.ts` and
`worldcrash.behavior.ts` compare the region files on disk
with the drawing, including after a killed server.
`worldconnect.behavior.ts` compares joined blocks with the
same blocks placed by `/setblock`.
