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
  `location()` without a facing reads 0, 0. A block that faces somewhere, like a chest or a piston,
  reads that direction, and any other block 0, also
  a standing sign, a banner or a head (the pitch of a block that faces
  sideways is written `-0`, and is equal to 0). For anything else there is no value.

## Giving a location a facing

`location()` takes the facing as options, in the same degrees `yawOf` and
`pitchOf` read:

```ts
teleport(player(), location(x, y, z, { yaw: 270, pitch: 45 })),
```

- The angles are **stored as given**, as in Skript (probed: a location with
  yaw 400 and pitch 120 prints both unchanged). A teleport wraps the yaw
  into 0 to 360 and clamps the pitch to -90 to 90, so the player ends up
  looking east and fully down there.
- Without a facing the location carries 0, 0, and a teleport to it turns
  the entity level, whatever it looked at before (measured).
- In the `.sk` output a facing needs the world before the angles;
  without one it is the main world, spelled `world of location(0, 0, 0)`
  (bare `world` would be the event's world, and fails in a function —
  measured).
- A world with **no value** — an unset variable, or a name with
  no such world (`world "nowhere"`) — leaves the location
  **worldless** in both runtimes (probed): the facing is still
  stored, `worldOf` has no value, and `biomeOf` has none either.
  Only the three-argument form (no world at all) builds in the
  main world. So a location may carry no world: before a
  statement writes or deletes blocks in another world, check
  that it has one (`isSet(worldOf(loc))`).
- A yaw or pitch with no value (or not a number) is where they part:
  Skript fails with an error and the trigger stops there, while
  the engine simply has no location — nothing teleports, and the
  following statements still run (probed). Coordinates with no
  value are no location in both.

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
