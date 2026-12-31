### Added: actors (engine-only)

`defineActor` describes an entity that belongs to the script, such as a shopkeeper or a boss. The engine keeps at most one per id, brings it back when its chunk is loaded again or the scripts are reloaded, and never saves it in the world. `summonActor`, `removeActor`, `actor(id)` and `isActor(entity, id)` work with it by id. See [Actors](/docs/reference/actors.md).
