# Display entities

Part of the [supported subset](../reference.md).

Floating texts, block models and items that can be moved, turned and
scaled smoothly. Except for `hideDisplay` and `showDisplay`, everything here is
core language: the same script runs
under Skript and under the engine. The semantics were measured on Skript
2.17.1 and Paper 1.21.11, and `examples/displays.ts` with its behavior
suite pins them in both modes.

```ts
spawnTextDisplay(spot, "&6Shop\n&fOpen all day", { tag: "shop", billboard: "center" });
animateDisplay(displayTagged("shop"), { over: 20, scale: 1.5 });
removeDisplay(displaysTagged("shop"));
```

## Statements

| TypeScript                             | Skript                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `spawnTextDisplay(at, text, opts?)`    | `spawn text display at %location%`, then `set text of last spawned entity to ...`         |
| `spawnBlockDisplay(at, block, opts?)`  | `spawn block display at ...`, then `set block data of ... to minecraft:oak_log[axis=x]`   |
| `spawnItemDisplay(at, item, opts?)`    | `spawn item display at ...`, then `set item of ... to ...`                                |
| `setDisplay(display, changes)`         | one line per property                                                                     |
| `animateDisplay(display, { over, … })` | `set interpolation delay of ...`, `set interpolation duration of ...`, then the end state |
| `removeDisplay(display)`               | `delete display within ...`                                                               |
| `mountDisplay(display, entity)`        | `make (display within ...) ride ...`                                                      |
| `dismountDisplay(display)`             | `make (display within ...) dismount`                                                      |

- `hideDisplay(display)` and `showDisplay(display)` are engine-only: they hide
  a display from everybody, also from players who come later, and show it
  again. It stays in the world, and can be changed meanwhile.
- `at` is a location or an entity. The new display is
  `lastSpawnedEntity()`, also for the options of the same statement. When
  `at` has no value, nothing is spawned and `lastSpawnedEntity()` has no
  value either.
- `display` is one display, a list variable, or `displaysTagged(...)`: the
  statement then applies to all of them. Entities that are no displays
  are left alone, so `removeDisplay` never removes a mob or a player. A
  list from a function call goes into a list variable first.
- `setDisplay` keeps every property that is not given. A property the
  display does not have, such as the text of an item display, is skipped.
- The block is a name with optional states, `"oak_stairs[facing=east]"`.
  With a name or a state the server does not know, the display stays
  empty: Skript reports an error when it loads the script, the engine
  logs a warning when the statement runs.
- `"\n"` in a literal text starts a new line. A text display takes texts
  only: a number leaves it unchanged, so wrap one in `fmt(...)`.

## Properties

| Option                            | Default       | Meaning                                                                                        |
| --------------------------------- | ------------- | ---------------------------------------------------------------------------------------------- |
| `scale`                           | `1`           | one number, or `[x, y, z]`                                                                     |
| `translation`                     | `[0, 0, 0]`   | shift in blocks; `[-0.5, -0.5, -0.5]` centers a block display, which starts at a corner        |
| `rotation`                        | none          | `{ axis, degrees }`, with `"x"`, `"y"`, `"z"` or a direction as the axis                       |
| `rightRotation`                   | none          | the same, applied before `scale`                                                               |
| `billboard`                       | `"fixed"`     | turns to the viewer: `"vertical"`, `"horizontal"` (around that axis) or `"center"`             |
| `yaw`, `pitch`                    | those of `at` | direction in degrees                                                                           |
| `brightness`                      | `"world"`     | `{ block, sky }`, each 0 to 15, instead of the light at its place                              |
| `viewRange`                       | `1`           | how far away it is seen, as a factor of 64 blocks                                              |
| `shadowRadius`, `shadowStrength`  | `0`, `1`      | the shadow on the ground                                                                       |
| `teleportDuration`                | `0`           | how long a `teleport` takes on the screen, up to 59 ticks                                      |
| `glowing`                         | `false`       | an outline that is seen through walls                                                          |
| `glowColor`                       | `"team"`      | the color of the outline: `"#RRGGBB"`, or that of its scoreboard team                          |
| `tag`                             | none          | a scoreboard tag to add                                                                        |
| `persistent`                      | `true`        | saved with its chunk; see [below](#restarts-chunks-and-reloads)                                |
| `background` (text)               | `"#00000040"` | `"#RRGGBB"`, `"#RRGGBBAA"` or `"transparent"`                                                  |
| `opacity` (text)                  | `255`         | 0 to 255; the client draws 0 to 3 as opaque and 4 to 26 as invisible                           |
| `textShadow`, `seeThrough` (text) | `false`       | a drop shadow; visible through blocks                                                          |
| `align` (text)                    | `"center"`    | `"left"`, `"center"` or `"right"`                                                              |
| `lineWidth` (text)                | `200`         | the width in pixels at which a line wraps                                                      |
| `itemTransform` (item)            | `"none"`      | the model position: `"gui"`, `"head"`, `"ground"`, `"fixed"`, `"third person right hand"`, ... |

- Durations are a number of ticks or a timespan.
- Plain numbers outside a range are a `RangeError` when the script is
  built. Computed ones are clamped to it by both runtimes; an `opacity`
  from -1 to -128 counts back from 255.
- A computed value that is not set changes nothing, except for `item`,
  which empties the display. Neither does a number that is not finite,
  except for the whole numbers `opacity`, `lineWidth` and `brightness`:
  there infinity is the limit, and NaN is 0.
- `tag` only adds. `removeEntityTag` takes a tag off, and the other
  [entity](entities.md) builders work on displays as well.

## Movement

- `animateDisplay` changes `scale`, `translation`, `rotation`,
  `rightRotation`, the shadow, `background` and `opacity` over the time
  `over`, after an optional `delay`. The script goes on at once: `wait`
  before the next step.
- The client only starts to interpolate when it is told to, even when the
  delay is the same as before. `animateDisplay` always does that;
  `setDisplay` does not, and is for changes that need no animation.
- A client gets a new display together with its last state of that tick,
  so an animation in the tick of the spawn is not seen. `wait(2, "ticks")`
  first.
- The position itself moves with `teleport`, over `teleportDuration`. To
  follow something at a distance, set `teleportDuration: 2` and teleport
  every 2 ticks.
- `mountDisplay` seats a display on an entity, and the client moves it
  along without any further statement. `translation` shifts it from its
  seat. Teleporting the entity takes it along; teleporting the display
  itself takes it off.

## Finding displays again

| TypeScript               | Skript                                                                     |
| ------------------------ | -------------------------------------------------------------------------- |
| `displayTagged(tag)`     | `first element of (all displays where [input has the scoreboard tag ...])` |
| `displaysTagged(tag)`    | `all displays where [input has the scoreboard tag ...]`                    |
| `textOfDisplay(display)` | `text of ...`                                                              |
| `chunkLoaded(location)`  | `chunk at %location% is loaded` (a condition)                              |

- The tag is compared exactly, unlike most text in Skript. It may be
  computed: `fmt("name-", uuidOf(player()))`.
- Both lookups see loaded chunks only. `displayTagged` has no value when
  there is none, which `isSet` tests; with several, it is any one of them.
- `typeOf(display)` is `display` for all three kinds, and so is a display
  as text. In a function, a display itself also equals its kind,
  `item("text display")`; elsewhere, tell the kinds apart by tags.
- To loop: `set(list, displaysTagged("shop"))`, then `loopList`.
- Prefer a tag to a variable. After its chunk was unloaded and loaded, a
  display is a new object: a variable still holds the old one, and
  changing that one has no effect and gives no error.

## Restarts, chunks and reloads

| What happens                         | `persistent: true`        | `persistent: false`   |
| ------------------------------------ | ------------------------- | --------------------- |
| the chunk unloads                    | comes back with the chunk | gone for good         |
| the server restarts                  | comes back with the chunk | gone for good         |
| the script is reloaded, or deleted   | stays                     | stays                 |
| the player it sits on leaves or dies | stays where they were     | stays where they were |

Displays belong to the world, not to the script, and nothing here cleans
up on its own: a script cannot see a saved display in an unloaded chunk,
so it cannot know whether one is there. This decides which way to use:

- **A display at a fixed place** should not be saved, and be spawned when
  its chunk is loaded and it is missing. It is there whenever somebody is
  near, and never twice:

  ```ts
  every(1, "seconds", [
    when(
      and(chunkLoaded(SPOT), not(isSet(displayTagged("shop")))),
      spawnTextDisplay(SPOT, "Shop", { tag: "shop", persistent: false }),
    ),
  ]);
  ```

  After a reload it finds the old display and keeps it. To show a changed
  text, remove the old one or rename the tag. In an engine-only script an
  [actor](actors.md#display-entities) does all of this.

- **A display that is placed once**, by a command for example, keeps the
  default and gets a tag. To remove it, be near it and use
  `removeDisplay(displaysTagged(tag))`; without the script,
  `/kill @e[tag=shop]` does the same.
- **A display on a player** must be removed in `onQuit` and `onDeath`,
  and put on again after a respawn. Without `persistent: false`, one that
  was missed stays in the world forever.
- **Do not** spawn a saved display every time the script or the server
  starts. The chunk is not loaded then, the old display cannot be found,
  and every start adds one more.

## Differences between the modes

- Skript warns when a script stores an entity in a global variable,
  because it cannot save it. The engine does not.

## Not covered

The culling size, and reading properties other than the text. For clicks,
put an [interaction entity](interactions.md) around the display.
