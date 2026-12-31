### Fixed: a failing area handler no longer costs the other areas (engine)

When an `onAreaEnter` or `onAreaLeave` handler fails with an error, the player's other areas and the other players still get theirs, also when the player leaves the server.
