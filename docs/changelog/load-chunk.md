### Added: loading chunks in the background (engine-only)

`loadChunk` loads or generates the chunk of a place, with its surroundings if asked, while the server runs on; the rest of the trigger waits for it as with `wait`. See [Loading chunks](/docs/reference/load-chunk.md).

A world migration and `loadChunk` now share each chunk's hold: each keeps its own time, and the ticket comes off only when the last of them lets go, so neither ends the other's keep early.
