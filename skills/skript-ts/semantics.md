# Semantics summary (layer 2)

The canonical semantic reference is the repository's
[`docs/reference.md`](../../docs/reference.md) — every
builder, its emitted `.sk` form, and its probed semantics. This
file is only the highlight reel: the facts that most often
surprise agents writing skript-ts. If anything here and the
reference disagree, the reference (and the behavior tests) win.

All of these were measured against the real Skript 2.17.1, not
derived from documentation or intuition — and the rule for new
questions is the same: probe, don't guess (see
[verification.md](verification.md)).

## Values and equality

- Text equality is **case-insensitive**; trailing spaces matter.
- A missing value (unset variable, absent event value) equals
  **nothing — not even another missing value**. Inequality is
  the exact negation, so `unset is not 0` is true.
- Ordering comparisons are numbers-only; anything else is false.
- Cross-type literal comparisons can be a **parse error** under
  Skript, so a script comparing mismatched literals may not
  load at all.

## Arithmetic

- `+` over two texts concatenates; every other type mix yields
  **no value** (not an error).
- Division is real division; `1/0` is Infinity and execution
  continues.
- A missing operand with a numeric partner counts as **0**
  (`unset + 100` is 100, `5 / unset` is Infinity); with a text
  partner or both missing, the result is no value.
- There is **no infix remainder**: use `remainder(a, b)`,
  which emits `mod(a, b)` with mathematical-modulo semantics
  (sign of the divisor).
- Random draws (`randomNumber(a, b)` / `randomInteger(a, b)`)
  draw fresh on every evaluation — there is no seed. Bounds
  must be numbers (a missing or non-number bound yields no
  value) and reversed bounds are swapped. The integer draw is
  uniform over the whole numbers inside the closed range
  (lower bound fits up, upper fits down):
  `randomInteger(1.5, 3.5)` draws from {2, 3}, and a range
  holding no whole number (1.2 to 1.8) yields no value.
- `chance(p)` takes a **fraction**: `chance(0.5)` succeeds
  half the time (this is the original's percent model — its
  `50%` literal is the number 0.5). 1 or more always succeeds;
  negative, missing, or non-number never does. There is no
  negated chance form: `not(chance(...))` needs an `else`
  branch to lower by branch swap (a `whileLoop` head takes it).

## Math functions

- `floor` / `ceil` / `round` / `abs` / `sqrt` / `min` / `max`
  emit Skript's built-in calls of the same names. A missing or
  non-number operand yields **no value** (a numeric text does
  not count, and there is no 0 substitution).
- `floor` / `ceil` return whole numbers, saturating like a
  Java `(long)` cast (`floor(NaN)` is 0, `floor(1e19)` clamps
  to Long.MAX_VALUE). `sqrt` of a negative is NaN.
- `min` / `max` take one or more arguments (zero throws a
  RangeError in the builder — Skript would not parse it).
  Only numeric arguments compete: missing and non-number
  arguments drop out, a NaN argument loses to any non-NaN
  one, all-NaN yields NaN, and no numeric argument yields
  no value.
- `round` places: defaults to 0 (missing/non-number places
  counts as 0; fractional places truncates toward zero).
  At 0 places, halves round toward **positive infinity**
  (`round(-2.5)` is -2). At positive places, the decimal
  representation rounds with halves **away from zero**
  (`round(2.675, 2)` is 2.68). At negative places, a
  whole-number-typed value passes through unchanged, and
  any other value is rounded to a whole number first, then
  at the tens/hundreds place (`round(14.9, -1)` is 20).
  Under the engine, integral literals are doubles, so
  `round(15, -1)` is 20 there and 15 under Skript — see
  docs/reference.md for the full write-up.

## Logic

- Skript 2.17.1 has no usable textual conjunction, so `and` /
  `or` / `not` in `ifElse` are **lowered to control flow** by
  the emitter. They behave exactly — conditions in this subset
  are pure — but deeply nested composites duplicate blocks in
  the emitted `.sk`.
- A `whileLoop` head takes composite conditions as well; they are
  emitted as a list of booleans, `((whether …) and (whether …)) is
  true`.

## Lists

- A list is the set of `{name::<index>}` entries in the variable
  store. Index identity is by **string form**; names and text
  indices are case-insensitive.
- Iteration order: text indices first (numeric-looking ones by
  value, then alphabetical), then numeric indices ascending.
- `listAdd` uses the smallest free positive index; deleting an
  entry leaves a **hole**. `listRemove` deletes only the first
  match.
- Rendered as text, a list joins as `a, b and c`; a missing
  element renders `<none>`.

## Functions

- Resolution is by signature; names are **case-sensitive**;
  file/definition order does not matter.
- **No conversions, ever**: a runtime value that mismatches its
  parameter type leaves the parameter unset, and the body still
  runs. Defaults apply only to omitted trailing arguments and
  are evaluated before binding.
- Locals are a fresh frame per call. Event values (`player()`
  etc.) do not exist inside function bodies.
- A `wait` inside a function **detaches** the call: the caller
  resumes immediately, an expression-call yields no value, and
  a `return` after a wait is a **load error** under Skript.

## Events

- Filtered headers take literal type-name lists only.
- A left click on an entity is an **attack** (the damage
  event), not a click.
- `onBlockBreak` and `onBlockPlace` also run for buckets, item
  frames and paintings. For a frame or painting `eventBlock()` has
  no value, and `player()` has none when nobody did it.
- In `onBlockBreak`, `eventItem()` is the broken block in item
  form, **not** the tool in hand. An empty hand means the value
  is absent (renders `<none>`, not `air`).
- Respawn and bed-leave are not cancellable.
- A first join fires both `onFirstJoin` and `onJoin` handlers.

## Text

- Lengths and indices count **UTF-16 code units** (an emoji is
  2). `charAt` is strict; substring-style reads clamp.
- `splitText` is a **literal** split (never regex),
  case-insensitive by default, and keeps trailing empty parts.
- `contains` is case-**insensitive**; `startsWith` / `endsWith`
  are case-**sensitive**. That asymmetry is the original's own.
- A text stays as it is written; `&a` and `<red>` are read when it is
  shown, also in a text from a player: wrap that in `uncolored()` to keep
  colors out. `colored()` / `formatted()` give the formatted form, equal to
  `&a`, `<green>` and `§a` alike.

## Timespans

- A timespan is an integer number of milliseconds; a month is
  30 days, a year 365 days. Add/subtract saturate at 0;
  timespan ÷ timespan is a numeric ratio.
- Periodical triggers (`every(amount, unit)`) take **literal**
  amounts only, first fire one full period after load, and a
  reload re-anchors them.

## Dates

- A date is epoch milliseconds. `differenceBetween(a, b)` is
  absolute: date − date is a timespan, timespan − timespan a
  timespan, number − number a number; mixed pairs have no
  value. A date ± a timespan shifts the date, but a timespan
  - a date and a date − a date have no value.
- The unix timestamp of a date is fractional seconds; the
  reverse builder is `dateFromUnix` (`unix date of ...`) —
  there is no `date from unix timestamp` form. Dates print in
  the default (JVM SHORT/SHORT) form; custom date formatting
  is unsupported.

## Engine-only boundary

Many constructs exist only in the engine: those reimplemented from
addons (WebSocket, timers, SQL, files, PlaceholderAPI, HTTP,
`env()`), other plugins with `definePluginApi`, and among others actors, NPCs, bosses, areas, particles
and `paint`. They have no `.sk` form, the emitter throws on them, and
the build writes IR only. New features are always engine-only. The
reference marks those of the core; all addons (`skript-ts/addons/...`)
except quests are engine-only, and those that were reimplemented are
described in the repository's `docs/engine.md`.
