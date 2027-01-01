# Is the player still there

Part of the [supported subset](../reference.md).

`isOnline(target)` asks whether a player is on the server right now — the
check to make after a `wait` or a `loadChunk()`, while the trigger was
suspended and the player may have left. It is core language and runs in
both modes. The semantics were measured on Skript 2.17.1 and Paper
1.21.11; `examples/online.ts` and its behavior suite pin them.

```ts
wait(3, "seconds"),
when(isOnline(player()), send(player(), "Still here.")),
```

| TypeScript         | Skript               |
| ------------------ | -------------------- |
| `isOnline(target)` | `<target> is online` |

- The target is read each time the condition is checked, so a player
  stored in a variable is asked about as they are now: here while they
  are connected, gone after they leave, and here again if they come back.
- **A value with no player is not online**: an unset variable, and the
  console's `player()` in a console command, both answer false (and
  `not(isOnline(...))` answers true). A text or a number is rejected by
  Skript at parse time, and answers false in the engine (it is not a
  player); pass player values, as with `isOp`.
- The negated form is Skript's native `is not online`, so `not(...)`
  works with and without an else branch, and as a `whileLoop` head.
