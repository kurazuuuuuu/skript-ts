# Block states as text

Part of the [supported subset](../reference.md).

A block's state — a log's `axis`, a leaf's `persistent` and
`waterlogged`, a crop's `age` — read as one text, and the same
text written back as the block. **Engine-only**: Skript keeps a
block's type, not its state, so a script using this has no `.sk`
form (measured against Skript 2.17.1: it has no syntax for a
block's state). `examples/blockstate.ts` and its behavior suite
pin what follows, on Paper 1.21.11.

```ts
set(localVar("was"), blockDataOf(here));
setBlockData(there, localVar("was"));
```

| TypeScript                                         | Meaning                                                                                                                                                     |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `blockDataOf(place)`                               | the block's state at the place, as `minecraft:oak_log[axis=x]` (all of its properties, as Paper prints them); no value when the place has none, or no world |
| `setBlockData(place, data, { physics?: boolean })` | writes the block named by the text at the place, with `physics` as in [fillBlocks](fill-blocks.md) (default `true`)                                         |

- Writing back a text that `blockDataOf` read restores the
  block's type and state at the new place: a log copied that way
  keeps `axis=z`, leaves keep `persistent=true,waterlogged=true`
  (with the `distance` the read printed), wheat on farmland
  keeps its `age`.
- A text may name the block alone (`oak_log`) or leave states
  out (`minecraft:wheat[age=3]`): the states left out take the
  block's defaults, so `oak_log` reads back as
  `minecraft:oak_log[axis=y]`.
- The `minecraft:` prefix is optional, as Paper takes it. What
  a block holds is not its state and is not restored: read a
  chest, and the text says only `minecraft:chest[...]` — its
  contents, like a sign's text, do not come back with the write.
  Overwriting a container makes what it holds disappear with it
  (the contents do not drop), as with `setBlockAt`.

## When nothing changes

`setBlockData` then places nothing, logs one line, and the
statements after it still run:

- the text names no block this server knows, or a state or
  value the block does not have (`minecraft:oak_log[axis=sideways]`);
- the text has no value;
- the place has no value, or no world (a `location(...)` built
  with a world that has no value stays worldless, as in
  [world operations](world.md)).

The log line is printed once per text (and once for a missing
value or place) until the scripts are loaded again, so a write
that runs every tick cannot fill it; up to 256 texts are
remembered, and past that nothing is printed. `blockDataOf` at
such a place simply has no value.

## The blocks around the write

With `physics: true` (the default) the neighbours react, as
with `setBlockAt`; with `physics: false` nothing around the
write reacts. What the server does with the written block
itself (measured on 1.21.11):

- **Fences join.** A plain `minecraft:oak_fence` written with
  updates between two fences reads back joined on both sides,
  and the neighbours join to it; without updates all three
  stand as lone posts, exactly as written. A joined fence's
  text copied to a place with nothing around it reads back as
  joined, connections and all: the write keeps the states it
  was given.
- **A torch hangs until the block below it changes.** Written
  with nothing under it, a torch stays in the air in both modes
  — the write leaves the placed block unchecked, and only its
  neighbours react. Set a block under it and take it away
  again, and it drops. A torch on stone stays. (This is the
  same as the torch a neighbour's change leaves behind in
  [filling boxes](fill-blocks.md).)
- **Two-block blocks are written one half at a time.** Writing
  a door's lower half (`minecraft:oak_door[half=lower,...]`)
  places that half and reads back with the defaults filled in;
  the upper half stays air, in both modes. The same for a
  bed's foot and head. Copy both halves (read each place) to
  move the whole block.

## Chunks not loaded

As with `blockAt` and `setBlockAt`, reading and writing reach
the block through the place's chunk even when it is not
loaded — which loads it (and generates it, when it is new)
while the server waits. A far place read this way reports its
block (`minecraft:air` for empty ground) and leaves the chunk
loaded; a far place written this way holds the new block
afterwards. Check with `chunkLoaded(place)` and
[load chunks](load-chunk.md) first when a stall matters:
unlike `fillBlocks`, these two do not refuse an unloaded chunk.

## Speed

A read is about a microsecond, and a write a few (measured on
Paper 1.21.11, in one tick each, on a busy machine: 100,000
reads took about 0.09 s; writing the same state over and over
took about 0.06 s without updates and 0.05 s with, but a loop
that reads a place and writes the other of two blocks there —
a real change every time — took about 0.23 s per 100,000
without updates and 0.36 s with). Writes that move other
blocks afterwards cost more then, as ever. Nothing is written
to the server's log for a successful write, unlike a
`setblock` command.
