### Fixed: texts and numbers at their edges follow Skript

Measured against Skript 2.17.1.

In the `.sk` output:

- `not(startsWith(...))` and `not(endsWith(...))` without an else did nothing when the text was missing, in Skript mode only. They now hold, as they always did in the engine and with an else.
- A variable whose index is a number, `variable("slots", num(4))`, did not load. Neither did one with a word as its index inside `fmt()`.

In the engine:

- `min` and `max` look at the entries of a list. They had no value.
- `startsWith` and `endsWith` take a list: every text in it must pass.
- `listSize` of a variable with one value has no value, or the amount of an item. It was 1.
- `joinText` leaves out players, like everything else that is no text. Put `nameOf(player)` into the list.
- `lastChars` counts whole characters: 2.5 is 2, and less than 1 has no value.
- A number written into a text keeps its decimals: `fmt(num(0.005))` is `0.005`.
- `randomNumber` and `randomInteger` have no value with an infinite bound, `round` with NaN places keeps only whole numbers, `mod(-2, 1/3)` is 1/3 and not 0, and a date plus or minus a missing value stays as it is.

See [texts](/docs/reference/text.md) and [expressions](/docs/reference/expressions.md).
