# Reading the terrain

Part of the [supported subset](../reference.md).

The height of the ground and the biome of a place. Both are core language
and run in both modes, and neither loads a chunk. The semantics were
measured on Skript 2.17.1 and Paper 1.21.11; `examples/terrain.ts` and its
behavior suite pin them.

```ts
set(localVar("y"), surfaceY(x, z)),
when(isSet(localVar("y")), teleport(player(), location(x, asNum(localVar("y")), z))),
when(equals(biomeOf(player()), "desert"), send(player(), "It is hot here.")),
```

| TypeScript               | Skript                                                          | Value                    |
| ------------------------ | --------------------------------------------------------------- | ------------------------ |
| `surfaceY(x, z, world?)` | `y-coordinate of highest block at ...`, one block up, if loaded | the height to stand at   |
| `biomeOf(place)`         | `concat(biome at ...)`, if there is a world                     | the biome's name, a text |

Both use their arguments twice in the `.sk` file. Put a random pick into a
variable first. Inside a text, set a variable to the value first and use
that, as with the other [world expressions](world.md).

## surfaceY

- The value is one above the highest block of the column, so
  `location(x, surfaceY(x, z), z)` stands on the ground: -60 on a flat
  world whose grass is at -61. Without a world it is the main world, as
  with `location`.
- **The highest block is the highest one that stops movement or is a
  liquid.** Leaves, water, lava, slabs, fences, signs and barriers count.
  Air, plants, torches, rails, carpets, snow layers, powder snow,
  scaffolding, heads and buttons do not. Both modes agree on every block
  of 1.21.11.
- A roof is the surface, too: in the nether that is the bedrock above.
- An empty column gives the bottom of the world, -64 in the overworld.
- **No value while the chunk is not loaded**, or when a number or the
  world has no value. A chunk is loaded while a player is near or
  the command `forceload` keeps it; in the engine,
  [`loadChunk`](load-chunk.md) loads it and waits for it.

## biomeOf

- `place` is a location, an entity or a block. Biomes differ by height,
  too: a cave can have another one than the ground above it.
- The name is that of Skript: lower case, with spaces. Nine differ from
  the Minecraft name:

  | Minecraft         | `biomeOf`           |
  | ----------------- | ------------------- |
  | `badlands`        | `mesa`              |
  | `dark_forest`     | `roofed forest`     |
  | `ice_spikes`      | `ice plains spikes` |
  | `mushroom_fields` | `mushroom island`   |
  | `snowy_beach`     | `cold beach`        |
  | `snowy_taiga`     | `cold taiga`        |
  | `swamp`           | `swampland`         |
  | `the_end`         | `sky`               |
  | `the_void`        | `void`              |

  A biome of a data pack keeps its whole name: `my_pack:glow_forest`.

- **A chunk that is not loaded has a biome, too**: the one the world
  generator puts there, worked out without loading it. A change made with
  the command `fillbiome` shows only while the chunk is loaded.
- No value for a place without a value or whose world is not loaded.
