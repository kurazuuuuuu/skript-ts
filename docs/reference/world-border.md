# World borders

Part of the [supported subset](../reference.md).

The size and the center of a world's border, at once or over a time. All of
it is core language and runs in both modes. The semantics were measured on
Skript 2.17.1 and Paper 1.21.11; `examples/worldborder.ts` and its behavior
suite pin them.

```ts
setBorderCenter(world("world"), arena),
setBorderSize(world("world"), 200),
setBorderSize(world("world"), 88, timespan(60, "seconds")), // closes in within a minute
```

| TypeScript                         | Skript                                             | Meaning                        |
| ---------------------------------- | -------------------------------------------------- | ------------------------------ |
| `setBorderSize(world, size)`       | `set world border diameter of world border of ...` | the width from side to side    |
| `setBorderSize(world, size, over)` | `expand world border of ... to ... over ...`       | the same, evenly over the time |
| `setBorderCenter(world, location)` | `set world border center of world border of ...`   | where the middle is            |
| `borderSize(world)`                | `world border size of world border of ...`         | the width now                  |
| `borderCenter(world)`              | `world border center of world border of ...`       | the middle, a location         |

## Over a time

- **The trigger does not wait.** The next statement runs at once; use
  `wait` with the same time to go on when the border has arrived.
  `borderSize` follows the border on its way.
- It goes both ways: the border grows or shrinks to the size.
- **Whole seconds count, and the rest is dropped**: 39 ticks are one
  second. Below one second, or without a value, the size changes at once.
- The longest time is about three years. A longer one is an error under
  Skript, which ends the trigger; the engine takes the longest instead.
- Another `setBorderSize` takes over from where the border is; one without
  a time stops it.

## Limits

- A size below 1 becomes 1, and the largest is 59999968, the one a new
  world has. The center stays within 29999984 blocks of 0; its height and
  its world do not matter, and `borderCenter` always has the height 0.
- Nothing changes when the size, the center or the world has no value.
  `borderSize` and `borderCenter` of a world that is not loaded have no
  value.
