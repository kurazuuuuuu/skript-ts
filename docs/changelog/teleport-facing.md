### Added: a facing on `location()`

`location(x, y, z, { yaw, pitch })` builds a place that looks somewhere, so a teleport there turns the entity to it. The angles use the same degrees `yawOf`/`pitchOf` read, are stored as given, and wrap and clamp at the teleport, in both runtimes. See [Facing and falling](/docs/reference/facing.md).

A location whose world has no value (an unset variable, or a name with no such world) stays worldless in both runtimes (probed): the facing is stored, but `worldOf` and `biomeOf` have no value — only the three-argument form builds in the main world. Before a statement writes or deletes blocks in another world, check `isSet(worldOf(loc))` first. A yaw or pitch with no value stays different: Skript stops the trigger with an error there; the engine has no location and carries on.
