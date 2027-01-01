# Actors (engine-only)

Part of the [supported subset](../reference.md).

An actor is an entity that belongs to the script instead of the world: a
shopkeeper, a sign, a boss. The engine puts it into the world and takes
it out again. There is never more than one per id, and nothing of it is
left behind. Skript has no counterpart, so a script with actors is
engine-only.

```ts
export default script(
  defineActor("smith", { at: [10.5, 64, -3.5, 180], skin: "jeb_", invulnerable: true }, (self) => [
    setCustomName(self, str("&6Smith")),
    setCustomNameVisible(self, true),
    setEquipment(self, "mainhand", item("iron pickaxe")),
  ]),
  onRightClick([when(isActor(clickedEntity(), "smith"), send(player(), str("What will it be?")))], {
    entity: "mannequin",
  }),
);
```

| TypeScript                           | Meaning                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| `defineActor(id, options, onSpawn?)` | top level: define an actor; `onSpawn` runs right after each time it appears     |
| `summonActor(id, at?)`               | make it appear at a location or entity, or at its home; the old body goes first |
| `removeActor(id)`                    | take it away, without a death or drops                                          |
| `actor(id)`                          | its entity; no value while it is not in the world                               |
| `isActor(entity, id)`                | condition: is this entity that actor                                            |

| Option          | Default          | Meaning                                                                              |
| --------------- | ---------------- | ------------------------------------------------------------------------------------ |
| `type`          | `"mannequin"`    | the entity type, as in `spawnEntity`; a mannequin is a player-shaped body            |
| `at`            | none             | its home: `[x, y, z]` or `[x, y, z, yaw, pitch]`                                     |
| `world`         | the main world   | the world of `at`                                                                    |
| `skin`          | the default skin | mannequins only: a player name, or `{ texture, signature }` from a skin service      |
| `invulnerable`  | `false`          | only creative players, `/kill` and the void can hurt it                              |
| `lookAtPlayers` | `false`          | it turns to the nearest player within 8 blocks                                       |
| `displays`      | none             | texts, blocks and items that move along; see [Displays on actors](actor-displays.md) |

- An id is made of lower-case letters, digits and `_`, and starts with a
  letter. If two scripts define the same id, the first one wins and the
  log says so.
- Everything else, such as name, equipment, attributes and tags, belongs
  into `onSpawn`.
- The body has no random equipment, age or rider. A skeleton has no bow
  until it is given one.
- `isActor` also works in `onDeath`, where `actor(id)` has no value any
  more.

## When it is there

| What happens                    | with a home (`at`)                     | without a home       |
| ------------------------------- | -------------------------------------- | -------------------- |
| the scripts are loaded          | appears                                | waits to be summoned |
| the chunk unloads               | gone, and back with the chunk          | gone                 |
| it dies, by `/kill` for example | back at its home after about 2 seconds | gone                 |
| `removeActor`                   | gone until `summonActor` or a reload   | gone                 |
| the scripts are reloaded        | the old body goes, a new one appears   | gone                 |
| the server stops or crashes     | gone, and back with the next start     | gone                 |

- `onSpawn` runs in all these cases, so it must not count on being the
  first time. To keep an actor away for longer than until the next
  reload, let `onSpawn` check a variable and call `removeActor`.
- Hold the id, not the entity. After any of these the entity is another
  one, and a variable still holds the old one.
- The server keeps a chunk for some seconds after the last player has
  left. Whoever returns in that time finds the same body, also without a
  home.
- `summonActor` loads the chunk if need be. With nobody there the actor
  goes again at once, so send a player there in the same handler.
- It moves like any other entity of its type, and players can take it
  along with a lead or a boat. `setAi(self, false)` keeps a mob in its
  place. Mannequins with a home cannot be pushed.
- A mob that has just appeared does not obey `moveTo` yet. In `onSpawn`,
  put `wait(2, "ticks")` before it.
- `lookAtPlayers` turns the whole body of a mannequin and of a mob without
  AI, for everybody alike, and back when nobody is near. Spectators do not
  count. A mob with AI turns its head as with
  [`lookAt`](mob-control.md#lookat) and does not attack meanwhile. It goes on
  for up to five seconds after the player has left and does not turn back,
  and a `lookAt` of your own has no effect on it while a player is near.
- Hostile mobs stay in peaceful difficulty, and no actor despawns far
  from players or turns into another entity. Nor does it get into a
  bucket, onto a shoulder (parrots), into a hive (bees) or into stone
  (silverfish), and a copper golem does not become a statue.
- An actor that can be killed drops its loot each time.
- A copy made with `/summon`, including its `BukkitValues`, stays until
  its chunk loads again or the scripts are reloaded.

## Display entities

A [display](displays.md) can be an actor, too. This replaces the
once-a-second check that a display at a fixed place needs in a script
that runs in both modes:

```ts
defineActor("sign", { type: "text display", at: [10.5, 66.5, -3.5] }, (self) => [
  setDisplay(self, { text: "Open all day", billboard: "center" }),
]);
```

A display that should stay with another actor, such as a name tag, belongs
into the `displays` of that actor: see
[Displays on actors](actor-displays.md). One that is mounted with
`mountDisplay` stays behind when the actor dies or is taken away, but is
lost when the chunk unloads. The same goes for every other entity that
rides an actor, such as a villager in a boat.
