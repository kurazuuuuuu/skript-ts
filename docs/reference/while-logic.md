# Logic in while loops

Part of the [supported subset](../reference.md). Japanese version:
[while-logic.ja.md](while-logic.ja.md)

`whileLoop()` takes any condition, also one made with `and()`, `or()` and
`not()`. Core language, probed against the real Skript 2.17.1.

```ts
whileLoop(and(lessThan(tries, 10), or(not(isSet(place)), equals(place, "water"))), [
  add(tries, 1),
  // look for another place
]);
```

An `if` with `and()` becomes two sections in the `.sk`, which a loop cannot do.
Skript has no condition for "and" either, but it can compare a list of booleans:

```
while ((whether {_a} is 1) and (whether {_b} is 2)) is true:
```

- It stops at the operand that decides, as in TypeScript and in the engine: in
  `and(a, b)`, a function that `b` calls is not called when `a` is false.
- In the `.sk`, a `not()` around `and()` or `or()` moves into the operands.
  `(…) is false` would mean that one of them is false, not that the whole is.
- `not(chance(p))` works in the head of a loop. In an `if` it still needs an
  `else`.
- A condition without `and()` and `or()` is written as before.
- Without a `wait()` in the body, all rounds run in one tick, and a loop that
  never ends stops the server.

`examples/whilelogic.ts` is a sample, and the suite of the same name counts the
rounds in both runtimes.
