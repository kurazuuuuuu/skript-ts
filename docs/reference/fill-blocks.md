# Filling boxes

Part of the [supported subset](../reference.md).

One statement that writes a block to a whole box: a floor, a pillar that
collapses, an arena that is reset. **Engine-only**: Skript's `set all
blocks within ... to ...` always updates the blocks around it, loads
missing chunks while the server waits, and does not tell how much it
changed (measured on 2.17.1). `examples/fillblocks.ts` and its behavior
suite pin what follows.

```ts
fillBlocks(location(0, -64, 0), location(7, 120, 7), item("air"), { physics: false });
send(player(), fmt(lastFillCount(), " blocks are gone"));
```

| TypeScript                                          | Meaning                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| `fillBlocks(from, to, item, { physics?: boolean })` | writes the item's block between two corners, both included, in either order |
| `lastFillCount()`                                   | how many blocks the last `fillBlocks` changed; 0 before the first           |

- With `physics: true`, the default, every block is set as by `setBlockAt`,
  from the lowest layer up: sand falls, water flows, torches drop.
- With `physics: false` nothing around it reacts, and it is much faster.
  Water keeps standing and torches hang in the air until something next to
  them changes. One exception on newer Paper (26.x, measured on 26.4.1):
  overwriting a container still empties it first, so that its contents do
  not drop, and a comparator next to it then reads 0 even with
  `physics: false`. On Paper 1.21.11 nothing reacts at all, this one too.
- A container that is overwritten disappears with what is in it (a
  campfire with what is cooking in it, too).
- Nothing is written to the server's log, unlike with the command `fill`.
- Corners above or below the build height are cut to it.
- `lastFillCount()` is one number for the whole server. Read it before a
  `wait`. Blocks that were already the same do not count, and all kinds of
  air are the same.
- Fences, panes, walls and redstone wire that are written again stay
  joined to their neighbours, and that does not count, either. With
  `physics: false` they are written as lone posts.

## When nothing changes

The count is then 0, and the box stays as it was:

- **The box is over the limit**: 100,000 blocks with `physics: false`,
  which holds a whole chunk from bottom to top, and 32,768 otherwise, as
  with the command `fill`. Split a larger box, with a `wait(1, "ticks")`
  between the parts.
- **A chunk of the box is not loaded.** Loading it here would stop the
  server until it is there. With `physics: true` this includes the chunks
  up to two blocks around the box, because blocks that react look there.
- A corner has no value or lies beyond the edge of the world, the corners are in different worlds, or the item
  is not a block.

The log says the first two once each until the scripts are loaded again.

## Speed

A pillar of 8×8×180 (11,520 blocks), stone to air and back, on Paper
1.21.11 and an Apple Silicon Mac:

| How                                | Time in one tick |
| ---------------------------------- | ---------------- |
| `fillBlocks` with `physics: false` | about 1 ms       |
| the command `fill ... strict`      | about 2 ms       |
| `fillBlocks`                       | about 6 ms       |
| the command `fill`                 | about 7 ms       |

The first fills after a start take several times as long. Sand and
water in large boxes cost far more afterwards, when they fall and flow.

To pick the block for each position, or to fill other shapes, use
[world paint](paint.md); it has no limit and loads missing chunks.
