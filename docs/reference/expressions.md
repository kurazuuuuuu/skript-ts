# Expressions

Part of the [supported subset](../reference.md).

Plain JavaScript literals are accepted in value positions
(feedback E1): anywhere a builder takes a value — comparison
and arithmetic operands, math-function and random-draw
arguments, `set` / `add` / `remove` values, list add / remove
values, `contains` / `startsWith` / `endsWith` parts, function
call arguments, `param` defaults, `returnValue`, `setDamage`,
and `send` / `broadcast` messages — a `string`, `number` or
`boolean` may be written directly instead of wrapping it in
`str()` / `num()` / `bool()`. The builder converts the literal
automatically (`plus(x, 1)`, `equals(state, true)`,
`set(v, "hello")`), so the AST, the emitted `.sk` and the IR
are identical to the explicitly wrapped form. Number slots
take the `NumArg` type (`NumExprInput | number`): wherever a
builder expects a number expression — `location()`'s
coordinates, `offsetLocation`'s components, `wait` /
`loopTimes` / `loopRange` amount and counts, `sphere` /
`cylinder` radii, slot indices, the entity-state setters
(`setHealth`, `setVelocity`, `heal`, …), boss-bar progress and
`chance` among them — a plain JS number works directly
(`location(1, 2, 3)`, `wait(2, "ticks")`), normalized in the
builder to the same `num()` node. Only numbers widen this
way: a plain string where a location (or any other kind) is
expected is still a compile error. Structural and target
parameters (variable targets, a whole location, inventories,
players, …) are not value positions and still take built
expressions. See `examples/literals.ts`.

`orElse(value, fallback)` (feedback #9) is the value when it
has one and `fallback` when it has none:
`orElse(variable("coin", player()), 0)`. It is Skript's own
`x otherwise y` (probed on the real 2.17.1 in value and
string positions), emitted parenthesized —
`({coin::%player%} otherwise 0)` — because `otherwise` binds
looser than Skript's arithmetic, so a bare form inside a
larger expression would swallow the following operator
(probed: `{v} otherwise 2 * 3` with `{v}` set to 10 reads the
10, not 30). The value expression is evaluated exactly once
whether it stands or not (probed with a counting function),
and only the absence of a value falls back: a variable
holding an empty text `""`, `0` or `false` is set and stands
(probed). In the engine an empty multi-value also counts as
none, like `isSet` treats it. The result's type
comes from the fallback: a number literal (or `num()`)
fallback gives a `NumExpr`, and likewise for text and
boolean; an expression fallback gives its own type.
One embedding limit of message interpolation in general
(probed on 2.17.1): inside a `%...%` interpolation, Skript
fails to load when the emitted form carries a "%" inside a
string literal — a "%"-carrying fallback here, a variable
index, a call argument, or a nested `fmt(...)` whose own
interpolation lands inside its quoted text — or a quoted
string as a first-level variable index
(`%{s::%"big mac"%}%`). A nested `fmt(...)` of literals, whose
emitted quoted text carries no "%" (`"total::1"`), loads and
reads back fine. The emitter therefore refuses exactly the
emitted shapes that fail to load, at build time (in value
positions the same expressions are fine). Assign the value to
a variable first and interpolate the variable.
`examples/orelse.ts` shows all of it.

| TypeScript                                                                 | value position                                               | inside a string                        |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------- |
| `player()`                                                                 | `player`                                                     | `%player%`                             |
| `eventPlayer()`                                                            | `event-player`                                               | `%event-player%`                       |
| `loopPlayer()`                                                             | `loop-player`                                                | `%loop-player%`                        |
| `victim()`                                                                 | `victim`                                                     | `%victim%`                             |
| `argument(n)` (1-based)                                                    | `arg-<n>`                                                    | `%arg-<n>%`                            |
| `chatMessage()`                                                            | `message`                                                    | `%message%`                            |
| `variable(name)`                                                           | `{name}`                                                     | `%{name}%`                             |
| `variable(name, index)`                                                    | `{name::%<index>%}`                                          | `%{name::%<index>%}%`                  |
| `eventLocation()`                                                          | `event-location`                                             | `%event-location%`                     |
| `pastEventLocation()`                                                      | `past event-location`                                        | `%past event-location%`                |
| `smeltedItem()`                                                            | `smelted item`                                               | `%smelted item%`                       |
| `areaName()`                                                               | — (engine-only)                                              | —                                      |
| `variable(name, i1, i2, ...)`                                              | `{name::%<i1>%::%<i2>%::...}`                                | `%{name::%<i1>%::%<i2>%}%`             |
| `listVar(name)`                                                            | `{name::*}`                                                  | `%{name::*}%`                          |
| `localVar(name)` / `localVar(name, index)` / `localVar(name, i1, i2, ...)` | `{_name}` / `{_name::%<index>%}` / `{_name::%<i1>%::%<i2>%}` | `%{_name}%`                            |
| `localList(name)`                                                          | `{_name::*}`                                                 | `%{_name::*}%`                         |
| `call(name, ...args)`                                                      | `<name>(<args>)`                                             | `%<name>(<args>)%`                     |
| `orElse(value, fallback)`                                                  | `(<value> otherwise <fallback>)`                             | `%(<value> otherwise <fallback>)%`     |
| `listSize(list)`                                                           | `size of {name::*}`                                          | `%size of {name::*}%`                  |
| `sortedList(list)`                                                         | `sorted {name::*}`                                           | `%sorted {name::*}%`                   |
| `loopValue()`                                                              | `loop-value`                                                 | `%loop-value%`                         |
| `loopIndex()`                                                              | `loop-index`                                                 | `%loop-index%`                         |
| `str(s)`                                                                   | `"<s>"`                                                      | raw text                               |
| `num(n)` / `bool(b)`                                                       | `42` / `true`                                                | same                                   |
| `item(name)`                                                               | `diamond sword`                                              | same                                   |
| `locationOf(e)`                                                            | `location of <e>`                                            | `%location of <e>%`                    |
| `eventBlock()`                                                             | `event-block`                                                | `%event-block%`                        |
| `eventItem()`                                                              | `event-item`                                                 | `%event-item%`                         |
| `toolOf(target)`                                                           | `tool of <target>`                                           | `%tool of <target>%`                   |
| `offHandToolOf(target)`                                                    | `offhand tool of <target>`                                   | `%offhand tool of <target>%`           |
| `attacker()`                                                               | `attacker`                                                   | `%attacker%`                           |
| `damageAmount()`                                                           | `damage`                                                     | `%damage%`                             |
| `damageCause()`                                                            | `damage cause`                                               | `%damage cause%`                       |
| `typeOf(e)`                                                                | `type of <e>`                                                | `%type of <e>%`                        |
| `plus(a, b)` / `minus(a, b)` / `times(a, b)` / `dividedBy(a, b)`           | `(<a> + <b>)` etc.                                           | `%(<a> + <b>)%` etc.                   |
| `remainder(a, b)` (or `arith(op, a, b)` for any of the five)               | `mod(<a>, <b>)`                                              | `%mod(<a>, <b>)%`                      |
| `randomNumber(a, b)`                                                       | `random number between <a> and <b>`                          | `%random number between <a> and <b>%`  |
| `randomInteger(a, b)`                                                      | `random integer between <a> and <b>`                         | `%random integer between <a> and <b>%` |
| `floor(e)` / `ceil(e)` / `abs(e)` / `sqrt(e)`                              | `floor(<e>)` etc.                                            | `%floor(<e>)%` etc.                    |
| `round(e)` / `round(e, places)`                                            | `round(<e>)` / `round(<e>, <places>)`                        | `%round(<e>)%` etc.                    |
| `min(...es)` / `max(...es)` (one or more arguments)                        | `min(<es>)` / `max(<es>)`                                    | `%min(<es>)%` etc.                     |
| `fmt(...parts)`                                                            | `"<parts>"`                                                  | flattened into the enclosing string    |
| `` t`...${e}...` `` (tagged template)                                      | `"<parts>"`                                                  | flattened into the enclosing string    |
| `textLength(t)`                                                            | `length of <t>`                                              | `%length of <t>%`                      |
| `substring(t, from, to)`                                                   | `substring of <t> from <a> to <b>`                           | `%substring of <t> from <a> to <b>%`   |
| `firstChars(t, n)` / `lastChars(t, n)`                                     | `first <n> characters of <t>` / `last <n> characters of <t>` | `%first <n> characters of <t>%` etc.   |
| `charAt(t, i)`                                                             | `character at <i> in <t>`                                    | `%character at <i> in <t>%`            |
| `upperCase(t)` / `lowerCase(t)`                                            | `<t> in uppercase` / `<t> in lowercase`                      | `%<t> in uppercase%` etc.              |
| `splitText(t, delim, caseSensitive?)`                                      | `split <t> at <d>` (`with case sensitivity` when asked)      | `%split <t> at <d>%`                   |
| `joinText(list, delim?)`                                                   | `join <list>` / `join <list> with <d>`                       | `%join <list> with <d>%`               |
| `colored(t)` / `formatted(t)`                                              | `colored <t>` / `formatted <t>`                              | `%colored <t>%` etc.                   |
| `uncolored(t)` / `unformatted(t)`                                          | `uncolored <t>` / `unformatted <t>`                          | `%uncolored <t>%` etc.                 |

Tagged templates: `` t`&a${label} &f+${amount} XP` `` is sugar
over `fmt()` — it builds the same format node, so it emits
exactly what the `fmt()`-written equivalent emits (`` t`a${x}b` ``
is `fmt("a", x, "b")`). Interpolated expressions become
expression parts; interpolated strings, numbers and booleans
merge into the adjacent literal text (numbers and booleans via
`String(value)`), and empty literal parts are dropped. The
literal parts are ordinary `fmt()` literal text, so `&` color
codes in them work exactly as in `fmt()`. `examples/tagged.ts`
exercises it in `send` / `broadcast` and composed inside
`fmt()` (and the other way round).

Arithmetic semantics (verified against the real Skript 2.17.1):
operands must both be numbers, except that `+` over two texts
concatenates them — `"5" + "6"` is the text `"56"`, never `11`.
Every other type combination (a text and a number, in either
order) yields _no value_: not an error, just an absent result.
A _missing_ operand is different from a wrong-typed one (pinned
down by the phase-13 probes): for the four infix operators it
counts as 0 when the other side is a number — an unset variable
`+ 100` is `100`, `* 2` is `0`, `5 /` unset is Infinity — while
a text or boolean partner, or both sides missing, yields no
value. Division is real division and follows doubles at zero
(`1 / 0` is Infinity). Emission always parenthesizes, so the
emitted tree does not depend on Skript's own precedence. The
remainder is Skript's `mod()` function (there is no infix
remainder operator in Skript): the mathematical modulo, whose
result takes the divisor's sign — `mod(-1, 10)` is `9` — and
NaN for a zero divisor; `mod()` never substitutes 0 for a
missing operand (a missing operand makes it valueless).

Randomness semantics (verified against the real Skript 2.17.1):
every evaluation of a draw expression draws fresh — there is
no seed, so no draw is reproducible, in either runtime. Both
bounds must be numbers; a missing or non-number bound yields
_no value_ (a text bound in the original is a load error only
when it is a literal — a text held in a variable yields no
value at run time, exactly as the engine does). Reversed
bounds are swapped before drawing. `randomNumber` is uniform
over the range (equal bounds yield the bound itself).
`randomInteger` draws uniformly over the whole numbers inside
the closed range — the lower bound fits up and the upper bound
fits down — so `randomInteger(1.5, 3.5)` draws from {2, 3},
`randomInteger(-3.5, -1.5)` from {-3, -2}, and
`randomInteger(1, 3)` from {1, 2, 3}. A range holding no whole
number (`randomInteger(1.2, 1.8)`) yields _no value_, not an
error, and so does a bound that is infinite or NaN.
Math functions (phase 29; verified against the real Skript
2.17.1). All seven yield _no value_ when an operand is missing
or not a number — a numeric text such as `"2.5"` does not
count, and unlike the infix operators there is no 0
substitution. `floor` and `ceil` return whole numbers:
`floor(2.5)` is `2`, `floor(-2.5)` is `-3`, `ceil(-0.5)` is
`0`. At the extremes they saturate like a Java `(long)` cast:
`floor(NaN)` is `0`, and `floor(Infinity)` and `floor(1e19)`
both clamp to `9223372036854775807`. `abs` and `sqrt` are the
plain double operations (`abs(-0.5)` is `0.5`, `sqrt(2)` is
about `1.41`, the root of a negative is NaN). `min` and `max`
take one or more arguments — zero arguments is a parse error
in Skript, so the builders throw a RangeError instead. Only
the numeric arguments compete: missing and non-number
arguments drop out silently (`min(unset, 5)` is `5`), and a
NaN candidate loses to any non-NaN candidate in either
position; if every candidate is NaN the result is NaN, and
with no numeric candidate the result has no value. An argument
may be a list (`max(listVar("scores"))`): each of its entries
competes.

`round` rounds in three regimes, by its places argument
(which defaults to 0; a missing or non-number places counts
as 0, and a fractional places truncates toward zero, so
`round(1.2345, 2.9)` rounds at 2 places; with NaN places only a
whole number stays, and any other becomes NaN). At 0 places — and
in the one-argument form — halves round toward positive
infinity: `round(2.5)` is `3`, `round(-2.5)` is `-2`,
`round(-0.5)` is `0`. (This is Skript's own `round()`
function; it is unrelated to the separate half-truncation
convention settled for title timings.) At positive places
the value's decimal representation is rounded, halves away
from zero: `round(2.675, 2)` is `2.68`, `round(1.005, 2)` is
`1.01`, `round(-0.125, 2)` is `-0.13`. At negative places a
whole-number-typed value (a long, such as an integer literal
in Skript mode) passes through unchanged — `round(15, -1)`
is `15` — while any other value is first rounded to a whole
number by the 0-places rule and that whole number is then
rounded at the tens/hundreds place by the same rule:
`round(14.9, -1)` is `20`, `round(123.456, -1)` is `120`,
`round(-14.9, -1)` is `-10`. One engine divergence follows
from the engine's number representation: literals and
command arguments are doubles under the engine, so an
integral literal follows the double path there
(`round(15, -1)` evaluates to `20` under the engine, `15`
under Skript); a long produced at runtime (for example a
`floor()` result held in a variable) passes through in both
runtimes.

Note: in `on death` events there is **no** `player` — Skript rejects it
("There's no player in an on death event"). Use `victim()` for the player
who died. This was caught by the real-server verification stage against
Skript 2.17.1, which is exactly what that stage is for.

Note: inside a string, a variable must be wrapped in `%...%` to
interpolate its value. A bare `{...}` in a string is literal text in
Skript (no error — the wrong text is simply sent). The emitter handles
the wrapping; this was caught by the [behavior-test
stage](../verification.md), not by load checks.
