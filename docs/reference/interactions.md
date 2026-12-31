# Interaction entities

Part of the [supported subset](../reference.md).

An invisible box that players can click: the base for a shop, a notice
board or an NPC made of [display entities](displays.md). Everything here is
core language and runs in both modes. The semantics were measured on Skript
2.17.1 and Paper 1.21.11; `examples/interactions.ts` and its behavior suite
pin them.

```ts
spawnInteraction(spot, { width: 1.5, height: 2, tag: "shop" });

onRightClick([when(hasEntityTag(clickedEntity(), "shop"), send(player(), "Welcome!"))], {
  entity: "interaction",
});
```

## Statements and expressions

| TypeScript                    | Skript                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `spawnInteraction(at, opts?)` | `spawn interaction at %location%`, then a line per option                      |
| `setInteraction(box, opts)`   | `set interaction width of ...`, `make ... responsive`, ...                     |
| `removeInteraction(box)`      | `delete entities within ...`                                                   |
| `interactionTagged(tag)`      | `first element of (all interactions where [input has the scoreboard tag ...])` |
| `interactionsTagged(tag)`     | `all interactions where [input has the scoreboard tag ...]`                    |

| Option            | Default | Meaning                                              |
| ----------------- | ------- | ---------------------------------------------------- |
| `width`, `height` | `1`     | the size in blocks; `at` is the middle of the bottom |
| `responsive`      | `false` | the player's arm swings on a click                   |
| `tag`             | none    | a scoreboard tag to add                              |
| `persistent`      | `true`  | saved with its chunk                                 |

- The new box is `lastSpawnedEntity()`, without a value when `at` has none.
- `box` is one interaction, a list variable, or `interactionsTagged(...)`.
  Other entities among them are left alone.
- A negative size is a `RangeError` when it is a plain number, and 0 when
  it is computed. A size that is not set, or no number, changes nothing.
- Tags are found as with displays: exactly, in loaded chunks only. So is
  what happens on [a restart, a chunk unload and a
  reload](displays.md#restarts-chunks-and-reloads); use the same
  `every(...)` pattern for a box at a fixed place.

## Clicks

| Click | Event                                        | The box           | The player             |
| ----- | -------------------------------------------- | ----------------- | ---------------------- |
| right | `onRightClick(…, { entity: "interaction" })` | `clickedEntity()` | `player()`             |
| left  | `onDamage(…, { victim: "interaction" })`     | `victim()`        | `asPlayer(attacker())` |

- Each click runs the handler once, whether or not the box is responsive.
- Skript has no `player()` in a damage event. The attacker of an
  interaction was always a player: an arrow and `/damage` did not get
  through.
- `onLeftClick` does not run for a click on a box.
- To tell boxes apart, compare the tag with `hasEntityTag`, which ignores
  case.
