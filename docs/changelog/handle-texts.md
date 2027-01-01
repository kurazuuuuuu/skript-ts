### Fixed: boss bars and inventories as texts follow Skript (engine)

Measured against Skript 2.17.1:

- A boss bar reads `boss bar titled 'Hello'`, with its key where it has one, instead of `boss bar`. `nameOf(bar)` is its title.
- A boss bar whose title is missing or no text is not made. The engine made one without a title, or with `<none>` as its title. A key has to be a text, too.
- An inventory says whose it is: `inventory of Alex`, or `inventory of 'chest' at 0.5, 64.5, 0.5 in world 'world'`. It read as its type, such as `chest inventory`.
- `nameOf` of an inventory that nobody looks at has no value.
- `typeOf` of some open inventories has Skript's name, such as `crafting table inventory` for a player who has nothing open.

See [boss bars](/docs/reference/titles-and-boss-bars.md) and [inventories](/docs/reference/items.md).
