# Time

Part of the [supported subset](../reference.md).

## Timespans as values

Timespans are now a first-class value type on all three paths (TS API, .sk emitter, jar engine), with every rule probed against the real Skript 2.17.1. A timespan is a whole number of milliseconds (a month is 30 days, a year is 365 days); the literal builder `timespan(amount, unit)` covers all eight units — ticks, seconds, minutes, hours, days, weeks, months, years — and rounds the amount to the nearest millisecond.

Printing decomposes greedily from years down to minutes and shows the sub-minute remainder as seconds rounded to two decimals without carry: 59.999 seconds prints "60 seconds" and 119.999 seconds prints "1 minute and 60 seconds"; a unit is singular only for an exact count of one, so 999 milliseconds prints "1 seconds"; zero prints "0 seconds" and the infinite value prints "forever".

**Arithmetic.** Addition and subtraction work between two timespans — subtraction saturates at zero, and if either operand is infinite the result is infinite for both operations (even eternity minus eternity); multiplication takes a number on either side (a negative or NaN factor yields no value, a zero factor yields zero even for eternity, overflow yields eternity).

Division by a number truncates toward zero in milliseconds (dividing by zero yields eternity unless the dividend is zero), while dividing two timespans yields their numeric ratio; any other mix with numbers or texts yields no value. A missing operand counts as the other side's zero — as the number zero for multiplication — and two missing operands yield no value.

Comparisons order by milliseconds (5 seconds equals 100 ticks), eternity is greater than every finite value and equal to itself, and against numbers or texts both equality and ordering are false. The engine's number printing was aligned to the original in passing: fractional numbers print rounded to two decimals (5 / 3 prints "1.67"). A number that is written into the text itself keeps all its decimals: `fmt(num(0.005))` is "0.005", but "0.01" through a variable.

Timespans store in local and global variables and in list elements, persist in the engine's variable store, and type function parameters and returns as `timespan` / `timespans` (plurals collect; defaults allowed).

**Unlocked by the value type.** `waitFor(value)` emits the original's `wait <timespan>` and accepts a variable or an arithmetic result (the literal wait is unchanged). Title and subtitle timings accept expressions — a literal, a variable or arithmetic — with unspecified parts, and parts whose expression has no value, falling back to the original's 10 / 70 / 20 tick defaults.

The fishing expressions `fishingWaitTime("min" | "max")`, `fishingBiteTime()` and `fishingApproachAngle("min" | "max")` read the current hook inside fishing events — at cast they read 5 seconds, 30 seconds, 0 seconds, 0 and 360 degrees — and the matching setters retune it; outside fishing events the reads have no value and the writes do nothing. The add / remove statements on variables accept timespans (remove saturates at zero); `remove(variable, value)` is new for variables in general.

**Probed and not adopted.** World time does not combine with timespans in the original — setting world time to a timespan is a changer error and `time in world + 2 hours` has no value — so the phase-18 exclusion stands; a periodical with a variable period (`every {_t}:`) parses but was never observed firing, so periodic events stay literal-only.

The "minecraft" unit family (1 minecraft day measured at 20 minutes) is a separate literal grammar and is left for later; composite literals (`2 hours, 30 minutes`) exist in the original — adjacent literal arguments even merge into one inside a function call — but the API composes with `plus()` instead.

Three grammar edges were found by load-checking: a bare timespan literal cannot be a string interpolation, a literal number cannot be a `%{...}%` list index, and a statically typed timespan-versus-number condition is a load-time error (through variables it evaluates to false, as the semantics require).

## Dates and the current time

A **date** is an instant in time with millisecond precision — the value behind cooldowns and deadlines (feedback C3). `now()` is the moment the expression evaluates, `unixTimestamp(date)` reads a date as seconds since the unix epoch, `dateFromUnix(seconds)` builds a date back from epoch seconds, and `differenceBetween(a, b)` is the gap between two values. Dates are core language: the builders emit the original's expressions and the engine evaluates the same IR. Everything in this section was probed against the real Skript 2.17.1 (November 2026) rather than assumed, and several corners differ from the obvious guess.

**Conversions.** The unix timestamp is fractional: the milliseconds ride along as the fraction, so `unixTimestamp(now())` reads like `1794541239.13`, and the pair round-trips at millisecond precision. The reverse form is `unix date of <number>`; there is no `date from unix timestamp ...` form (a parse error). Wrong-typed operands split by form: through a variable they have no value, but a literal of the wrong type (`unix timestamp of 5`, `unix date of "abc"`) is a load-time error, because the original types these expressions' arguments.

**Differences.** `differenceBetween` is the original's `difference between ... and ...` and is always absolute: two dates yield the gap as a timespan — either direction gives the same value, and a date against itself gives 0 seconds — two timespans yield a timespan, and two numbers yield a number (10 and 3 give 7). Mixed pairings (a date against a timespan) and a missing operand have no value.

**Shifting.** A date plus or minus a timespan (the `plus` / `minus` builders) is the date shifted by that span, which is how deadlines are written: store `plus(now(), timespan(5, "minutes"))` per player, later test `now()` against it, and read the remaining time as `differenceBetween(deadline, now())`. The `time` sample's `/cdstart` and `/cdleft` commands are exactly this shape, and the behavior test drives the none → cooling → ready sequence. The pairing is asymmetric: a timespan plus a date, a date minus a date, and a date plus a number all have no value, while a date plus or minus a missing value is the date itself; the difference expression is the only way to subtract two dates. The add / remove statements on a variable holding a date shift it by a timespan the same way, and adding a plain number leaves the variable unchanged (both probed). The eternal corners follow the timespan rules without a dedicated probe: shifting by an eternal timespan has no value, and a difference with an eternal side stays eternal.

**Equality, ordering, printing.** Dates compare by their millisecond count: two `now()` readings some 150 ms apart are unequal, and the ordering conditions sort dates as expected; a date equals nothing of another type. A date prints in the original's configured date format — under the default configuration (`date format: default`) that is the JVM's default SHORT/SHORT date-time form, e.g. `11/13/26, 12:40 PM` on an en_US / JST host. The engine prints the same JVM default form and does not read a Skript configuration file, so under a customized Skript date format the two runtimes print the same date differently; values and comparisons are unaffected.

**Types and storage.** Dates type function parameters and returns as `date` / `dates` (plurals collect, as for timespans), store in local and global variables and in list elements, and persist in the engine's variable store (a `__date` record of epoch milliseconds). One divergence is recorded rather than papered over: the original's `type of` on a date reads `<none>`, while the engine names it `date`, following its uniform naming of value types; the behavior battery pins no `type of` line for dates in either mode.

**Not adopted.** Date formatting is out of scope for this feedback item: there is no builder for custom format strings or formatted-date expressions, and dates print in the default form only. Reading a date back from text is likewise unsupported.
