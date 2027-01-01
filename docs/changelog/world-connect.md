### Added: fences, walls, panes and stairs of a world definition join their neighbours (engine-only)

A migration writes blocks without updates, so a fence without its states stayed a lone post. With `connect: true` in `defineWorld`, `skript-ts world make` works out the sides of fences, walls, panes and bars, the post of a wall, the corners of stairs, and gates between walls. States you write are kept, and Vers. that are made already do not change. With `--server-dir` it also looks at the blocks around the drawing. See [the reference](/docs/reference/world-migrations.md#blocks-that-join-their-neighbours).

Fixed: a `base` function that only knows its own heights no longer breaks `make` when the cells beside and above the drawing are asked about (they count as air there), and a cell the last Ver. drew but this one does not is removed by the diff alone instead of also being joined from outside, which used to leave the old block standing.
