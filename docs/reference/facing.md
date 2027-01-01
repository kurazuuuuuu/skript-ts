# Facing and falling

Part of the [supported subset](../reference.md). Japanese version:
[facing.ja.md](facing.ja.md)

Where an entity looks and how far it has fallen. Core language, probed against
the real Skript 2.17.1: both runtimes give the same numbers.

| TypeScript                   | Skript                                 |
| ---------------------------- | -------------------------------------- |
| `yawOf(place)`               | `yaw of <place>`                       |
| `pitchOf(place)`             | `pitch of <place>`                     |
| `fallDistanceOf(entity)`     | `fall distance of <entity>`            |
| `setFallDistance(entity, n)` | `set fall distance of <entity> to <n>` |

## Yaw and pitch

- **`yawOf`** is the compass direction in degrees, from 0 up to 360: 0 is south,
  90 west, 180 north and 270 east. The game itself writes -90 for east; Skript
  and this library read 270.
- **`pitchOf`** is how far down it looks: -90 is straight up, 0 level, 90
  straight down.
- Both take an entity, a player or a location. A location made with
  `location()` reads 0. A block that faces somewhere, like a chest or a piston,
  reads that direction, and any other block 0, also
  a standing sign, a banner or a head (the pitch of a block that faces
  sideways is written `-0`, and is equal to 0). For anything else there is no value.

## Fall distance

The blocks that an entity has fallen since it last stood on something. The
damage of a landing depends on it, and **a teleport does not end a fall**:
somebody who is moved to the ground while falling still takes the damage of the
way so far. Set it to 0 after the teleport:

```ts
command("camp", null, [teleport(player(), camp), setFallDistance(player(), 0)]),
```

It works for every entity, dropped items as well. `examples/facing.ts` is a
sample, and the suite of the same name tests it.
