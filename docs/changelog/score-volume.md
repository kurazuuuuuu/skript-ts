### Added: score volume per player, and `hushMusic` (engine-only)

`setScoreVolume(player, volume)` multiplies the volume of every score and background music the player hears. `defineScore` and `defineBgm` take `hushMusic`, which decides whether the game's own background music is stopped while they play. See [Scores](/docs/reference/scores.md#how-loud).

Changed: a `defineBgm` with a `category` other than `music` now stops the game's own music by default, so the two no longer sound together. Pass `hushMusic: false` to keep the old behavior. A `defineScore` is as before.
