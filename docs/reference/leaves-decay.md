# Leaves decaying

Part of the [supported subset](../reference.md).

`onLeavesDecay` runs when leaves are about to decay — too far from the
log they grew on, and not placed by a player. It is core language and
runs in both modes. The semantics were measured on Skript 2.17.1 and
Paper 1.21.11; `examples/leavesdecay.ts` and its behavior suite pin them.

```ts
onLeavesDecay((ctx) => [
  broadcast(fmt("decay: ", ctx.eventBlock())),
  when(isSet(variable("decaykeep")), cancelEvent()),
]);
```

| TypeScript                          | Skript            |
| ----------------------------------- | ----------------- |
| `onLeavesDecay(body, { priority })` | `on leaves decay` |

- `ctx.eventBlock()` is the block about to decay (`event-block`).
- **`cancelEvent()` keeps the leaves**: the block stays, and the decay
  is tried again on a later tick. `eventCancelled()` reads the live
  state after cancelling.
- There is **no player** in this event: Skript rejects `player()` in it
  at parse time (measured), and the handler context offers none.
- The `priority` option takes the usual handler priorities and emits
  Skript's `with priority <level>` suffix (measured).
