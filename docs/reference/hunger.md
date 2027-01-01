# Regained health, food and exhaustion

Part of the [supported subset](../reference.md). Japanese: [hunger.ja.md](hunger.ja.md)

Scripts that keep their own costs for healing and eating: when health comes
back and why, how the food level is about to change, and how tired a player
already is. **Engine-only**: a script using any of these has no `.sk` form.

Units: health in hearts; food level and `nutritionOf` in drumsticks
(1 drumstick = 2 points, full is 10); exhaustion in the server's count
(0 to 40).

| TypeScript                     | What it does                                                      |
| ------------------------------ | ----------------------------------------------------------------- |
| `onRegain(body)`               | a player is about to get health back                              |
| `regainAmount()`               | in `onRegain`: how much, in hearts                                |
| `regainReason()`               | in `onRegain`: why, as text (below)                               |
| `setRegainAmount(hearts)`      | in `onRegain`: get this much back instead                         |
| `onFoodChange(body)`           | a player's food level is about to go up or down                   |
| `foodChange()`                 | in `onFoodChange`: the change, in drumsticks                      |
| `eatingFood()`                 | in `onFoodChange`: a condition; true when eating caused it        |
| `onExhaust(body, options)`     | something makes a player hungry                                   |
| `exhaustionOf(player)`         | how tired the player is (0 to 40, as the server counts)           |
| `setExhaustion(player, value)` | set that count (clamped to 0 to 40)                               |
| `nutritionOf(item)`            | how much an item fills, in drumsticks; no value if it is not food |

The sample (`examples/hunger.ts`) and the behavior suite of the same name
check all of it on a real server.

## Regained health

`onRegain` runs for every way a player gets health back naturally, by being
full, or by an effect. Inside it:

- **`regainAmount()`** is in hearts, like `healthOf()`.
- **`regainReason()`** is lowercase text with spaces: `"satiated"` (from being
  full), `"regen"` (on peaceful), `"eating"`, `"magic"` (instant health),
  `"magic regen"` (regeneration), `"ender crystal"`, `"wither"`,
  `"wither spawn"` and `"custom"`.
- **`setRegainAmount(n)`** changes what comes back; a negative number counts
  as 0, and a non-number leaves it. `cancelEvent()` keeps the health as it is
  (the exhaustion healing costs still happens).

## Food level changes

`onFoodChange` runs before the food level moves, however it moves: eating,
getting hungry, or an effect.

- **`foodChange()`** is the change in drumsticks, negative when it goes
  down. What does not fit into ten drumsticks is not in it: eating bread at
  7.5 drumsticks fills 2.5, so `foodChange()` reads 2.5 there and 0.5 at
  9.5 (the level stops at ten drumsticks, 20 points).
- **`eatingFood()`** is true when eating caused the change, whether from an
  item in hand or from a cake — a candle cake (plain or coloured) included,
  from its first bite: that bite drops the candle, turns the block into a
  cake and already raises the food level (by one drumstick), like the bites
  after it. It is false for hunger and for effects.
- **`eventItem()`** is the food when an item is eaten; a cake has no item
  here, and neither do the other changes.
- `cancelEvent()` keeps both the food level and the saturation. The food is
  still gone.

## Exhaustion

Every so often the server adds to a player's exhaustion: 4 points take one
point of saturation, and with none left, one point of food. `onExhaust`
runs for each addition, and cancelling it keeps the count down.

```ts
onExhaust((ctx) => [when(equals(mode(ctx.player()), "own"), cancelEvent())], {
  reason: "regen",
});
```

Walking and sprinting fire it all the time, so name the reasons you need:
`"attack"`, `"block mined"`, `"crouch"`, `"damaged"`, `"enchantment
effect"`, `"hunger effect"`, `"jump"`, `"jump sprint"`, `"regen"`,
`"sprint"`, `"swim"`, `"unknown"`, `"walk"`, `"walk on water"` and `"walk
underwater"`. One reason or several can be named; an unknown one is refused
when the script is built.

- **`exhaustionOf(player)`** reads the count as the server keeps it.
- **`setExhaustion(player, n)`** sets it between 0 and 40, clamped; a value
  past 4 already costs saturation or food next time the server counts.
- **`nutritionOf(item)`** is the food component's nutrition in drumsticks,
  so a custom food component counts as written. There is no value for what
  is not food: test with `isSet(nutritionOf(...))`.

## What a player is doing

Conditions for things a script may want to forbid while a player rests.
Each takes any entity. Only a living entity can glide, so `isGliding`
reads false for anything else; `isInWater` and `isRiding` take any entity
at all. All engine-only.

| TypeScript          | True when                                             |
| ------------------- | ----------------------------------------------------- |
| `isGliding(entity)` | gliding with an elytra                                |
| `isInWater(entity)` | in water, if only with its feet                       |
| `isRiding(entity)`  | riding another one (a horse, a boat, a minecart, ...) |
