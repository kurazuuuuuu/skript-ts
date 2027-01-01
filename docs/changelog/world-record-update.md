### Fixed: the main world lost its recorded Ver. when the server was updated to a newer Minecraft (engine)

The update moves the blocks of a world to another folder, but left `skript-ts-world.json` behind, so that the engine took the world for one without a Ver. It now takes the file along. See [the reference](/docs/reference/world-migrations.md) for worlds other than the main one.
