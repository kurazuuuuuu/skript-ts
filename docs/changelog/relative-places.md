### Fixed: `relativeBlock` and `offsetLocation` with an odd distance (engine)

`relativeBlock` rounded the distance; it now goes exactly that far, as Skript does, so 2.5 above a player's feet is 2 blocks up and not 3. `offsetLocation` with a component that has no value now gives the same location instead of no value. The preview does the same. A location in a text says `-0` for an angle of minus zero, as in Skript. See [the reference](/docs/reference/world.md).
