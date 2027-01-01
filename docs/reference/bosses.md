# Bosses (engine-only)

Part of the [supported subset](../reference.md), and an
[addon](addons.md): import it from `skript-ts/addons/boss`. To make a boss part of a
quest, see [Combining](combining.md).

`defineBoss(id, options)` describes a boss fight: an
[actor](actors.md) with phases, skills, a boss bar, more health than an
entity can have, and a reward for everybody who fought. Phases and skills
are known by name, and the types catch a misspelled one. Actors are
engine-only, so bosses are, too.

```ts
import { command, fmt, give, script, send, setAttribute } from "skript-ts";
import { defineBoss } from "skript-ts/addons/boss";

const golem = defineBoss("stone_golem", {
  type: "iron golem",
  name: "&7Stone Golem",
  health: 5000,
  arena: { center: [0.5, 64, 80.5], radius: 24 },
  phases: {
    calm: {
      below: 1,
      skills: {
        slam: {
          everyTicks: 100,
          run: (boss) => [boss.forArena((p) => [send(p, "The ground shakes!")])],
        },
      },
    },
    rage: {
      below: 0.5,
      barColor: "purple",
      enter: (boss) => [setAttribute(boss.entity(), "movement speed", 0.4)],
    },
  },
  defeated: (p, share) => [send(p, fmt("Your share: ", share)), give(p, "gold ingot", 5)],
});

export default script(...golem.definitions, command("golem", null, [golem.summon()]));
```

`examples/boss.ts` is a whole fight, and its behavior suite plays it.
`examples/bossrules.ts` pins when skills come, what a cancelled hit does,
and `minShare: 0`.

## Options

| Option                        | Default | Meaning                                                                       |
| ----------------------------- | ------- | ----------------------------------------------------------------------------- |
| `type`                        |         | The type of a living entity, as in `spawnEntity`.                             |
| `name`                        |         | The name of the entity and the title of the boss bar.                         |
| `health`                      |         | In health points, as in attributes and `/damage`: two to a heart.             |
| `arena`                       |         | `{ center: [x, y, z], radius, world? }`, a sphere; `world` is the main world. |
| `phases`                      |         | By name, from full health downwards; see below.                               |
| `defeated: (p, share) => ...` |         | Runs once per player who took part, when the boss is killed.                  |
| `minShare`                    | `0.02`  | The smallest share that counts as having taken part; with 0, any damage does. |

A phase:

| Option                | Meaning                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------- |
| `below`               | The share of the health at which it begins: 1 for the first, and less for each later one.            |
| `enter?: (boss) => …` | Runs once, when it begins.                                                                           |
| `skills?`             | By name, `{ everyTicks, run: (boss) => … }`. The first use comes `everyTicks` after the phase began. |
| `barColor?`           | The color of the boss bar from here on; it starts out red.                                           |

- Ids and names consist of lower-case letters, digits and `_`, and start
  with a letter. A skill belongs to one phase. For the same skill in two
  phases, give it two names and one function.
- The callbacks run in functions, where there is no event: `player()` is
  an error there. Use the players they are given, by `forArena` or `defeated`.
- Inside a `forArena` in another one, both players are the inner one, as
  with `loopPlayers`. Keep what you need of the outer one in a variable.
- Equipment, attributes and tags belong into `enter` of the first phase.

## Statements and conditions

`definitions` belongs in exactly one script, spread at the top level.
Everything else can be used in any script, and in the callbacks.

| Method           | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `summon()`       | Starts the fight in the center of the arena. Nothing happens during a fight. |
| `dismiss()`      | Ends the fight; nobody gets a reward.                                        |
| `goTo(phase)`    | Goes on to a later phase, whatever the health.                               |
| `use(skill)`     | Uses a skill now, whatever the phase.                                        |
| `forArena(body)` | Runs the body for every player in the arena.                                 |
| `alive()`        | Condition: there is a fight.                                                 |
| `inPhase(phase)` | Condition: there is a fight, and this is its phase.                          |
| `is(entity)`     | Condition: the entity is this boss, also in `onDeath`.                       |
| `entity()`       | The boss. No value without a fight; do not keep it in a variable.            |
| `healthRatio()`  | The health left, from 1 down to 0. Also 0 without a fight.                   |

In the callbacks, `summon`, `dismiss` and `is` are not on `boss`; use the
constant that `defineBoss` returned.

## The fight

- Phases only go forward. A boss that is healed stays in its phase, and a
  hit that passes several phases begins each of them in turn.
- Players in the arena see the boss bar. A boss that leaves the arena is
  put back into its center, within half a second.
- A skill with a `wait` goes on afterwards, also in the next phase or after
  the boss has fallen. Ask again after the `wait`:
  `stopIf(not(boss.alive()))`.
- The boss moves and attacks like any mob of its type. Lead it with
  [`setTargetOf` and `moveTo`](mob-control.md), and mind that it does not
  attack while a `lookAt` lasts.

## Health and damage

An entity can have 1024 health at most. With more, the entity has 1024
and every damage is scaled down to match. `healthOf(boss.entity())` is the
health of the entity, so use `healthRatio()`.

- `damageAmount()` and `setDamage()` in your own `onDamage` are in full
  size, because the boss scales at the priority `"highest"`. Use a lower
  one; `"monitor"` sees the scaled damage. They count hearts, so 5 of them take 10 of its `health`.
- As with every mob, a hit within half a second of another counts only for
  what it has more. `setNoDamageTicks` does not shorten that for a boss
  with more than 1024 health.
- Armor takes the scaled damage and is worth a little more against it. An
  iron golem has none, a zombie some.
- `/kill` ends a fight whatever the health. The void does not: a boss that
  falls is put back into the center of the arena.

## Reward

`share` is the share of the boss's health that the player took: 0.25 is
a quarter. What counts is the health the boss really lost, so armor, a
cancelled event or a last hit harder than needed do not distort it.

- `defeated` runs for every player who is online and has at least
  `minShare`, wherever they are. Whoever has left the server gets nothing.
- What a player has no room for falls at their feet, in stacks of 64 at
  most, and nobody else's reward changes. Unlike a quest, which waits with
  its reward, a fight cannot pay later. This goes for every `give` and
  `giveItem` in `defeated`, also inside `when`, but not for a `give` in a
  function that it calls. A player who is dead at that moment has the items
  after the respawn.
- Arrows and other projectiles count for the player who shot them. Damage
  by pets, lava or commands counts for nobody, so the shares may add up to
  less than 1. When the boss was healed, they may add up to more.
- The boss drops what its type drops, too.

## How a fight ends

| What happens                               | The fight                 |
| ------------------------------------------ | ------------------------- |
| the boss is killed, by whatever            | ends, and `defeated` runs |
| `dismiss()`                                | ends without a reward     |
| everybody leaves and the chunk is unloaded | ends without a reward     |
| the scripts are reloaded                   | ends without a reward     |
| the server stops or crashes                | ends without a reward     |

Nothing of a fight is saved, and no boss or boss bar is left behind. When
the chunk stays loaded, the boss stays as well, with the damage it has. If
a reload takes the boss out of the scripts in the middle of a fight, its
bar stays on the screens until the players join again.

## Not covered

Several fights with the same boss at once, parties, and saving a fight.
