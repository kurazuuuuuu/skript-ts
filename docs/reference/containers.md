# Inside chests and bags

Part of the [supported subset](../reference.md). Japanese version:
[containers.ja.md](containers.ja.md)

What is in an ender chest, a bundle or a shulker box in the hand, and the
items of any inventory as a list.

| TypeScript                     | Skript                   | Runtime |
| ------------------------------ | ------------------------ | ------- |
| `enderChestOf(player)`         | `<player>'s ender chest` | both    |
| `itemsIn(inventory)`           | `items in <inventory>`   | both    |
| `contentsOf(item)`             | —                        | engine  |
| `withContents(item, contents)` | —                        | engine  |

```ts
// Diamonds that a player carries, bags included (engine-only).
set(total, itemCountIn(player(), item("diamond"))),
loopList(itemsIn(player()), [
  add(total, itemCountIn(contentsOf(loopValue()), item("diamond"))),
]),
```

## Both runtimes

Probed against the real Skript 2.17.1.

- **`enderChestOf(player)`** is an inventory of 27 slots like any other: count
  in it, read and set its slots, add and remove items, or show it with
  `openInventory()`. Nobody needs to have it open. It can be read after the
  player has left, but it does not change what is saved then.
- **`itemsIn(inventory)`** is for `loopList()`. It has the items slot by slot,
  without the empty slots; of a player it has the armor and the off hand, too.
  The loop goes from slot to slot, and `loopValue()` is what is in the slot at
  the moment: a slot that the body fills further on is visited, one that it
  empties is not, and after `setSlot()` on the current slot `loopValue()` is the
  new item. Keep a copy with `set(variable, loopValue())` where that matters.
  There is no `loopIndex()`: the builder throws. Where the slot matters,
  loop with `loopRange()` and `slotItem()`.

## Inside an item (engine-only)

Skript 2.17.1 finds a shulker box in hand as `inventory of <item>`, but has
nothing for a bundle. A script that misses the bundles is worse than none, so
these are for the engine alone.

- **`contentsOf(item)`** is what is inside a bundle, a shulker box, or a chest
  or barrel that was picked up with its contents. Nothing inside — an empty
  bundle, or any other item — is **no value**, as with an empty `itemsIn()`,
  so no comparison over it can pass. It works in `loopList()`,
  `itemCountIn()` and `hasItem()`.
- It goes **one step deep**: a bundle in a shulker box is an item of the box,
  and `contentsOf(loopValue())` is what is in that.
- **`withContents(item, contents)`** is a new item with these items inside, and
  everything else as it was. `contents` is an array of items, a list variable,
  or one of the lists above. An item in a slot does not change on its own; put
  the new one there:

  ```ts
  setSlot(player(), 0, withContents(slotItem(player(), 0), [])); // empty the bag
  giveItem(player(), withContents(item("shulker box"), [withAmount(item("diamond"), 5)]));
  ```

- The items fill the slots from the first on. A box has 27 slots, and what is
  more is left out; a bundle takes everything, also more than a player could
  put in. An item that cannot hold anything stays as it is.
  The game keeps players from putting a shulker box into another one; this does
  not.
- `itemCountIn()` and `hasItem()` find nothing in a **list variable** of items,
  in both runtimes: loop over it.

`examples/enderchest.ts` (both runtimes) and `examples/bags.ts` (engine) show
all of this, and the suites of the same names test it.
