### Fixed: the type names of entities in the engine

`typeOf(entity)`, and an entity as text, now use Skript's own name for the 18 kinds that differed: `TNT` instead of `tnt`, `minecart` for a minecart with a chest, `llama` for a trader llama, `zombie pigmans` for a zombified piglin and so on. **If you compare such a text on the engine, use the new name**; [the reference](/docs/reference/entity-types.md) lists them all. Event filters match both names, and `spawnEntity` also takes Skript's.

New: the build warns about `item("zombie")` and other entity types in `item()`, because in a command and in some events such a comparison is never true. A few of them, like `item("cow")`, used to fail the build as a typo of an item.
