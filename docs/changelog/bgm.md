### Added: background music by place (engine-only)

`defineBgm` lets music follow the players from place to place without a break: scenes change on a bar line, overlap when their keys fit, go on where they were when a player returns, and give way to an overlay such as a fight. See [Background music](/docs/reference/bgm.md).

Fixed: switching between a scene and its variation now honours the wait for a far key that is still fading out, instead of starting at once through it — and the scene it varies fades over that wait, so their shared notes keep sounding through it instead of stopping a measure short, once that scene is sounding. The reference says when music begins at once (an empty deck, with no far-apart scene left just before) and when it waits first (a silent scene, or a fade still running).
