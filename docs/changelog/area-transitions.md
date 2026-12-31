### Fixed: areas notice teleports, joining and respawning (engine), and `isInArea`

`onAreaEnter` and `onAreaLeave` now run however a player gets in or out of an area: by a teleport, by joining or leaving the server, by respawning, in a vehicle or by changing worlds, and no longer only when they walk. Every enter is followed by exactly one leave. They run at the end of the tick, after the move; cuboids with the same name count as one area. New: the condition `isInArea(target, "feed")`. See [the reference](/docs/reference/areas.md).
