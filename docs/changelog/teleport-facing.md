### Added: a facing on `location()`

`location(x, y, z, { yaw, pitch })` builds a place that looks somewhere, so a teleport there turns the entity to it. The angles use the same degrees `yawOf`/`pitchOf` read, are stored as given, and wrap and clamp at the teleport, in both runtimes. See [Facing and falling](/docs/reference/facing.md).
