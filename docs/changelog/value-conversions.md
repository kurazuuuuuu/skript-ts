### Fixed: entities, blocks and offline players where another value is expected (engine)

The engine now converts values as Skript does. An entity, a block or an offline player works where a location is expected: `teleport` to an entity, `setBlockAt`, `blockAt`, `xOf` and so on used to do nothing or give no value. Entities and blocks with an inventory work with `slotItem`, `setSlot`, `itemCountIn` and `openInventory`. `toolOf` works for every living entity, and `nameOf` and `uuidOf` for entities and worlds. A potion effect from `applyPotion` is no longer ambient. The types accept the same values. See [the reference](/docs/reference/value-conversions.md).

New: `clearCustomName(entity)` takes the name of an entity away, in both runtimes.

`relativeBlock(target, "front")` and `"behind"` follow where an entity, a location or a block such as a chest looks; they always went south and north before.

Two things behave differently in the engine now, as they always did in Skript:

- `setCustomName` also shows the name, and `setCustomName(entity, "")` sets an empty name instead of removing it. **To remove a name, use `clearCustomName(entity)`.** To hide a name, call `setCustomNameVisible(entity, false)` after setting it.
- `itemCountIn` gives `0` instead of no value when the target has no inventory or the item has no value. An `isSet` check on the count is now always true; check the target instead.

In an extension, `call.location(...)` converts the same way: a block used to mean its corner there, and an offline player nothing.
