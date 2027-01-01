# World migrations: file format and protocol

What `skript-ts world` writes and how the engine applies it. For
usage, see
[the reference](reference/world-migrations.md).

## Migration file (`NNNN-name.stsworld`)

One file per Ver. holds both directions: every changed cell with the
block before and after. The finished form of a Ver. is the result of
replaying the files from Ver.1, so no snapshots are kept.

| Bytes | Content                                                      |
| ----- | ------------------------------------------------------------ |
| 8     | `STSWLD1\n`; `STSWLD2\n` when the header has `outside`       |
| 32    | SHA-256 of the rest of the file; this is the file's **hash** |
| rest  | gzip of: header length (u32, big endian), header JSON, cells |

The header has `version`, `name`, `parent` (the hash of the previous
file, empty for Ver.1), `changed` (number of cells), `palette` (block
texts) and `pairs` (`[before, after]` palette indexes). Because the
hash covers `parent`, it stands for the whole history up to that Ver.

A Ver. made with `make --server-dir` also has `outside`: the numbers
(from 1 on) of the pairs whose cells are not part of the drawing, such as
a fence that now joins a drawn one. The engine writes them only where the
block on the other side of the pair stands, so that the file does no harm
on another server; when the files are replayed to make the next
Ver., those cells are skipped, and stay unmanaged. Such a file starts with
`STSWLD2`, so that an older engine, which would write those cells
without looking, refuses it.

Cells are a stream of LEB128 variable-length integers, zigzag-coded
where marked signed:

```text
chunk count, then per chunk:
  x (signed), z (signed), section count, then per section:
    section y (signed), then runs of (pair, length) adding up to 4096
```

Pair 0 leaves cells alone; pair _n_ is `pairs[n - 1]`. Cells run in
x, then z, then y order. Mixes and noises are resolved to blocks when
the file is made, so applying it needs no seed.

## Requests

The CLI and the engine talk through files in `plugins/skript-ts/world/`,
like `reload.request` / `reload.status`, but named per request so that
two CLIs cannot mix up answers:

- `<id>.request.json` — `{ "action", "world", ... }`, renamed into place.
  `status` asks for the Ver.; `apply` takes `direction` (`up` / `down`)
  and `budgetMs`, and `fromScratch: true` to skip the look described below, with the migration beside it as `<id>.stsworld`;
  `baseline` takes `version` and `hash`. The engine looks every 10 ticks.
- `<id>.status.json` — replaced atomically by the engine. `state` is
  `checking`, `applying`, `saving`, `done` or `failed`. It carries `done` /
  `total` cells, `written` (cells that really differed), and on failure
  `code` and `error`. The `done` answer to every action also has `world`,
  the Ver. record described below (`version`, `hash`, and `pending` when a
  migration is unfinished); for `status` that is the whole answer.

The engine empties the folder when it starts: a request never outlives
the server it was meant for, and a waiting CLI sees its status file go.

## Applying

One migration runs at a time per server. Before the first write the
engine checks the file's hash, every run and the cell count, that the
world is at the neighbouring Ver. with the matching hash, that all
blocks exist on this server, and that the height fits.

The applied Ver. is in the world's own folder, in
`skript-ts-world.json`, so it travels with backups of that folder. (On servers
that keep each dimension in a folder of its own, that is
`world/dimensions/minecraft/overworld/`. An update to such a server leaves the
file of the main world in `world/`; the engine moves it from there.)

```json
{ "version": 1, "hash": "…", "pending": { "version": 2, "hash": "…" } }
```

Going up to Ver.1 on a world without a record, it also compares the block
types in up to 64 chunks spread over the drawing. If 25% or more of the
blocks that are neither air nor the base are in place, the world was built
before it had a record, and the request fails with the code `built`.

1. Write `pending`: this migration is under way.
2. Load up to 48 chunks at a time, with those around them (plugin
   tickets, which do not outlive the server), write cells for up to
   `budgetMs` per tick, and release each chunk when its light has been
   worked out.
3. Save the world and wait until it is on disk.
4. Write the new `version` and drop `pending`.

The server works out light on another thread, and nothing says when it
is done; a chunk released before that is saved with the old light and keeps
it. So the engine puts `light` in the place of some air in the chunk, and
takes it away again. The changes of a chunk are worked out in order: when the
light there has come and gone, everything before has been worked out as
well. It takes air that it has just written, if there is any, which the next
try would put right if the server died in between; else the next air above
a cell it has written. Up to 144 written chunks wait for that at a time,
besides the 48. If the light does not follow for 200 ticks, the chunk is
released anyway, and the console names how many were.

Writing a cell twice does no harm, so whatever step the server died in,
running the same migration again completes it. The same goes for a migration that
failed on an unexpected error (`code` is `internal`): the engine drops it,
leaves the record alone, and takes the next request. While `pending` is
set, the engine accepts only that migration, in either direction.
