### Fixed: worldless locations stop at the places that write (engine)

A location whose world has no value — an unset variable, or a name with no such world — now behaves the same in both runtimes (probed on Skript 2.17.1):

- `paint` with a worldless corner or center does nothing, as it did before worldless locations existed, instead of borrowing the other corner's world. The same goes for a trail's target and a mob's move destination.
- A worldless location is no value to a plugin call, and printing one drops the `in '<world>'` part in both runtimes.
- A worldless location kept in a variable survives a restart worldless, instead of vanishing.
- Teleporting to one goes nowhere, an actor is not summoned to one (with the usual warning), and a worldless border center changes nothing.

And the item side, also probed: an item with no item form (`wall torch`, `potted allium`) written to a slot or the equipment clears it in both runtimes, written to the engine-only cursor clears it too, and giving one hands over nothing — with no warning either way, so only ever write an item you mean to keep. (Skript has no cursor syntax, so the cursor side is measured on the engine only.)

See [Items and inventories](/docs/reference/items.md) and [Facing and falling](/docs/reference/facing.md).
