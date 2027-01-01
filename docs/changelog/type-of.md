### Fixed: `typeOf` of what has no type (engine)

- `typeOf` of a number, a text, a location, a world, a boss bar and the like gave a name such as `number`. Skript has no value there, and now neither has the engine.
- `typeOf(item("dirt"))` was `text` and is now `dirt`.
- `canHoldItem(inventory, item("air"))` was false for a full inventory. Air always fits.

See [typeOf](/docs/reference/events.md).
