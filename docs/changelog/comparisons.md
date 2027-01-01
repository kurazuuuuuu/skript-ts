### Fixed: comparisons follow Skript (engine)

Measured against Skript 2.17.1:

- `greaterThan` and the other orderings were always false with a list. They now hold when they hold for every entry, and `equals` with a list does so, too.
- `greaterOrEqual` and `lessOrEqual` are true for two equal texts, items or other values.
- A connected player equals their name, an entity or a block the location where it is, and a block one plain item of its kind.
- An item on the right must be matched in full: `item("stone")` no longer equals 5 stones or a named stone written after it. In the same way, a list of items `contains` only the amount and the name that are in it. To ask whether somebody has an item, use `hasItem`.
- `contains` works for the items of a player or a chest, and with several values to look for.

See [the reference](/docs/reference/conditions.md).
