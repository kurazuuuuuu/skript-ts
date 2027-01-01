### Fixed: items that lost their value or changed their amount (engine)

Measured against Skript 2.17.1 with the new [comparison tool](/docs/parity.md):

- `withName(item, name)` gave no item at all when the name had no value; the item now stays as it is.
- `withAmount` and `setItemAmount` rounded a fraction up; `2.9` is now `2`.
- `droppedItemEntity()` had no value in `onDrop`.
- `customModelDataOf(item("stone"))` had no value instead of `0`, and `amountOf` of an empty list none instead of `0`.
- `hasItem(player, item("air"))` was true, and so was `canHoldItem` for a player's own crafting grid.

What stays different is in [the reference](/docs/reference/value-conversions.md).
