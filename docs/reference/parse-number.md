# Numbers from text

Part of the [supported subset](../reference.md). Japanese version:
[parse-number.ja.md](parse-number.ja.md)

`parseNumber(text)` is the number that a text is (`<text> parsed as number`).
Core language: what counts as a number was probed on the real Skript 2.17.1,
and both runtimes agree.

```ts
const price = localVar("price");

onChat([
  set(price, parseNumber(chatMessage())),
  when(isSet(price), send(player(), fmt("price: ", price))),
]),
```

There is **no value when the whole text is not a number**. The type says so
(`MaybeNumExpr`): keep it in a variable and test that with `isSet()`, as above,
or say `asNum(parseNumber(text))` where you know that it is one.

| Text                               | Number   |
| ---------------------------------- | -------- |
| `12`, `0012`                       | 12       |
| `-3.5`                             | -3.5     |
| `1e3`, `1E+03`                     | 1000     |
| `1_000_000`                        | 1000000  |
| `50%`                              | 0.5      |
| `+5`, `.5`, `5.`                   | no value |
| `1,000`, `0x10`, `1e3%`, `1e400`   | no value |
| `5 apples`, `NaN`, `５`, `½`, ` 5` | no value |

A space around the number is enough for no value. A number that is not in a text
has no value either. The percent form is easy to miss: `50%` is a half.

Whole numbers are exact up to 9007199254740991. Above that, both runtimes take
the nearest number they can hold: `9007199254740993` is 9007199254740992. Keep a
long id as text.

The numbers of a command do not need this: `command("pay", "number", …)` gives a
number, and tells the player when it is none. `examples/parsenumber.ts` is a
sample, and the suite of the same name tests every row.
