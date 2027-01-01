# Conditions

Part of the [supported subset](../reference.md).

| TypeScript                                        | Skript                                      |
| ------------------------------------------------- | ------------------------------------------- |
| `hasPermission(target, "node")`                   | `<target> has permission "node"`            |
| `hasItem(target, item)`                           | `<target> has <item>`                       |
| `canHoldItem(target, item)`                       | `<target> can hold <item>`                  |
| `isOp(target)`                                    | `<target> is op`                            |
| `isOnline(target)`                                | `<target> is online` ([details](online.md)) |
| `equals(a, b)`                                    | `<a> is <b>`                                |
| `notEquals(a, b)`                                 | `<a> is not <b>`                            |
| `greaterThan(a, b)`                               | `<a> is greater than <b>`                   |
| `greaterOrEqual(a, b)`                            | `<a> is greater than or equal to <b>`       |
| `lessThan(a, b)`                                  | `<a> is less than <b>`                      |
| `lessOrEqual(a, b)`                               | `<a> is less than or equal to <b>`          |
| `contains(a, b)`                                  | `<a> contains <b>`                          |
| `startsWith(t, prefix)`                           | `<t> starts with <prefix>`                  |
| `endsWith(t, suffix)`                             | `<t> ends with <suffix>`                    |
| `eventCancelled()`                                | `event is cancelled`                        |
| `isSet(target)`                                   | `<target> is set`                           |
| `chance(p)`                                       | `chance of <p>`                             |
| `and(c1, c2, ...)` / `or(c1, c2, ...)` / `not(c)` | lowered to nested `if`/`else` (see below)   |
| a boolean expression (`CondLike`)                 | `<expr> is true` (see below)                |

Comparison semantics (verified against the real Skript 2.17.1,
not assumed): text equality is **case-insensitive**; a value is
never equal to a value of a different type (the number `1` is not
equal to the text `"1"`); a _missing_ value (an unset variable)
is not equal to anything — not even to another missing value —
and inequality is the exact negation of equality, so an unset
variable _is_ "not 0". Ordering compares numbers, timespans and
dates; a text or a mix of types is neither greater nor less, and the
negated ordering forms are exact negations too (an incomparable pair
_is_ "not greater than"). The engine jar implements the same semantics
natively.

Less obvious, and the same in both runtimes (`examples/comparisons.ts`):

- `greaterOrEqual` and `lessOrEqual` are true for two equal values of
  any kind, such as the same text or the same item.
- A connected player equals their name, and an entity or a block equals
  the location where it is. A block equals one plain item of its kind.
- A list on one side must fulfil the comparison with every entry:
  `(3, 1) > 0`, but not `(3, 1) > 2`. Two lists are also equal when they
  have the same values in the same order.

Numbers **less than 1e-10 apart are equal** in every comparison, in both
runtimes: `0.1 + 0.2` is `0.3`, and ten times `0.1` is at least `1`. The
distance does not grow with the numbers. A negative zero, as in `0 * -1.5`, is
equal to zero and prints as `-0`. As the index of a variable it is not `0` but
an index of its own.

Logic has no textual form in the `.sk` output: Skript 2.17.1
rejects every conjunction form probed for it (bare, parenthesized,
mixed with other conditions — all fail to parse), and it has no
general `not` condition. So `ifElse` lowers logic to control flow
instead: `and` nests the second check inside the first (the else
branch is duplicated), `or` nests it in the else branch, and `not`
swaps branches when an else exists, applies De Morgan over
`and`/`or`, and otherwise uses Skript's native negated leaf forms
(`is not ...`, `does not have permission`). Conditions in this
subset are pure, so the lowering is semantically exact; the
engine evaluates `and`/`or`/`not` directly.

Boolean expressions as conditions (feedback E3; probed against
the real Skript 2.17.1): a bare boolean expression is **not** a
valid Skript condition — `if {_t}:` and `if myBoolFn():` are
parse errors — but the comparison form parses and behaves
correctly for function calls, variables and while heads
(`if pbool(true) is true:`, `if {_t} is true:`,
`while {_go} is true:`). So wherever a condition is expected —
`ifElse`, `whileLoop`, `and`, `or`, `not`, and the sugar
builders below — a boolean expression is accepted too (the
`CondLike` type, `Cond | Expr`): a boolean variable, a boolean
literal, or the result of a boolean-returning `defineFunction`,
for example. The builders lower it at the API level to
`equals(expr, true)`, emitted as `<expr> is true`; a real
condition passes through unchanged, so existing programs emit
byte-identical output. Because the lowered form is a leaf
(`equals`) condition, a boolean expression also works as a
`whileLoop` head. The engine evaluates the same `equals`
against `true` natively, so both runtimes agree — including
the missing-value rule: an unset boolean variable is not equal
to anything, so the condition is false (and its negation true).

Condition sugar (feedback E4): three statement builders over
any `CondLike` —

- `when(cond, ...body)` is `ifElse(cond, body)`: the body runs
  when the condition holds.
- `unless(cond, ...body)` is `ifElse(not(cond), body)`: the
  body runs when the condition does **not** hold. It lowers
  through `not` (branch swap / native negated leaf forms),
  never through an `if`/`else` with an empty then branch —
  empty sections are risky in Skript.
- `stopIf(cond)` is `ifElse(cond, [stopTrigger()])`: the
  current trigger ends at once when the condition holds.

`examples/boolcond.ts` exercises all of this — a boolean
variable and a boolean-returning function call used directly
as `ifElse` conditions, a boolean variable as a `whileLoop`
head, `and`/`or`/`not` over boolean expressions, and the
`when` / `unless` / `stopIf` flows (including a `stopIf` that
does not fire) — and `examples/behavior/boolcond.behavior.ts`
asserts the identical expectations under both runtimes.
Presence semantics (verified against the real Skript 2.17.1):
`isSet(target)` answers feedback C4's "is the variable set"
need — it is true when the target expression _has_ a value,
whatever that value is. Both the positive form (`<expr> is
set`) and its native negation (`<expr> is not set`, used for
`not(isSet(...))` and negated `whileLoop` heads) were probed
for local variables, global variables, and function-call
results: a function that returns nothing yields "not set",
one that returns a value yields "set". Presence is not
content: a variable holding an empty text `""`, the number
`0`, or `false` _is_ set; only genuine absence — an unset
variable, a deleted variable, a call with no return — is not
set. It is a leaf condition, so it works in `ifElse`, in
`and`/`or`/`not` logic, and as a `whileLoop` head. The engine
implements the same rule over its no-value representation
(`null`, or an empty multi-value).
`examples/isset.ts` exercises all of it and
`examples/behavior/isset.behavior.ts` asserts the identical
expectations under both runtimes.

Chance semantics (verified against the real Skript 2.17.1):
the argument is a _fraction_ — `chance(0.5)` succeeds half the
time. That is the original's own percent model: its `50%`
literal is the number 0.5, and writing the percent sign after
an expression (`chance of {p}%`) divides it by 100. A value of
1 or more always succeeds, a negative value never does, and a
missing or non-number value never succeeds. Every check draws
again, so `chance` also works as a `whileLoop` head (each
iteration re-draws). One asymmetry: the original has **no
negated chance form**, so `not(chance(...))` lowers only when
the `if` has an else branch (branch swap); without one the
build fails with an explicit error. In a `whileLoop` head it
works, see [Logic in while loops](while-logic.md). (The original itself would
accept an empty `if chance ...:` section with only a load
warning, which could encode the negation; skript-ts chooses
the explicit build error over emitting warning-generating
output.)
