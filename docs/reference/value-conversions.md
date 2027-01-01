# Entities, blocks and players as other values

Part of the [supported subset](../reference.md).

Skript turns a value into the kind an expression needs. All of this was
measured on the real Skript 2.17.1, and the engine does the same.

**Where a location is expected**, an entity means where it is, a block
its center, and an offline player where they left (no value if the
server never saw them). This holds for `xOf` / `yOf` / `zOf`,
`locationOf`, `worldOf`, `blockAt`, `setBlockAt`, `offsetLocation`,
`relativeBlock`, the destination of `teleport`, `spawnEntity`,
`dropItem` and `playSound`. Without a place, a write does nothing;
`lastSpawnedEntity()` then has no value.

**Where an inventory is expected**, a player, an entity that has one (a
villager, a minecart with a chest, a horse) and a block that has one (a
chest, a barrel) mean theirs. Both halves of a double chest are one
inventory.

- `slotItem`, `setSlot`, `addToSlot`, `itemCountIn`, `hasItem` and
  `canHoldItem` work with all of them, and `openInventory` with those
  that have a screen (a villager's own inventory has none).
- `addToInventory`, `removeItem`, `removeAllItems` and
  `removeFromInventory` only work with an inventory value or a player.
  Skript does nothing for an entity or a single chest there, so the
  types do not accept them; use `setSlot`. Of a double chest Skript
  changes only the half you did not name; the engine changes nothing.
- A player who left has no inventory. `itemCountIn` is `0` whenever
  there is no inventory or no item, and never without a value.

**Names, UUIDs and hands**

| Target                    | `nameOf`     | `customNameOf` | `uuidOf` |
| ------------------------- | ------------ | -------------- | -------- |
| player                    | account name | display name   | theirs   |
| entity with a custom name | that name    | that name      | its own  |
| entity without one        | see below    | no value       | its own  |
| item with a name          | that name    | that name      | no value |
| world                     | its name     | no value       | its own  |

- **`nameOf` an entity without a custom name** is `Cow` in the engine.
  In Skript it is a value that reads `Cow` only when it is sent alone;
  inside `fmt()` it prints `<lang:entity.minecraft.cow>`, and it does
  not equal `"Cow"`. To tell kinds apart, use `typeOf`. In the same way,
  the name of the crafting grid that a player sees with nothing open
  prints `<lang:container.crafting>` in Skript, for `customNameOf`, too.
  In the engine its `nameOf` is `Crafting`, and it has no custom name.
- `toolOf` and `offHandToolOf` work with every living entity.
- `amountOf` a block, or an item without an amount, is `1`.
  For an air block Skript says `0` or `1`, which changes with the server
  start; the engine always says `1`. A text has no amount in Skript;
  in the engine one that names an item, like `"stone"`, says `1`.
- `isOp` also works for an offline player.

**An offline player that is connected** (an `offlinePlayer` argument) is
the connected player once it is in a variable, a list or a function
parameter: health, items and messages work. Offline, those have no
value.

**What stays different.** An item written by its name (`item("dirt")`),
a game mode, a weather and a clock time are texts in the engine:

- `upperCase`, `textLength`, `splitText`, `joinText`, `startsWith`, `+`
  and the other text expressions take them, and so do the title and the
  key of a boss bar; they equal and contain their own text. In
  Skript they are no texts: the result has no value (or is false), and
  `item("dirt")` is not `"dirt"`.
- A text that names an item, such as `"dirt"` from a player's command,
  works in the engine where an item is expected. In Skript it does
  nothing there.
- An entity, a block or an item equals the text of its type, such as `"cow"`. In
  Skript it does not; compare with `item("stone")`, or compare
  `fmt(typeOf(entity))`.

The types accept neither, but a value read from a variable can be
anything. Two more differences are about items that are none:

- `withAmount(item("dirt"), 0)`, or any amount below 1, prints
  `0 dirts` in Skript and `0 airs` in the engine. The other way round,
  `withAmount(item("air"), 3)` prints `3 airs` in Skript and `air` in
  the engine. An infinite amount of a block is `0 airs` in Skript, and
  the largest whole number in the engine.
- `hasItem` with air is false. With an empty hand kept in a variable it
  is true in Skript, but false with `toolOf(player())` written into it.

`examples/conversions.ts` and its behavior suite cover this in both
runtimes.
