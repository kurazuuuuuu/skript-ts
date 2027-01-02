# Any block that changes, crafters and campfires

Part of the [supported subset](../reference.md). Japanese version:
[block-watch.ja.md](block-watch.ja.md)

`onBlockChange` is one event for everything that changes a block, so that one
handler protects a place. **Engine-only**, like the rest of this page: Skript
has no such event, and a script that uses it is deployed as IR only. Under the
real Skript use the [single events](block-changes.md).

| TypeScript                                    | Runs                              | `eventBlock()`            |
| --------------------------------------------- | --------------------------------- | ------------------------- |
| `onBlockChange(body, { cause?, priority? }?)` | once for each block that changes  | the block, before it does |
| `onCrafterCraft(body, { priority? }?)`        | when a crafter is about to craft  | the crafter               |
| `onCampfireCook(body, { priority? }?)`        | when food on a campfire is cooked | the campfire              |

```ts
// Nobody and nothing changes the plot.
onBlockChange([when(inPlot(eventBlock()), cancelEvent())]);

// Machines may work there, blasts and fire may not.
onBlockChange([when(inPlot(eventBlock()), cancelEvent())], { cause: ["explosion", "fire"] });
```

## Causes

`cause` takes one cause or a list; without it the handler runs for all.
`changeCause()` is the cause as a text, `changeSource()` the block it comes
from. All values that a cause does not have are no value.

| Cause         | What changes the block                                                                                                                                                                                                                                                                             | Who, what and from where                                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `"break"`     | a player breaks it                                                                                                                                                                                                                                                                                 | `player()`                                                                                                                                                               |
| `"place"`     | a player has placed it                                                                                                                                                                                                                                                                             | `player()`                                                                                                                                                               |
| `"bucket"`    | a player fills or empties a bucket                                                                                                                                                                                                                                                                 | `player()`                                                                                                                                                               |
| `"trample"`   | somebody jumps on farmland                                                                                                                                                                                                                                                                         | `eventEntity()`, `player()` if it is one                                                                                                                                 |
| `"piston"`    | a piston moves it, or moves a block or its head there; on a retract the head's own cell counts too — a plain piston pulling nothing still announces it and can be stopped (a sticky piston pulling nothing fires no retract event on Paper 1.21.11; on 26.x, measured on 26.4.1, it announces too) | `changeSource()`: the piston (the moving piston on a retract that pulls a block, the piston itself otherwise; an empty sticky retract on 26.x reports the moving piston) |
| `"explosion"` | TNT, a creeper, a bed, … destroys it                                                                                                                                                                                                                                                               | `eventEntity()`, `player()` who lit the TNT, `changeSource()` for beds and respawn anchors                                                                               |
| `"flow"`      | a liquid (or a dragon egg) goes there                                                                                                                                                                                                                                                              | `changeSource()`: where it comes from                                                                                                                                    |
| `"fire"`      | fire starts there, or burns it down                                                                                                                                                                                                                                                                | `player()`, `eventEntity()`, `changeSource()`: what lit it                                                                                                               |
| `"dispenser"` | a dispenser uses a bucket, a lighter, a shulker box, … on it                                                                                                                                                                                                                                       | `changeSource()`: the dispenser                                                                                                                                          |
| `"growth"`    | a tree or a big mushroom grows there, or bone meal makes something grow                                                                                                                                                                                                                            | `player()` with the bone meal, `changeSource()`: the block it grows from (the sapling, or the block bone meal was used on)                                               |
| `"entity"`    | an enderman, falling sand, a sheep, a player's axe or shovel, …                                                                                                                                                                                                                                    | `eventEntity()`, `player()` if it is one                                                                                                                                 |

## What a cancel does

- **Explosions and growth** go on without the block. The rest of the crater,
  or of the tree, is as it would be.
- **Everything else** is stopped as a whole. A piston that would push one
  block over the border does not move at all, and a bed with its head in the
  plot is not placed.

The handlers run for each block until one is cancelled, so a piston that is
stopped by its first block does not report the others.

## Details

- `eventBlock()` still has its old type, but for `"place"`: the server tells
  about that one when the new block is there, and takes it back after a cancel.
- One act can come under two causes. A lighter is `"fire"` and then `"place"`,
  an axe or a shovel that changes a block `"entity"` and then `"place"`, a
  lighter in a dispenser `"dispenser"` and then `"fire"`. A hoe is only
  `"place"` on Paper 1.21.11; on 26.x (measured on 26.4.1) it is
  `"entity"` and then `"place"`, like an axe or a shovel. After a cancel
  the second one does not come. Milking a cow is
  not a `"bucket"` change here (the core `onBucketFill` still reports it),
  and a dispenser item that finds nothing to use on the block in front (a
  bottle with no liquid ahead, shears with nothing to shear) still announces
  once, though nothing changes.
- Handlers of the single events (`onBlockBreak`, `onExplode`, …) run before
  `onBlockChange`, whatever their priority. What they stopped does not come
  here. `priority` puts the `onBlockChange` handlers in order.
- The block of a bed or respawn anchor that explodes is gone already:
  `changeSource()` is the air in its place.
- Sand comes twice, where it starts to fall and where it lands.
- **Not covered:** what a script or a command changes; TNT that is lit (its
  explosion is); crops, vines and leaves
  that grow or decay on their own, ice and snow; doors, levers and chests that
  are used (`onRightClick`); item frames, paintings and armor stands, which are
  entities ([Block changes](block-changes.md)); water a sponge absorbs; a
  portal forming; blocks formed by entities themselves (frost-walker ice, a
  snow golem's snow); blocks that solidify from liquids (obsidian or
  cobblestone where water meets lava, concrete powder hardening); the far
  half of a bed or door broken from its other half (the server reports a
  break for the half that was broken); cauldron levels changing, signs
  being edited, blocks spreading (grass, sculk), flower pots, cake being
  eaten, and berry bushes being picked.
- `onCrafterCraft`: `eventItem()` is what will be made. A cancel keeps the
  ingredients, and the crafter tries again at the next redstone signal.
- `onCampfireCook`: `eventItem()` is the cooked food. A cancel leaves the raw
  food on the fire, and the event comes again **every tick** from then on.
  For furnaces there is `onSmelt`, for brewing stands `onBrew`.

## Cost

The engine looks only for the causes that some handler names. Liquids and
fire report many events, and `onBlockChange` without `cause` runs for every
one of them in the loaded world. So name the causes you need, or begin with
the cheapest condition.

`examples/blockwatch.ts` protects a plot with one handler, and the suite
`blockwatch` tests it.
