# Entity type names

Part of the [supported subset](../reference.md).

`typeOf(entity)` is the kind of an entity, and so is an entity used as
text, except for a player, who reads as their name. All of this was
measured on the real Skript 2.17.1 with every kind of Paper 1.21.11 that
`/summon` makes, and the engine does the same.

For most kinds it is the Minecraft name with spaces: `iron golem`,
`oak chest boat`. Skript has names of its own for these:

| Minecraft                                                                      | `typeOf`               |
| ------------------------------------------------------------------------------ | ---------------------- |
| `text_display`, `block_display`, `item_display`                                | `display`              |
| `chest_minecart` and those with a command block, furnace, hopper, spawner, TNT | `minecart`             |
| `end_crystal`                                                                  | `ender crystal`        |
| `experience_bottle`                                                            | `bottle of enchanting` |
| `eye_of_ender`                                                                 | `ender eye`            |
| `fireball`                                                                     | `large fireball`       |
| `fishing_bobber`                                                               | `fish hook`            |
| `item`                                                                         | `dropped item`         |
| `leash_knot`                                                                   | `leash hitch`          |
| `lingering_potion`, `splash_potion`                                            | `thrown potion`        |
| `pufferfish`                                                                   | `puffer fish`          |
| `tnt`                                                                          | `TNT`                  |
| `trader_llama`                                                                 | `llama`                |
| `zombie_horse`                                                                 | `undead horse`         |
| `zombified_piglin`                                                             | `zombie pigmans`       |

Age, color, profession, charge and the like do not change the name: a baby
zombie is a `zombie`.

**To tell kinds apart**, compare the text, which works everywhere:
`equals(fmt(typeOf(e)), str("zombie"))`. To tell a trader llama from a
llama, or a chest minecart from an empty one, use tags. A comparison with
`item("zombie")` is never true in a command and in some events (see
[events](events.md)), so the build warns about it and shows the text to
compare with. It cannot warn about names that are items as well, such as
`item("tnt")` or `item("arrow")`. Where an item is needed, as in
`setBlockAt`, a name such as `item("cow")` fails the build, like a
misspelt item.

Where `item("zombie horse")` means the kind, it may also go through a
variable or a list first; it is the type `undead horse` then, in both
runtimes. Two names are exceptions in the engine: in a variable,
`item("pufferfish")` is only the item, and a `trader llama` never equals
the type of one, while Skript finds them equal with the variable on the
left.

**An event filter** (`onDamage(body, { victim: "llama" })`) takes both
names, so `llama` and `trader llama` each match a trader llama. So does
`spawnEntity`, except for `leash knot`, which Skript only knows as
`leash hitch`, and `zombie pigmans`, which it writes but does not read; use
`zombified piglin`.

[`examples/entitytypes.ts`](../../examples/entitytypes.ts) and its behavior
suite pin this in both runtimes.
