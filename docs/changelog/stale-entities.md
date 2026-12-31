### Fixed: an entity that is gone no longer looks alive (engine)

`healthOf` a variable whose entity was killed or removed, or whose chunk was unloaded, now reads `0` in the engine, as in Skript; it used to give the last health, or whatever was written afterwards. A local variable or local list that holds a player is that player again once they reconnect, as global variables already were. See [the reference](/docs/reference/lists-and-loops.md).
