### Added: filling boxes (engine-only)

`fillBlocks` writes a block to a whole box in one statement, without updating the blocks around it when asked, and `lastFillCount` tells how many blocks changed. A box that is too large, or a chunk that is not loaded, leaves everything as it was instead of stopping the server. See [Filling boxes](/docs/reference/fill-blocks.md).
