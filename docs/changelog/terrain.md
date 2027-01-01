### Added: reading the terrain

`surfaceY` is the height of the ground in a column and `biomeOf` the name of the biome at a place. They work in both modes and never load a chunk. See [Reading the terrain](/docs/reference/terrain.md).

### Added: the height without leaves

`surfaceY(x, z, { ignoreLeaves: true })` passes over leaves, so a forest gives the ground under the trees. Skript has no expression for it, so this form is engine-only. See [Reading the terrain](/docs/reference/terrain.md).
