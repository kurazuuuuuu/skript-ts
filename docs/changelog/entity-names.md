### Fixed: names of entity types in `item()`

- In the engine, `item("zombie horse")` kept in a variable or a list did not equal the type of a zombie horse. It does now, as in Skript, and so does `item("zombified piglin")`.
- `item("cow")` where an item is needed, such as in `setBlockAt`, passed the build with a warning about comparisons. It fails again, like any misspelt item name.

See [the names of entity types](/docs/reference/entity-types.md).
