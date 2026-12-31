### Added: `yawOf()`, `pitchOf()`, `fallDistanceOf()` and `setFallDistance()`

A script can read where an entity or a location looks, and read and set how far an entity has fallen. A teleport leaves the fall distance as it is, so `setFallDistance(p, 0)` after it saves a player who was falling. See [Facing and falling](/docs/reference/facing.md).
