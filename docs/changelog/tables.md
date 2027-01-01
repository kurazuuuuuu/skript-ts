### Added: tables

`table(name, entries)` (feedback #8) defines a build-time read-only table — `const price = table("price", { bread: 5, apple: 3 })`, then `price.get(id)` or `price.get(id, 0)`. The entries are stored once (an `on load` fill of memory variables under Skript, one map in the engine) however often they are read, instead of a `when` chain per lookup. Keys follow Skript's variable-index rules (case-insensitive, numeric texts unified), and keys differing only by case are a build error. See [the reference](/docs/reference/tables.md).
