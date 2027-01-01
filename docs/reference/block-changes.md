# Block changes without digging or building

Part of the [supported subset](../reference.md). Japanese version:
[block-changes.ja.md](block-changes.ja.md)

`onBlockBreak` and `onBlockPlace` are about hands. These events are about
everything else that changes a place, so that a script can protect one:
buckets, pistons, explosions, liquids, fire, feet, brewing stands and item
frames. All of them run under both runtimes and can be cancelled. Under the
engine alone, [`onBlockChange`](block-watch.md) is one event for all changes.

| TypeScript                  | Skript                        | `eventBlock()`      | Other values                                                   |
| --------------------------- | ----------------------------- | ------------------- | -------------------------------------------------------------- |
| `onBucketFill(body)`        | `on bucket fill`              | what is scooped up  | `player()`                                                     |
| `onBucketEmpty(body)`       | `on bucket empty`             | the poured liquid   | `player()`                                                     |
| `onPistonExtend(body)`      | `on piston extend`            | the piston          | `movedBlocks()`                                                |
| `onPistonRetract(body)`     | `on piston retract`           | the piston          | `movedBlocks()`                                                |
| `onExplode(body)`           | `on explode`                  | —                   | `eventEntity()`, `eventLocation()`, `explodedBlocks()`         |
| `onBlockFlow(body)`         | `on block flow`               | where it comes from | `futureBlock()`                                                |
| `onBlockIgnite(body)`       | `on block ignition`           | where fire starts   | `player()` if a player lit it                                  |
| `onBlockBurn(body)`         | `on block burn`               | what burns down     | —                                                              |
| `onPressurePlate(body)`     | `on step on pressure plate`   | the plate           | `player()`                                                     |
| `onTripwire(body)`          | `on tripwire`                 | the tripwire        | `player()`                                                     |
| `onEntityChangeBlock(body)` | `on entity change block`      | the block, before   | `eventEntity()`, `player()` if it is one                       |
| `onBrew(body)`              | `on brewing complete`         | the brewing stand   | `brewingResults()`                                             |
| `onHangingBreak(body)`      | `on break of item frame or …` | —                   | `hangingEntity()`, `hangingRemover()`, `player()` if it is one |

Every builder takes `{ priority }` as its second argument. The lists are for
`loopList()`, with `loopValue()` as the block or item. (Skript has no
`loopIndex()` for them.)

```ts
// Explosions leave the spawn alone and destroy the rest.
onExplode([loopList(explodedBlocks(), [when(isSpawn(loopValue()), spareBlock(loopValue()))])]);

// Nobody tramples farmland, neither players nor animals.
onEntityChangeBlock([when(equals(typeOf(eventBlock()), "farmland"), cancelEvent())]);
```

## Details

Probed against the real Skript 2.17.1, next to the server's own events.

- **Buckets.** When a bucket is emptied, `eventBlock()` is the block beside
  the clicked face and has the type of the liquid already (`water`,
  `lava`). That is also so when the liquid goes into the clicked block
  itself, a cauldron or a slab. The liquid is poured after the handlers: a
  `setBlockAt(eventBlock(), …)` in one is washed away, unless you also cancel
  or `wait()` a tick first. This block stays the liquid, whatever is there
  later: read `blockAt(locationOf(eventBlock()))` for that. Powder snow is scooped up as here, but put
  down as a block: `onBlockPlace`. Milking a cow is filling a bucket, too:
  `eventBlock()` and `eventItem()` are the air where the cow stands.
- **Pistons.** The blocks of `movedBlocks()` are still where they were; an
  empty list is a piston that moves nothing. A cancel stops the whole
  piston. A redstone clock tries again every time.
- **Explosions.** `onExplode` is about entities: TNT, creepers, fireballs,
  the wither. Beds and respawn anchors that explode do not run it.
  `spareBlock(block)` leaves one block, or the blocks of a list, standing
  (blocks, not locations); a cancel leaves all of them, while the entity is gone in either case. Item frames and paintings
  in the blast come through `onHangingBreak`.
- **Liquids.** A flow runs the handlers for **every block** it goes to.
  `futureBlock()` is that block, before the liquid is there. A dragon egg
  that jumps away is a flow, too.
- **Fire.** `onBlockIgnite` runs before the fire is there, for a lighter,
  spreading fire, lava and lightning. `onBlockBurn` is the end of a block.
  Stopping both keeps a wooden house whole.
- **Feet.** A cancelled plate is not pressed, and the handlers run again
  and again while the player stands on it. Only players count: animals
  and dropped items press plates without an event here. The server reports
  a tripwire only when it hangs between two hooks.
- **Trampling** is an `onEntityChangeBlock` with the farmland as
  `eventBlock()`; cancelling it keeps the crop as well. Endermen, falling
  sand, sheep that eat grass and others come here, too.
- **Brewing.** `brewingResults()` always has three entries, with air for an
  empty bottle slot. After a cancel the ingredient and the bottles stay as
  they were.
- **Item frames and paintings.** `hangingRemover()` is the player, arrow or
  TNT that did it, and has no value when the block behind was taken away.
  Hitting a frame that holds an item only drops the item: that is
  `onDamage(body, { victim: "item frame" })`. Putting an item in and turning
  it is `onRightClick(body, { entity: "item frame" })`.
- **Armor stands** need no event of their own: `onDamage` with
  `victim: "armor stand"` for hits, and `onRightClick` with
  `entity: "armor stand"` for what they wear.

## `onBlockBreak` and `onBlockPlace` see some of this

To Skript, filling a bucket is also breaking a block, and emptying one is
placing it; the same goes for item frames, paintings and the knots of leads.
So `onBlockBreak` and `onBlockPlace` run for them as well, in both runtimes:

- For a bucket, `eventBlock()` is as above. `eventItem()` has no value, but
  for a block that was scooped out of (a slab under water).
  `onBlockBreak(body, { block: "water" })` matches, but
  `onBlockPlace(body, { block: "water" })` never does.
- For a frame, painting or knot, `eventBlock()` and `eventItem()` have **no
  value**, and `player()` has none either unless a player did it. A `block`
  filter takes the name of the frame or painting: `{ block: "item frame" }`,
  `"glow item frame"`, `"painting"`. No name matches a knot. `eventEntity()` is who put it up or
  broke it, the same as `hangingRemover()`.

Both belong to one event: a cancel in `onBucketFill` keeps the later
priority slots of `onBlockBreak` from running, but not the same slot (see
[Event cancellation state and handler priority](events.md#event-cancellation-state-and-handler-priority)).

## Cost

Liquids and fire report many events. A program without a handler for them
does no work beyond noticing that. A handler of `onBlockFlow` runs for every
step of every liquid in the loaded world, so begin it with the cheapest
condition.

`examples/blockchanges.ts` protects a plot from all of this, and the suite
`blockchanges` tests it under both runtimes.
