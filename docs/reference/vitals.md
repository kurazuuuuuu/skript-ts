# Health and stamina of your own

Part of the [supported subset](../reference.md). Japanese version:
[vitals.ja.md](vitals.ja.md)

What a script needs that keeps a player's health or stamina in variables of
its own: what a hit really takes, sprinting, a speed that lasts for a while,
and the experience bar as a display. **Engine-only**: a script that uses any
of it has no `.sk` form.

| TypeScript                                                  | What it does                                                        |
| ----------------------------------------------------------- | ------------------------------------------------------------------- |
| `finalDamage()`                                             | in `onDamage`: what the hit takes, in hearts                        |
| `setFinalDamage(hearts)`                                    | in `onDamage`: the hit takes exactly this                           |
| `onToggleSprint(body)`                                      | a player starts or stops sprinting                                  |
| `sprintStarts()`                                            | in `onToggleSprint`: condition, true at the start, false at the end |
| `isSprinting(player)`                                       | condition                                                           |
| `setAttributeModifier(entity, attribute, name, op, amount)` | changes an attribute, and is never saved                            |
| `removeAttributeModifier(entity, attribute, name)`          | takes the change away                                               |
| `totalAttributeOf(entity, attribute)`                       | the value with everything that changes it                           |
| `showExperience(player, progress, level)`                   | the experience bar shows this                                       |
| `showRealExperience(player)`                                | the experience bar shows the real experience again                  |

`examples/vitals.ts` has all of it, and the behavior suite of the same name
checks it on a real server.

## The damage that counts

Forty hearts in a variable, with the ten on the screen standing for them:

```ts
onDamage(
  (ctx) => [
    set(healthLeft(ctx.victim()), minus(healthLeft(ctx.victim()), ctx.finalDamage())),
    setFinalDamage(dividedBy(ctx.finalDamage(), 4)),
  ],
  { victim: "player", priority: "highest" },
);
```

- **`finalDamage()`** is what is left of `damageAmount()` after armor,
  enchantments, effects and absorption, in hearts like all health: 40 points
  from a zombie's attack read `20`, and `18.72` on a diamond chestplate.
- **`setFinalDamage(n)`** only changes what the health loses. Armor wears and
  absorption hearts are used up as without it, because both go by the damage
  before. `finalDamage()` reads `n` from then on, `damageAmount()` what it did.
- **It is applied after every handler.** Whatever a `setDamage()` or another
  plugin does to the damage later, the hit takes `n`. The last
  `setFinalDamage()` counts. Nothing happens when the event is cancelled.
- **Give the handler `priority: "highest"`** when it reads `finalDamage()`.
  Without a priority it may run before another handler that changes the damage,
  and then reads the old value.
- **0 takes nothing**, and the hit still lands: armor wears. For no hit at all
  use `cancelEvent()`. A negative number is 0. Without a number (a variable
  that is not set) nothing changes.
- **All the health there is, or more, kills**, however small the hit was, and a
  totem of undying saves the player as usual. The other way round, a smaller
  number lets a player live through any hit, `/kill` included: let `damageCause()`
  `"kill"` and `"void"` through if they should stay deadly.

## Sprinting

`onToggleSprint()` runs at the start and at the end; `sprintStarts()` tells
which. The server has not changed the state yet, so `isSprinting()` still has
the old one there.

```ts
onToggleSprint((ctx) => [
  ifElse(
    ctx.sprintStarts(),
    [setAttributeModifier(ctx.player(), "movement speed", "dash", "multiply", 1.3)],
    [removeAttributeModifier(ctx.player(), "movement speed", "dash")],
  ),
]);
```

`cancelEvent()` keeps the state the server had. The client is not told: on
the player's own screen they go on sprinting. A player who leaves while sprinting
does not stop first; clean up in `onQuit` as well.

## Modifiers of an attribute

`setAttribute()` writes the base value, which is saved with the entity and has
to be put back by the script. A modifier changes the value for a while and
leaves the base alone. The attributes are those of
[`attributeOf`](entities.md), in the same units: `"max health"` is in points,
two for a heart.

| Operation     | The amount                                                                            |
| ------------- | ------------------------------------------------------------------------------------- |
| `"add"`       | is added to the base value                                                            |
| `"add share"` | is a share of the base value and the additions; `0.3` is 30 % more, and shares add up |
| `"multiply"`  | is a factor for all of that; `1.3` is 30 % more, and factors multiply                 |

So the total is (base + additions) × (1 + shares) × factors, in whatever order
they were set. Minecraft writes the last kind as `0.3`; here it is the factor.

- **The name** is yours to choose: `a-z`, `0-9`, `_`, `.`, `/` and `-`. The same
  name on the same attribute replaces the modifier, also one with another
  operation; different names add up. All scripts share the names.
- **It is never saved.** It is gone when a player leaves, when the chunk of a mob
  is unloaded, and when the server stops, also by a crash. Set it again in
  `onJoin` if it should last. A player who dies and respawns keeps it, and a
  reload of the scripts leaves it: remove it yourself when it should end there.
- **`totalAttributeOf()`** is the value in effect, with equipment, potions and
  the game's own bonus for sprinting. It has no value for an entity without
  the attribute, and setting a modifier there does nothing.

## The experience bar

`showExperience(player, progress, level)` sends the player a bar that is filled
from 0 to 1, and a whole number above it. Their real experience stays: `levelOf()`
and `experienceOf()` do not change, and nothing is saved.

- **The real experience comes back to the screen when it changes**, for
  example when the player picks up an orb, and after a respawn. Call `showExperience()` again
  then. A stamina bar that is sent a few times a second does so anyway.
- A progress outside 0 to 1 is cut off there, a negative number is 0.
- `showRealExperience(player)` puts the real one back.
