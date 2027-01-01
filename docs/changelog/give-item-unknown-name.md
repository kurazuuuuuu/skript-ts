### Fixed: the engine logs an unknown item name in `giveItem`

`giveItem`, `withName`, `withLore` and `withAmount` did nothing for a name the engine does not know, and did not say so. The name is now in the log once, as for paint and `setBlockAt`. This also covers a `give` in `defeated` of a boss; since that one drops what does not fit, a near miss of an item name in it is a build error, as in `item()`. See [Items](/docs/reference/items.md).
