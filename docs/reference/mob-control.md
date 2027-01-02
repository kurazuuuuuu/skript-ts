# Steering mobs

Part of the [supported subset](../reference.md).

Where a mob looks and walks, whom it attacks, and how long something
cannot be hurt again: the base for guards, companions and bosses.
Everything here is core language and runs in both modes. The semantics
were measured on Skript 2.17.1 and Paper 1.21.11; `examples/mobcontrol.ts`
and its behavior suite pin them.

```ts
lookAt(guard, locationOf(player()));
moveTo(guard, gate, 1.2);
setTargetOf(guard, attacker());
when(lessThan(distanceBetween(guard, player()), 5), send(player(), "Halt!"));
```

## Statements and expressions

| TypeScript                         | Skript                                               |
| ---------------------------------- | ---------------------------------------------------- |
| `lookAt(entity, target)`           | `make ... look at ...`                               |
| `moveTo(mob, destination, speed?)` | `make ... pathfind towards ... at speed ...`         |
| `setTargetOf(mob, victim)`         | `set target of ... to ...`                           |
| `setTargetOf(mob, null)`           | `clear target of ...`                                |
| `setNoDamageTicks(entity, ticks)`  | `set invulnerability time of ... to (... * 1 ticks)` |
| `distanceBetween(a, b)`            | `distance between ... and ...`                       |

Two of them come with a condition around them in the `.sk` file:

- `lookAt`: `if world of ... is world of ...:`, because a mob that looks into
  another world is removed ([below](#who-is-gone-and-other-worlds)).
- `setTargetOf`: `if ... is not a player:`. To Skript, the target of a player
  is the entity they look at, and clearing it deletes that entity.

Skript therefore works out the entity twice, and for `lookAt` its target, too. Put a random pick into a
variable first.

A target, a destination and both ends of a distance are an entity or a
location; a victim is an entity.

### lookAt

- A mob turns its head by about 10 degrees a tick and then keeps looking
  for five seconds (100 ticks), at the eyes of an entity or at the place.
  It follows an entity that moves. Call it again within that time to go on;
  each call starts the five seconds again, with the new target.
- While it looks, a mob walks as usual but does not attack: its own attack
  waits until the look is over. Do not repeat `lookAt` on a mob that is
  to fight.
- A player turns at once, and only once. The angle is measured from the
  feet, so a place at the height of the feet is straight ahead.
- Without AI a mob does not turn, and the time does not run: the look
  starts, or goes on, when the AI is switched on. A slime does not turn
  either, and neither does an entity that is neither a mob nor a player:
  an armor stand, a mannequin, a display.

### moveTo

- `speed` is a factor of the mob's own speed: 1, the default, is how it
  walks by itself. 0 does not move it.
- The mob finds its way around obstacles and stops up to a block before the
  destination. If there is no way, it goes as near as it can.
- An entity as the destination means the place where it is now; the mob
  does not follow it. `moveTo(mob, mob)` stops a mob.
- A destination with no world — a location whose world has no value, from
  an unset variable or a name with no such world — does nothing: the mob
  does not move.
- A walk is a wish: strolling and attacking replace it. Where a mob has to
  arrive, repeat the call until it is there, as `/mcgo` in the example does,
  or use a [calm actor](actors.md#calm-mobs) (engine-only).
- One call carries only so far, and the mob stops there. Calm actors on the
  engine walked about 47 blocks on flat ground as a villager, 34 as a zombie,
  and 15 as a cow, a goat or a hoglin. Repeat the call, or raise the mob's
  `follow range` before it: with 64, a cow went 32 blocks at once and a zombie
  went 46 blocks.
- Mobs more than about 32 blocks away from every player hardly walk, with
  Paper's default settings (`entity-activation-range` in `spigot.yml`; 64 for
  pillagers). Measured with calm actors, too: with the player 34 blocks away, a
  zombie set off late but arrived; a villager and a cow stayed where they were.
  When the player came back within 5 seconds, they walked on. After 10 to 20
  seconds they had given up: call `moveTo` again.
- Without AI a mob does not walk. Slimes, bats and players do not obey.

### setTargetOf

- The mob goes for the victim as it does by its own choice, also for one
  it would not choose, such as a player in creative mode. A mob that has no
  attack, like a cow, does not hurt anybody.
- A victim that is not alive, such as a display, clears the target.
- The mob may choose another target later, and some give theirs up by
  themselves, such as bees.

### setNoDamageTicks

- A living entity that was hurt has 20 of these ticks. While more than 10
  are left, a hit counts only for what it does beyond the last one, so an
  equal hit does nothing. That is all this number does: it is no
  protection from a harder hit, nor from the first one a fresh mob takes.
- 0 lets the next hit count at once; 40 makes it 30 ticks of rest instead
  of 10. The next hit that counts sets it to 20 again.
- A computed number below 0, or without a value, is 0, and a fraction is
  cut off. A plain number below 0 is a `RangeError` when the script is built.

### distanceBetween

- A number of blocks between the feet of entities, places, or the centers
  of blocks.
- It has no value when one end has none or when they are in different
  worlds. A comparison with it does not hold then, in either direction.

## Who is gone, and other worlds

| The other side ...         | `lookAt` (mob)     | `moveTo`                           | `setTargetOf`                      | `distanceBetween` |
| -------------------------- | ------------------ | ---------------------------------- | ---------------------------------- | ----------------- |
| has no value, or is a text | nothing happens    | nothing happens                    | the target is cleared              | no value          |
| was killed or removed      | looks where it was | walks to where it was              | no attack                          | from where it was |
| is in an unloaded chunk    | looks where it was | does not move                      | no attack                          | from where it was |
| is in another world        | nothing happens    | walks to the same coordinates here | walks to the same coordinates here | no value          |

When the mob itself is gone, killed or in an unloaded chunk, or is no mob,
nothing happens and the script goes on.

> **Under Skript a mob disappears when what it looks at changes worlds
> within the five seconds.** Paper reports an exception and removes the mob
> from the world. `lookAt` can check the worlds only when it is called. For a
> mob that must not get lost, look at the place of a player who may leave:
> `lookAt(guard, locationOf(player()))`, repeated to follow them.
>
> The engine keeps the mob; it stops looking.

## Differences between the modes

- A target that changes worlds while a mob looks at it, as described above.
- Skript logs an error each time a distance is measured between two worlds;
  the engine does not.

## Not covered

Reading a mob's target, patrol routes, and turning a body without its head.
