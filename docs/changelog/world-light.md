### Fixed: a world migration could leave lights dark, or their light behind (engine)

The server works out light on another thread. The engine let go of a chunk before that was done, and where no player was near, the chunk was saved with the old light and kept it. `skript-ts world up` now waits, in both directions, until the light of each chunk has been worked out, and keeps the chunks around it loaded so that the light in them is saved, too. A world that has such places already is not repaired by it; going back to the Ver. before and up again does that.
