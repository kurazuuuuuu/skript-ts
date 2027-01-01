# Loading chunks

Part of the [supported subset](../reference.md).

`loadChunk` gets the ground ready in a place where nobody is, without
stopping the server: also when that ground was never generated.
**Engine-only**: Skript 2.17.1 has no syntax for it; what needs a chunk
there loads it while the server waits. `examples/loadchunk.ts` and its
behavior suite pin what follows.

```ts
loadChunk(arena, { radius: 1, keepSeconds: 60 }),
setBlockAt(arena, item("gold block")), // the chunk is there now
teleport(player(), arena),
```

| Option        | Default | Meaning                                                                            |
| ------------- | ------- | ---------------------------------------------------------------------------------- |
| `radius`      | `0`     | chunks around it to load, too: 1 is 3×3 chunks, 2 is 5×5; a whole number up to `8` |
| `keepSeconds` | `10`    | how long the chunks stay loaded at least; more than 0, up to `3600`                |

Both are plain numbers; another value is a `RangeError` when the script is
built.

- **The rest of the trigger waits**, as with
  [`wait`](lists-and-loops.md): the remaining statements, the next rounds
  of a loop and what follows it run when all the chunks are loaded. That
  is always in a later tick, also when they were loaded already, so
  `cancelEvent()` comes too late after it. A function that loads a chunk
  returns to its caller at once, without a value.
- **`keepSeconds` starts when all the chunks are loaded**, and the trigger
  with it. The server unloads it
  some seconds after the time is up, unless a player or something else
  keeps it. When several `loadChunk` keep the same chunk, the longest time
  counts. A chunk that has to stay for good needs the command `forceload`.
- While it is kept, mobs and redstone in the chunk run, and the server
  loads the chunks next to it, too, a little later. Use a `radius` when
  the next statement needs them.
- A place without a value, or beyond the edge of the world, loads nothing,
  and the trigger goes on. When loading fails, the log says so, and the
  trigger goes on, too: `chunkLoaded(place)` tells.
- Nothing is kept across a restart. A world migration
  (`skript-ts world up`) and `loadChunk` in the same world share each
  chunk's hold: each side keeps its own time, and the chunk's ticket
  comes off only when the last of them lets go. A migration writing
  a chunk therefore does not end a `loadChunk` keep early, and a
  `loadChunk` time running out does not free a chunk a migration is
  still writing; the two can run on the same chunks at once.

## How long it takes

New ground of a normal world, on Paper 1.21.11 with a heap of 512 MB and
one thread for chunks:

| What                          | Until it is loaded | Longest time between two ticks |
| ----------------------------- | ------------------ | ------------------------------ |
| `loadChunk(place)`            | 0.4 to 1 s         | about 60 ms                    |
| `radius: 3` (49 chunks)       | 1.5 s              | about 60 ms                    |
| `radius: 8` (289 chunks)      | 5.4 s              | about 240 ms                   |
| the command `forceload add`   | 0.4 to 1 s         | 350 to 970 ms                  |
| `setBlockAt` in the new chunk | 0.4 s              | 410 ms                         |

A tick is 50 ms. With so small a heap, some rounds of `loadChunk` had one
pause of about 200 ms as well, in which Java cleaned up its memory.
