### Added: block states as text (engine-only)

`blockDataOf(place)` reads a block's state as text such as `minecraft:oak_log[axis=x]`, and `setBlockData(place, text, { physics })` writes that text back as the block, with the states left out taking their defaults. Text that names no block, or has no value, places nothing, warns once in the log, and the script goes on. See [Block states as text](/docs/reference/block-state.md).
