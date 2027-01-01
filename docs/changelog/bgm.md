### Added: background music by place (engine-only)

`defineBgm` lets music follow the players from place to place without a break: scenes change on a bar line, overlap when their keys fit, go on where they were when a player returns, and give way to an overlay such as a fight. See [Background music](/docs/reference/bgm.md).

Fixed: switching between a scene and its variation now honours the wait for a far key that is still fading out, instead of starting at once through it. And the reference now says plainly when music begins at once (nothing sounding yet, or around an overlay) and when it waits first (leaving a silent scene).
