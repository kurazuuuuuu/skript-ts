# Supported subset (SPEC)

The full specification of the supported subset: every builder in
`src/api.ts` and `src/audio-api.ts`, the `.sk` form it emits, and the semantics verified
against the real Skript 2.17.1. Anything not listed here is outside
the supported subset. Moved out of the README; see the
[engine documentation](engine.md) for the standalone runtime and
[verification](verification.md) for how all of this is tested.

Anything not listed here is outside the supported subset.

## Events

| TypeScript        | Skript               |
| ----------------- | -------------------- |
| `onJoin`          | `on join:`           |
| `onFirstJoin`     | `on first join:`     |
| `onQuit`          | `on quit:`           |
| `onChat`          | `on chat:`           |
| `onDeath`         | `on death:`          |
| `onBlockBreak`    | `on block break:`    |
| `onBlockPlace`    | `on block place:`    |
| `onRightClick`    | `on right click:`    |
| `onLeftClick`     | `on left click:`     |
| `onDamage`        | `on damage:`         |
| `onPickup`        | `on pick up:`        |
| `onDrop`          | `on drop:`           |
| `onRespawn`       | `on respawn:`        |
| `onBedEnter`      | `on bed enter:`      |
| `onBedLeave`      | `on bed leave:`      |
| `onConsume`       | `on consume:`        |
| `onCraft`         | `on craft:`          |
| `onProjectileHit` | `on projectile hit:` |
| `onToggleSneak`   | `on toggle sneak:`   |
| `onSwapHand`      | — (engine-only)      |
| `onSmelt`         | `on smelt:`          |
| `onMove`          | `on player move:`    |
| `onAreaEnter`     | — (engine-only)      |
| `onAreaLeave`     | — (engine-only)      |

## Script load order (feedback B4)

`loadOrder(n, script(...))` declares a script's load order.
The engine loads scripts in ascending declared order —
undeclared scripts count as 0 and ties fall back to the
relative path — so same-priority event handler order,
duplicate definition resolution and periodical scheduling
order across files are fixed by declaration instead of by
file name. The declaration travels in the IR root
(`loadOrder`); the emitted `.sk` is unchanged. Skript has
no equivalent: it loads `.sk` files in filename order, so
under Skript the handler order across files follows the
file names. `examples/loadorder1.ts` /
`examples/loadorder2.ts` and their behavior suite pin the
difference in both modes.

## Event contexts (typed callbacks, feedback T2)

Every event builder above also accepts a **callback body**,
`(ctx) => Stmt[]`, as an alternative to the statement array:
`onDamage((ctx) => [send(ctx.victim(), ...)])`. The callback is
evaluated once at build time and its statements go through the
exact same path as the array form — the AST, the emitted `.sk`
and the IR are identical (pinned pairwise for every builder by
`tests/eventctx.test.ts`, and by the `eventctx` golden sample).
The array form keeps working unchanged; the callback form is
purely additive and differs only at the type level:

- **ctx carries only the values that exist in that event.**
  Each ctx method returns the same expression node as the free
  function of the same name (`ctx.victim()` is `victim()`), but
  a value the event does not have is not on its ctx at all, so
  using it is a compile error: a damage or death ctx has no
  `player()` (Skript rejects `player` there at parse time), a
  left-click ctx has no `clickedEntity()`, a fishing ctx has no
  `eventItem()`, and so on.
- **Values that may be absent are Maybe-branded.** An accessor
  whose event value can be missing in a firing — `attacker()`
  in damage / death / projectile-hit (environmental damage, a
  dispenser shot), `eventBlock()` in clicks (an air click),
  `eventItem()` in clicks and inventory clicks (an empty hand /
  slot), `player()` in entity pickup and placeholder requests
  (a mob picker, an offline request), the payload readers of
  http / cf responses — returns a `Maybe…Expr` type
  (`MaybeEntityExpr`, `MaybeBlockExpr`, `MaybeItemExpr`,
  `MaybePlayerExpr`, or the unbranded `MaybeExpr`). Since the
  T1 full rollout the payload readers with a known kind use the
  matching new Maybe brands instead of the generic one —
  `httpStatus()` / `cfR2Size()` return `MaybeNumExpr`,
  `httpBody()` / `httpError()` / `cfError()` / `cfSignedUrl()`
  and `guiEventId()` return `MaybeTextExpr` (the full Maybe
  family also has `MaybeBoolExpr`, `MaybeWorldExpr`,
  `MaybeInventoryExpr`, `MaybeBossBarExpr`,
  `MaybeTimespanExpr` and `MaybeDateExpr`). A Maybe type
  carries ONLY the maybe brand — never a definite brand as
  well — so there are no double-branded intersection types,
  and a Maybe value fills neither a strict `defineFn` slot nor
  a lenient `…ExprInput` builder slot. A Maybe
  value is still an `Expr`, so generic positions (`fmt()` parts,
  comparisons, `send()` targets) and `isSet(...)` accept it
  directly, but it does **not** fill a definite branded slot —
  passing `ctx.attacker()` to a `defineFn` parameter declared
  `entity` is a compile error, because at runtime that argument
  would silently be unset. Branch on `isSet(...)` for the
  runtime check and assert presence with the existing
  `asEntity` / `asPlayer` / `asBlock` / `asItem` casts when a
  definite slot needs the value. (The free functions keep their
  definite return types; only ctx accessors are Maybe-branded.)
- **Generic expressions are unaffected.** A callback body is an
  ordinary statement list, so variables, function calls,
  arithmetic and everything else keep using the free builders;
  ctx is only for event-context values. Typing is therefore
  opt-in per handler: array-form handlers keep the pre-T2
  behaviour exactly.

The per-event ctx surface follows the event-value semantics
documented in the sections below (gameplay events, event
filters, generalized events, items / inventories, and the
engine-builtin event sections): player-only events expose
`player()`; chat adds `chatMessage()`; damage exposes
`victim()` / `attacker()` (Maybe) / `damageAmount()` /
`damageCause()`; clicks expose `player()` plus Maybe
`eventBlock()` / `eventItem()` (and, right click only, Maybe
`clickedEntity()`); the fishing family exposes `player()` /
`fishingHook()` / `eventFishingState()` and the hook readings,
with `eventEntity()` added on the two catch events; inventory
click / drag expose `eventInventory()` and their slot / cursor
values; the builtin completion events expose their payload
readers (`wsId()` / `wsMessage()`, `timerId()`, the placeholder
parts, `http…()` / `cf…()` readers, `resourcePackStatus()`).
A periodical (`every`) callback receives an empty context,
matching its no-event-value semantics. `examples/eventctx.ts`
exercises the core events and carries the compile-time
negative checks as suppressed type errors.

## Commands

`command(name, args, body, options?)` — any number of typed
arguments (see **Command definitions** below for the full
semantics). `args` is either one legacy argument type
(`"text"`, `"player"` or `"integer"`, always optional, with an
optional boolean fourth argument) or a list of `cmdArg(type,
optional?)` specs. Optional arguments emit as `[<type>]`,
required ones as `<type>`. The body becomes the `trigger:`
section.

## Effects (statements)

| TypeScript                                        | Skript                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `send(target, message)`                           | `send "<text>" to <target>` (any expression; text emits quoted, other expressions bare) |
| `broadcast(message)`                              | `broadcast "<text>"` (any expression)                                                   |
| `executeConsoleCommand(command)`                  | `execute console command "<text>"` (any expression; see below)                          |
| `give(target, itemName, amount)`                  | `give <amount> <item> to <target>`                                                      |
| `teleport(target, location)`                      | `teleport <target> to <location>`                                                       |
| `set(variable, value)`                            | `set {var} to <value>`                                                                  |
| `add(variable, value)`                            | `add <value> to {var}`                                                                  |
| `ifElse(cond, then, else?)`                       | `if <cond>:` … `else:` (a boolean expression as `cond` emits as `<expr> is true`)       |
| `when(cond, ...body)`                             | `if <cond>:` … (sugar for `ifElse(cond, body)`)                                         |
| `unless(cond, ...body)`                           | sugar for `ifElse(not(cond), body)` — lowered through `not`, never an empty-then `if`   |
| `stopIf(cond)`                                    | `if <cond>:` / `stop` (sugar for `ifElse(cond, [stopTrigger()])`)                       |
| `loopPlayers(body)`                               | `loop all players:`                                                                     |
| `listAdd(list, value)`                            | `add <value> to {list::*}`                                                              |
| `listRemove(list, value)`                         | `remove <value> from {list::*}`                                                         |
| `deleteVar(target)`                               | `delete {var}` / `delete {list::*}`                                                     |
| `loopList(list, body)`                            | `loop {list::*}:`                                                                       |
| `loopTimes(count, body)`                          | `loop <n> times:`                                                                       |
| `loopRange(from, to, body)`                       | `loop numbers from <a> to <b>:`                                                         |
| `whileLoop(cond, body)`                           | `while <cond>:` (leaf conditions only, see below)                                       |
| `wait(amount, unit)`                              | `wait <n> ticks` / `seconds` / `minutes`                                                |
| `returnValue(value)`                              | `return <value>` (inside `defineFunction`)                                              |
| `stopTrigger()`                                   | `stop` (early exit from a trigger or function)                                          |
| `callStmt(name, ...args)`                         | `<name>(<args>)` as a bare statement                                                    |
| `cancelEvent()`                                   | `cancel event` (in a cancellable event handler)                                         |
| `uncancelEvent()`                                 | `uncancel event`                                                                        |
| `setDamage(value)`                                | `set damage to <value>` (inside `onDamage`)                                             |
| `setSmeltedItem(item)`                            | `set the smelted item to <item>` (inside `onSmelt`)                                     |
| `replaceAllIn(var, find, repl, caseSensitive?)`   | `replace all <find> in {var} with <repl>` (`with case sensitivity` when asked)          |
| `replaceFirstIn(var, find, repl, caseSensitive?)` | `replace first <find> in {var} with <repl>`                                             |

**Console command execution** (`executeConsoleCommand`,
ext-console U1): runs a command string as the server
console. This is the subset's **last resort** — a temporary
fill for functionality the subset does not cover — not a
replacement for dedicated builders. The command runs with
**full console permissions**: any string a player can
influence (a command argument, chat text, a variable they
control) becomes a console command with no permission
check of its own, so scripts must treat the input as
trusted or sanitize it themselves. The command's feedback
goes to the console / server log, not to the player who
triggered it, and the statement yields no result value —
there is no success / failure read-back in either runtime.
A leading `/` is accepted (the original's own examples
write `"/stop"`); the engine strips exactly one leading
slash before dispatching. A missing or empty command is a
no-op, and an unknown command does not stop the trigger
(all probed against the real Skript 2.17.1). A malformed
known command does not stop the trigger either (probed
with `setworldspawn 0 61 133 180`, which Paper rejects as
incomplete — `Incomplete (expected 2 coordinates)`):
Skript logs `Failed to execute command: …` at INFO and
execution continues with the next statement. A plugin
command whose executor throws (probed with a throwaway
plugin throwing both a `RuntimeException` and a
`CommandException`) likewise leaves the following
statements running, with Paper itself logging the
exception. The engine mirrors this: it catches
`Exception` (never `Error`) around the dispatch only —
never around the following statements — logs one warning
naming the command and the root cause, and continues. For a
malformed command that line is all; for any other failure the
engine logs the exception with its stack trace too, because
Paper does not always log it: probed on the engine, a
throwing plugin command run from a periodical left no trace
of Paper's own, while one run from a command was logged by
Paper itself (other events were not probed). The probed
syntax family: `execute console command %text%` (the form
this builder emits), `make console execute [command]
%text%` and bare `execute command %text%` all parse and
run as console; the player form `make %player% execute
command %text%` also exists in the same family but is
deliberately **not** offered — this subset's scope is
console execution only, and the console forms stand alone
without it. No `as op` suffix parses on any of these
forms in 2.17.1 (probed on the console and player forms
alike). `examples/consolecmd.ts`
exercises the fixed, slashed and argument-built forms,
plus a malformed command followed by another statement,
and `examples/behavior/consolecmd.behavior.ts` asserts the
identical console `say` broadcasts and the continuation
after the malformed command under both runtimes.

Inside a `command()` body, a dispatched command does not run
at once: Paper holds it back until the body ends or reaches a
`wait`. `setBlockAt` after a `setblock` of the same position
is therefore overwritten by it. In a periodical, in an
`onJoin` body, and after a `wait`, commands run in place.
(Probed with the same result under Skript 2.17.1 and the
engine on Paper 1.21.11, the outer command typed on the
console and by a player; other events were not probed.
`examples/behavior/consolehold.behavior.ts` pins the order
in a command typed by a player.)

## Expressions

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
error.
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
with no numeric candidate the result has no value.

`round` rounds in three regimes, by its places argument
(which defaults to 0; a missing or non-number places counts
as 0, and a fractional places truncates toward zero, so
`round(1.2345, 2.9)` rounds at 2 places). At 0 places — and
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
the wrapping; this was caught by the behavior-test stage described
below, not by load checks.

## Conditions

| TypeScript                                        | Skript                                    |
| ------------------------------------------------- | ----------------------------------------- |
| `hasPermission(target, "node")`                   | `<target> has permission "node"`          |
| `hasItem(target, item)`                           | `<target> has <item>`                     |
| `canHoldItem(target, item)`                       | `<target> can hold <item>`                |
| `isOp(target)`                                    | `<target> is op`                          |
| `equals(a, b)`                                    | `<a> is <b>`                              |
| `notEquals(a, b)`                                 | `<a> is not <b>`                          |
| `greaterThan(a, b)`                               | `<a> is greater than <b>`                 |
| `greaterOrEqual(a, b)`                            | `<a> is greater than or equal to <b>`     |
| `lessThan(a, b)`                                  | `<a> is less than <b>`                    |
| `lessOrEqual(a, b)`                               | `<a> is less than or equal to <b>`        |
| `contains(a, b)`                                  | `<a> contains <b>`                        |
| `startsWith(t, prefix)`                           | `<t> starts with <prefix>`                |
| `endsWith(t, suffix)`                             | `<t> ends with <suffix>`                  |
| `eventCancelled()`                                | `event is cancelled`                      |
| `isSet(target)`                                   | `<target> is set`                         |
| `chance(p)`                                       | `chance of <p>`                           |
| `and(c1, c2, ...)` / `or(c1, c2, ...)` / `not(c)` | lowered to nested `if`/`else` (see below) |
| a boolean expression (`CondLike`)                 | `<expr> is true` (see below)              |

Comparison semantics (verified against the real Skript 2.17.1,
not assumed): text equality is **case-insensitive**; a value is
never equal to a value of a different type (the number `1` is not
equal to the text `"1"`); a _missing_ value (an unset variable)
is not equal to anything — not even to another missing value —
and inequality is the exact negation of equality, so an unset
variable _is_ "not 0". Ordering compares numbers only: ordering
a text, or mixing types, is false, and the negated ordering forms
are exact negations too (an incomparable pair _is_ "not greater
than"). The engine jar implements the same semantics natively.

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
build fails with an explicit error, and `whileLoop` rejects a
negated chance head outright. (The original itself would
accept an empty `if chance ...:` section with only a load
warning, which could encode the negation; skript-ts chooses
the explicit build error over emitting warning-generating
output.)

## Lists, loops, while and wait

List semantics (verified against the real Skript 2.17.1 with
probe scripts, not assumed). A list is not a separate value: it is
the set of `{name::<index>}` entries in the ordinary variable
store, so lists persist exactly like scalars (in the engine, as
individual `name::index` keys in `variables.json`).

**What a variable keeps across a restart** (each kind stored in a
scalar or a list element of the real Skript 2.17.1, server
stopped and booted again; the engine does the same):

| Value                                                               | After the restart           |
| ------------------------------------------------------------------- | --------------------------- |
| text, number, boolean, item, location, timespan, date, world, block | the same value              |
| `NaN`, `Infinity`, `-Infinity`                                      | the same value              |
| player — online, dead, in another world, or never seen              | the player, by UUID (below) |
| any other entity, alive or dead, dropped items included             | not set                     |
| inventory                                                           | not set                     |

- **A stored player is a reference by UUID.** While that player is
  online the variable is that player: it equals them, and messages
  and health work, also after they reconnect. After a restart, while
  they are offline, it is an offline player: text and `nameOf` give
  the name, `locationOf` is where they left, and `healthOf` has no
  value. For a player the server has never seen, text gives the UUID
  and `nameOf` has no value. Without a restart, a player who quits
  stays in the variable as the player object that left (its type is
  still `player`) until they reconnect. `equals` compares who it is:
  the same person is equal whether connected or not.
- **An entity is lost even if it is still in the world** after the
  restart. To find it again, store its location or tag it
  (`addEntityTag`).
- **Losing one value never affects the others.** Skript warns when
  a script is loaded ("an entity cannot be saved"), and only where
  it can see the type; `verify` counts that warning as a failure.
  The engine warns when it first saves such a value, once per
  variable name (all elements of a list share one warning). This
  covers its runtime-only values as well: `dataSource()`, paint
  shapes and fills, and boss bars without a key. A location with a
  `NaN` coordinate is not kept either (not measured on
  Skript).

- **A location, world or block whose world is not loaded when the
  server starts** is not set, also after the world is loaded later
  (measured: Skript the same). Skript then deletes it for good. The
  engine keeps it in `variables.json` unchanged, so it is back once
  the server starts with that world; the log counts such entries.
  Damaged entries are kept in the same way. Setting or deleting the
  variable, or deleting its list, replaces the kept entry; `listAdd`
  leaves its index alone.

`examples/varrestart.ts` stores such values and its behavior suite
restarts a server in both runtimes.

- **Index identity**: for indices computed by an expression, the
  number `5` and the text `"5"` are the _same_ entry — identity is
  by string form. Variable names and text indices are
  case-insensitive (stored lowercased).
- **Iteration order**: text indices first (numeric-looking texts
  ordered by value, then the rest alphabetically), then numeric
  indices ascending. `loopList` sets both `loopValue()` and
  `loopIndex()`; rendered as text, an index appears in its plain
  form (`color`, `1`).
- **`listAdd`** appends at the smallest unused positive integer
  index. Deleting an index leaves a **hole** — entries are never
  renumbered. `deleteVar(listVar(name))` clears the whole list;
  deleting the bare `{name}` variable does not.
- **`listRemove`** deletes only the _first_ matching element (in
  iteration order), using the phase-11 equality rules.
- **`sortedList(list)`** (`sorted <list>`, feedback C5) yields the
  list's entries sorted ascending, like `listSize` over any
  list-valued expression (a list variable, a local list, a
  `splitText` result, a function call, ...). Probed against the
  real Skript 2.17.1: homogeneous lists only — all-number lists
  sort ascending numerically (`3, 1, 2` → `1, 2, 3`), all-text
  lists sort ascending case-insensitively (`banana, Apple,
  cherry` → `Apple, banana, cherry`), and anything else — a
  mixed number/text list, items, players, an empty list — yields
  no value. Descending order is not part of this addition: no
  reversed / descending form is offered.
- A list used as text joins as `a, b and c` (`a and b` for two, the
  element itself for one). A missing value inside a string renders
  as `<none>` — this applies to unset scalars and missing indices
  too, in both runtimes.

Multi-level indices (ext-varindex; probed against the real
Skript 2.17.1): `variable(name, i1, i2, ...)` addresses the
nested entry `{name::%i1%::%i2%::...}`. Every segment goes
through the ordinary index rules independently — string-form
identity per segment (the number `5` and the text `"5"` are the
same segment), case-insensitive text segments, and a player
segment keys by UUID in the engine. A node can hold a scalar
value and children at the same time: `{vi::%a%}` and
`{vi::%a%::%b%}` coexist independently. The `{name::*}` view
(`listVar`, `listSize`, `loopList`, list-as-text) sees only the
node's **direct scalar children**: a deeper entry is invisible
to its grandparent's `::*`, and a child node that has children
but no scalar value of its own does not appear in the parent's
list at all (so with only `{vindex::"a"::"b"}` and
`{vindex::"d"}` set, `size of {vindex::*}` is 1). There is no
builder for a prefixed list (`{name::%a%::*}`) in this slice —
multi-level entries are addressed individually, and
`deleteVar(listVar(name))` still clears the whole subtree at
every depth. Deleting one indexed variable
(`deleteVar(variable(name, a, b))`, or `delete {name::%a%}` in
the original) removes only that node's own scalar value, never
its children. Local variables behave the same way inside a
frame (`localVar(name, i1, i2, ...)`).
One Skript-mode caveat, pinned by verify: a multi-level
variable whose segments are string **literals** does not parse
inside string interpolation under Skript 2.17.1
(`%{vindex::%"a"%::%"b"%}%` is a load error); expression
segments (variables, arguments, player, ...) interpolate fine,
and literal segments are fine in value positions. The engine
has no such restriction.
`examples/varindex.ts` + `examples/behavior/varindex.behavior.ts`
pin all of this under both runtimes.

Loop forms: `loopTimes` counts `loopValue()` from 1 to the count
(a fractional count floors) and has **no** `loopIndex()` — Skript
rejects it there ("There's no loop that matches 'loop-index'"),
and the player loop is the same; only the list loop provides an
index. `loopRange` is inclusive and descends when the start is
greater than the end (`numbers from 4 to 2` yields 4, 3, 2).

`whileLoop` re-evaluates its condition before every iteration.
The head accepts a leaf condition or `not(leaf)` only: a `while`
head cannot be lowered to control flow the way an `if` can, and
Skript has no textual conjunction (the phase-11 finding), so the
builder rejects `and`/`or`/`not` of a composite at build time.
A boolean expression is accepted as the head too: it lowers to
the leaf `equals(expr, true)` (see _Conditions_ above), emitted
as `while <expr> is true:`.

`wait` suspends the rest of the trigger: everything after it —
the remainder of enclosing blocks, the remaining iterations of an
enclosing loop, the statements after the loop — runs after the
duration, in order. In Skript this is the runtime's own delay
behavior; the engine implements the same continuation semantics
on the Bukkit scheduler. Amounts may be fractional (`wait 0.5
seconds`); units are `ticks`, `seconds` and `minutes`.

## Variable handles

Typed handles are pure API sugar over the variable builders —
they centralize the key construction for one variable name and
build exactly the same AST, so there is no new `.sk` form and
no runtime difference.

`playerVar(name)` (feedback E6) handles one player-indexed
global variable. The player expression passed to each method
is the index — the per-player slot:

| TypeScript                              | Equivalent builder form                 |
| --------------------------------------- | --------------------------------------- |
| `playerVar(name).of(player)`            | `variable(name, player)`                |
| `playerVar(name).set(player, value)`    | `set(variable(name, player), value)`    |
| `playerVar(name).add(player, value)`    | `add(variable(name, player), value)`    |
| `playerVar(name).remove(player, value)` | `remove(variable(name, player), value)` |
| `playerVar(name).delete(player)`        | `deleteVar(variable(name, player))`     |

Multi-level form (ext-varindex): extra index expressions
after the player (for `playerVar`) or before the value (for the
writing methods) build the multi-level variable on top of the
same semantics — `playerVar(name).of(player, skill)` is
`variable(name, player, skill)`, `.set(player, skill, value)`
is `set(variable(name, player, skill), value)`, and
`.delete(player, skill)` deletes that one slot. The typed
overloads accept up to three extra segments; `variable()` /
`localVar()` themselves are unlimited.

`localHandle(name)` (feedback E7) handles one local variable,
for use inside a trigger or a `defineFunction` body:
`get()` is `localVar(name)`, and `set(value)` / `add(value)` /
`remove(value)` / `delete()` are the corresponding statements
over `localVar(name)`. With indices, `get(i1, i2)` is
`localVar(name, i1, i2)`, the writing methods take the indices
before the value (`set(i1, value)`), and `delete(i1)` deletes
one indexed slot.

The writing methods accept an `Expr` or a plain string /
number / boolean literal, which is normalized (`str()` /
`num()` / `bool()`); an `Expr` passes through unchanged. Both
constructors reject an empty name with a RangeError at the
definition site (`variable()` itself performs no name check;
`localVar()`'s non-empty rule is applied eagerly).

Keying note: in the engine, a player used as a variable index
keys by the player's **UUID** (feedback B6), so a handle's
slots survive a rename. Skript mode emits the same
`{name::%player%}` text, and the player index expands per the
server's Skript configuration (its "use player UUIDs in
variable names" setting). `examples/varhandles.ts` shows an
economy flow built on both handles.

`uuidOf(player)` (feedback B6-3) reads a player's UUID as a
text value, in both runtimes: the engine reads the player's
UUID directly, and Skript mode emits the original's
`uuid of %player%` (probed against the real Skript 2.17.1 —
the form parses and yields the same hyphenated lowercase
UUID string the engine produces). A non-player target has
no value. Because the result is plain text it also works as
a variable index, addressing the same entry a player index
addresses under UUID keying. `examples/uuidof.ts` exercises
it as a value and as an index, and
`examples/behavior/uuidof.behavior.ts` pins both under both
runtimes.

## Method chains (feedback E8)

`ExprChain` (in `src/chain.ts`) is an additive wrapper for
writing expressions in read → transform → compare order
instead of the functional builders' inside-out order. It
builds exactly the same AST nodes — there is no new `.sk`
form, no IR change and no runtime difference — and
`tests/chain.test.ts` pins chain-built and function-built
programs to identical IR and identical `.sk` output.

- **Entry.** `x(expr)` wraps any expression; `xValue(value)`
  also accepts a plain string / number / boolean literal
  (normalized exactly like a `Value` position). Handle reads
  enter through `xPlayerVar(handle, player)` and
  `xLocal(handle)` — standalone functions over the handles'
  existing read methods, not new handle methods, so `api.ts`
  and `chain.ts` never import each other. The motivating flow
  is `xPlayerVar(playerVar("mining_level"), player()).gte(10)`,
  which builds `greaterOrEqual(variable("mining_level",
  player()), 10)`.
- **Return convention.** A method that builds an expression
  returns a new `ExprChain`, so it chains further; a method
  that builds a condition (`eq` / `neq` / `gt` / `gte` / `lt` /
  `lte`, `isSet()`, `contains()`, `startsWith()`, `endsWith()`)
  returns the `Cond` itself — terminal, because conditions do
  not chain into expressions in this subset. `unwrap()` (or
  the readonly `.expr`) extracts the plain `Expr` where an
  expression position needs one (`set()`, `fmt()`, ...). The
  wrapper is a class, never an `Expr`: AST nodes stay plain
  objects, and passing a chain where an `Expr` belongs is a
  compile error until it is unwrapped.
- **Methods.** Arithmetic: `plus` / `minus` / `times` /
  `dividedBy` / `remainder`. Text: `length()`, `upper()` /
  `lower()` (also spelled `upperCase()` / `lowerCase()`),
  `substring(from, to)`, `first(n)`, `last(n)`, `charAt(i)`,
  `colored()` / `formatted()` / `uncolored()` /
  `unformatted()`, `split(delim, caseSensitive?)`,
  `join(delim?)`, `size()`. Math: `floor()` / `ceil()` /
  `abs()` / `sqrt()` / `round(places?)`, `min(...others)` /
  `max(...others)` (the wrapped value is the first candidate).
  Reads over the wrapped value as target: `health()` /
  `maxHealth()` / `foodLevel()` / `saturation()` /
  `gameMode()` / `experience()` / `level()`, and the generic
  `type()` / `name()` / `amount()` / `lore()` / `uuid()` /
  `tool()` / `offHandTool()` / `world()` / `location()` /
  `x()` / `y()` / `z()`. Every method is a one-line delegation
  to the existing builder of the same meaning; literal
  arguments are accepted wherever the builder takes a `Value`.
- **Brands.** The chain is generic over the wrapped node's
  type: `x(player())` is `ExprChain<PlayerExpr>` and its
  `unwrap()` is a `PlayerExpr`, so a branded value keeps its
  T1 brand through the entry and back out. Transforming
  methods return the chain of their builder's branded return
  type where the builder has one — `location()` returns
  `ExprChain<LocationExpr>`, `health()` `ExprChain<NumExpr>`,
  `tool()` `ExprChain<ItemExpr>`, `world()`
  `ExprChain<WorldExpr>`, the text transforms
  `ExprChain<TextExpr>`, and so on — and `ExprChain<Expr>`
  where the result kind is mixed or a list (`plus()`,
  `split()`). The read methods stay permissive about the
  wrapped value's kind: they widen it to a plain `Expr` before
  delegating, so a chain never refuses a value the functional
  builders would have accepted unbranded.

`examples/chain.ts` writes one program twice — chained and
functional — and the golden fixture `tests/fixtures/chain.sk`
plus the identity tests in `tests/chain.test.ts` pin the two
forms to the same output.

## Custom functions

`defineFunction(name, params, returnType, body)` defines a
function; `param(name, type, default?)` declares a parameter.
Types are `number`, `text`, `boolean`, `player`, `location`,
`object` and their plurals (`numbers`, `texts`, ...), plus the
singular-only gameplay types `block`, `item` and `entity` (see
_Gameplay events_ below). A plural
parameter must be last, and at most one is allowed (the builder
enforces both). `returnType` is one of the same type names, or
`null` for a void function. Inside the body, parameters and
locals are `localVar(name)` / `localList(name)` (`{_name}`,
`{_name::*}`); `returnValue(v)` returns, `stopTrigger()` exits
early, `call(name, ...args)` calls as an expression and
`callStmt(name, ...args)` as a statement. Definitions emit as
Skript `function` sections; the engine registers them from the
IR. Functions are core language — the same script runs under
both runtimes.

**Typed handles: `defineFn`.** `defineFn(name, params,
returnType, body)` runs the same validation as `defineFunction`
and returns a _typed handle_ instead of the bare definition, so
calls through it are checked by the type checker (the string
forms above are unchecked: a misspelled name is just a string,
and `call` / `callStmt` accept any expressions in any count).
`param()` carries its type as a literal, and a handle call's
arguments are a mapped tuple over the parameters' type literals:

- `handle.definition` is the `TopLevel` definition
  `defineFunction` produced. `script()` accepts handles directly
  wherever a definition belongs — it unwraps `.definition` — so
  a handle can be passed to `script()` as-is.
- For a non-void return type the handle itself is callable:
  `handle(...args)` builds the same call expression as
  `call(name, ...args)`. For a void function the handle is **not**
  callable as an expression at the type level; only `.stmt` and
  `.definition` exist on it.
- `handle.stmt(...args)` builds the `callStmt(name, ...args)`
  statement, for void and value functions alike.
- Argument kinds follow the declared type: a `number` parameter
  takes a JS number or an expression, `text` a string or an
  expression, `boolean` a boolean or an expression (the JS
  primitives are normalized to number / text / boolean literals),
  every other singular type an expression only, and a plural
  parameter one expression or an array of expressions (flattened
  into the call's arguments, so a plural call through a handle
  reads `f([a, b])` where `call("f", a, b)` spreads them). A
  plural `numbers` parameter also takes JS numbers, alone or in
  the array.
- One argument per declared parameter is the type-level shape.
  At runtime the handle validates the count again (a `RangeError`
  on the wrong arity, for callers that bypass the types), lets
  trailing parameters with defaults be omitted just like a
  `defineFunction` call, and rejects an argument whose JS kind
  does not match its parameter.

`examples/fnhandles.ts` exercises all of this — an
`mmoXp(player, text) :: number` function called through its
handle in expression and statement positions, a void handle used
only via `.stmt`, and a plural parameter passed an array — and
carries the compile-time negative checks (wrong arity, a text
literal in a player slot, a void handle called as an expression)
as suppressed type errors in a never-called function.

**Branded value kinds (feedback T1, fully rolled out).** Every
expression builder whose result kind is semantically determined
returns a phantom-branded expression type. The original five
kinds — `PlayerExpr`, `EntityExpr`, `BlockExpr`, `ItemExpr`,
`LocationExpr` — cover `player()` / `eventPlayer()` /
`loopPlayer()`, `victim()` / `attacker()` / `eventEntity()` /
`hookedEntity()` / `fishingHook()` / `droppedItemEntity()` /
`lastSpawnedEntity()`, `eventBlock()` / `blockAt()` /
`relativeBlock()`, `eventItem()` / `item()` / `smeltedItem()` /
`itemOfEntity()` / `toolOf()` / `offHandToolOf()` / `slotItem()`
/ `eventCursor()` / the item suffixes (`withName` / `withLore` /
`withAmount` / `withEnchantment`, `customItem()`,
`equipmentOf()`), and `locationOf()` / `location()` /
`offsetLocation()` / `eventLocation()` / `borderCenter()`.
The rollout adds `NumExpr` (number literals, the numeric math /
random builders, and every numeric read: health, coordinates,
amounts, counts, indices, timestamps …), `TextExpr` (string /
format literals and every text-valued read or transform:
`chatMessage()`, `nameOf()`, `uuidOf()`, the text operations,
the file / placeholder / http / cf text readers … — `TextExpr`
is now the `"text"` brand itself rather than a structural
extract of the string / format nodes, which could not cover
those other text nodes), `BoolExpr`, `WorldExpr` (`world()` /
`worldOf()`), `InventoryExpr` (`chestInventory()` /
`currentInventoryOf()` / `eventInventory()`), `BossBarExpr`
(`bossBar()` / `keyedBossBar()` / `keyedBossBarOf()` /
`eventBossBar()`), `TimespanExpr` (`timespan()`,
`differenceBetween()`, the fishing wait / bite readings) and
`DateExpr` (`now()`, `dateFromUnix()`). The brand is type-only
(the runtime node, the IR and the emitted `.sk` are unchanged),
and a `PlayerExpr` is accepted wherever an `EntityExpr` is (a
player is an entity), never the other way round. Expressions
whose kind is genuinely mixed or unknown stay unbranded:
variable / list / call / argument / loop reads, `plus()` and
`arith()` (`+` is also text concatenation), the list-returning
builders, the enum-style literals and reads (`typeOf()`,
`gameModeOf()`, `worldWeather()`, `fishingState()` …), and the
runtime-only handle values (`dataSource()`, paint shapes and
fills — the `GuiHandle` family is likewise a separate system,
not a value kind).

Kind-checked positions come in two tiers. **Strict slots** are
the `defineFn` handle parameters: a parameter declared `player`
/ `entity` / `block` / `item` / `location` (or a plural of one)
accepts only expressions of that brand, so passing e.g.
`victim()` (an entity) into a player parameter — which
otherwise fails silently at runtime with an unset argument —
is a compile error; `number` / `text` / `boolean` parameters
(and their plurals) now likewise reject wrongly-branded
expressions while still accepting JS literals, branded reads
and unbranded expressions. **Lenient slots** are the direct
builder arguments whose kind the construct fixes — the
`…ExprInput` types (`EntityExprInput`, `ItemExprInput`,
`LocationExprInput`, `NumExprInput` (plus plain numbers via
`NumArg`), `TextExprInput`,
`WorldExprInput`, `InventoryExprInput`, `BossBarExprInput`,
…): teleport's target and destination, `healthOf`'s target,
the item arguments of `giveItem` / `setBlockAt` / the slot and
inventory operations, `location()`'s coordinates, the world
arguments of the world builders, the boss-bar arguments, and
so on. A lenient slot accepts a correctly-branded expression
or an **unbranded** one (a variable read, a call result — the
compiler cannot see its kind, and existing programs pass those
through these positions), but rejects a **wrongly-branded**
expression and a **Maybe-branded** one (see the event-context
section: a Maybe value may have no value at runtime, so it
fills no definite slot of either tier). Values whose kind the
compiler cannot see are branded explicitly with `asPlayer` /
`asEntity` / `asBlock` / `asItem` / `asLocation` / `asNum` /
`asBool` / `asText` / `asWorld` / `asInventory` / `asBossBar` /
`asTimespan` / `asDate`, identity functions that assert the
provenance. Generic positions (comparisons, `fmt()` parts,
`send()` targets, `set()` values, …) accept every brand
unchanged. `tests/branding.test.ts` pins the positive and
negative cases per boundary.

Semantics (verified against the real Skript 2.17.1 with probe
scripts, in value and string positions alike):

- **Resolution is by signature.** Definition order and file
  order do not matter — a function can be called before its
  definition, across files too. Names are **case-sensitive**.
  Overloads (same name, different parameter types) dispatch by
  the argument types. Skript resolves statically, at parse time:
  a wrong arity, a wrongly-typed literal, or an overload called
  through an untyped variable is a parse error there. The engine
  resolves at runtime by the argument values' types (exact-type
  parameters beat `object`); the observable behavior agrees for
  every program whose argument types are statically known.
- **No conversions.** A value whose runtime type does not match
  its parameter — including a numeric text like `"5"` passed to
  a `number` parameter — is not converted: the parameter is
  simply left unset and the body still runs. (What happens next
  is the body's own semantics: arithmetic over the unset
  parameter applies the missing-operand rule above.) A missing
  value passed explicitly does the same and does **not** trigger
  the parameter's default.
- **Defaults** apply only to omitted trailing arguments. They
  are arbitrary expressions, evaluated at call time _before_ any
  parameter is bound: they can read globals, but they cannot see
  the arguments.
- **Locals are a fresh frame per call**, isolated in both
  directions: a function cannot see its caller's `{_x}`, and its
  own writes never leak back. Nested calls and recursion (which
  works) each get their own frame; globals are shared normally.
  Local lists work like global ones. Function bodies have **no
  event context** — under Skript, `player` inside a function is
  a parse error; the engine's call frames likewise start blank.
- **Return discipline.** `return` requires a value (a bare
  `return` is a parse error under Skript; use `stopTrigger()`).
  A returned value whose runtime type mismatches the declared
  return type makes the call yield _no value_. A value function
  that never returns also yields no value. A plural return type
  wraps a single value into a one-element list and drops
  mismatched elements; assigning a multi-value result to a
  scalar variable yields no value. Whole-list assignment
  (`set(localList("a"), someList)`) replaces the target and
  renumbers to 1..n in iteration order.
- **Plural parameters** accept spread values (`f(1, 2, 3)`), a
  whole list (`f({list::*})`), or a single value; inside, the
  parameter is the local list `{_name::*}`. Calling with zero
  values for a plural parameter does not resolve.
- **A `wait` inside a function detaches the call**: the caller
  resumes the moment the wait starts, a call used as an
  expression yields no value, and the rest of the body continues
  on its own after the delay. A `return` after a wait is a
  **load error** under Skript ("A return statement after a delay
  is useless..."), so loadable programs never contain one; the
  engine accepts the shape and drops the value — the same net
  semantics.

`examples/functions.ts` exercises all of this (a recursive
factorial, defaults, overloads, a plural-parameter sum over a
list-returning function, the mismatch and scope demos, the
detaching wait), and `examples/behavior/functions.behavior.ts`
asserts the identical expectations under both runtimes.

## Gameplay events

The gameplay events are core language: the same script runs
under Skript (as emitted `.sk`) and under the engine jar (which
fires them from its own Bukkit listeners). This slice is the
_unfiltered_ forms; the filtered variants (`on break of
stone:`, `on damage of player by zombie:`) and the next batch
of events are the following section. The generic `on click:`
(the right/left pair covers it) and the block-damage event
(Skript's own docs point at the left-click event for that) are
not included.

Event values (verified against the real Skript 2.17.1 with probe
scripts and the behavior test):

- `eventBlock()` is the block the event is about; a click into
  air has no block. `locationOf(eventBlock())` gives its
  location.
- `eventItem()` is the item in hand for **click** events and the
  item being placed for **place** events. In **break** events it
  is the broken block _in item form_, **not** the tool in hand
  (pinned live: digging grass with a sword in hand reported
  `grass block`). An empty hand means the value is _absent_ —
  inside a string it reads `<none>`, not `air`.
- `toolOf(player())` is the item in the player's **main hand** —
  the tool the event-item of a break is not. It is not an event
  value: it reads the live hand in any context that has a player
  value, so a break handler can write the two apart (the
  behavior test pins it: digging grass with a diamond sword in
  hand reports block item `grass block` and tool
  `diamond sword`). `offHandToolOf(player())` is the same read
  for the **off hand**. An empty hand reads as the `air` item
  here — unlike the event-item above, whose empty hand has no
  value at all: the tool expressions follow Skript's
  player-tool expression, whose empty hand is air (probed on
  the real Skript: an empty hand has a value of type `air`).
  Only a non-player target has no value. The string form is
  the plain `air`: the raw runtimes report the empty hand as
  an amount-0 stack (`0 airs`), and feedback G3 (2026-11-14,
  third batch) had that unified — the engine normalizes the
  hand read to an air item that reads as amount 1, so
  `fmt(toolOf(p))` reads `air`, never `0 airs`.
- In damage events, `victim()` is the entity taking damage and
  `attacker()` the entity that caused it; `attacker()` has no
  value for environmental damage (fall, lava, ...). The bare
  `player()` / `eventPlayer()` are **not defined** in damage
  events — Skript rejects them at parse time ("There's no
  player in an on damage event"), and the engine mirrors that by
  leaving both unset there.
- A **projectile damager resolves to its shooter**:
  `attacker()` is the entity that shot the projectile, never
  the projectile itself (pinned live: a snow golem's snowballs
  and a skeleton's arrows both read the shooter as the
  attacker, the damage header's `by` filter matches the
  shooter, and a death by projectile credits the shooter).
  The engine mirrors this for entity shooters; a projectile
  from a non-entity source (a dispenser) keeps the projectile
  itself as the attacker.
- `damageAmount()` is the event's _current_ amount: it reflects
  `setDamage()` writes made earlier in the same handler. The
  amount itself is the server's computation (a fist hit is `1`
  only at full attack charge), identical under both runtimes
  because the engine reads the same Bukkit event.
- `damageCause()` is the cause as a text. Most causes read as
  their lowercase name (`fall`, `lava`), but Skript's names are
  not a mechanical transform: an entity attack prints as
  `attack` (pinned live), and `FIRE_TICK` reads `burning`. A
  mob's **arrow** hit also reads `attack`, while a snow
  golem's **snowball** hit reads `projectile` (both pinned
  live).
- `cancelEvent()` flags the underlying event cancelled — the
  block stays, the damage is not applied — and
  `uncancelEvent()` undoes a cancellation made earlier in the
  same event. Outside a cancellable event they do nothing.
- An entity used as text reads as its name for players and as
  its type name (`iron golem`, `slime`) for everything else, in
  both runtimes.

Blocks and items are values: `typeOf(v)` yields a value's
Skript type name (`grass block`, `dirt`, `player`, `number`,
...; a missing value has no type), and comparing it against an
`item("...")` literal is the supported way to test what a block
or item is. A block or item used as text reads as that name.
Function parameters and return types accept the singular types
`block`, `item` and `entity` (no plurals in this slice). One
typing quirk, pinned by a load error on the real Skript:
`typeOf(...)` yields a _type value_, not a text — a function
returning it must declare the `object` return type; it still
prints as the type's name inside strings.

`examples/gameplay.ts` exercises all of this — dirt cannot be
broken and stone cannot be placed (both cancelled), clicks are
announced with their block and item labels, and damage is
reported, cancelled for one named bot and halved for another —
and `examples/behavior/gameplay.behavior.ts` drives real bots
through it (digging, placing, clicking, fighting) and asserts
both the messages and the resulting world state (block gone or
still there, health lost or not) under both runtimes.

## Event filters and more events

The filtered event forms are core language too, along with
the clicked-entity value and five more events — pickup, drop,
respawn, and bed enter/leave. Everything below was verified
against the real Skript 2.17.1: the header shapes by probe
scripts at load time, the matching by watching sandbox mobs
hurt each other, and the full set by a mineflayer behavior
test under both runtimes.

**Filters.** A filter is a trailing options object on the
event builders. Skript's filtered headers are _literal type
lists_ in the script text, not runtime expressions, so the
filter values are the type **names** as plain strings — one
name or an array — never expressions (an expression would
falsely promise that variables work in a header). The slots
are named after the header positions:

- `onBlockBreak(body, { block })` / `onBlockPlace` — the
  `of` slot: `on block break of stone or cobblestone:`.
- `onDamage(body, { victim, attacker })` — `of` and `by`:
  `on damage of player by zombie:`. Either side may be
  filtered alone — a by-only header (`on damage by zombie:`)
  parses and works, which the probe pinned before the API
  allowed it.
- `onRightClick` / `onLeftClick(body, { block, entity, item })`
  — `on` (clicked block _or_ clicked entity; both together
  are rejected) and `with` (the item in hand):
  `on right click on villager:`, `on left click with stick:`.
- `onPickup` / `onDrop(body, { item })` — `on pick up of
  wheat:`, `on drop of egg or compass:`.

Matching is by Skript type name — the same names `typeOf()`
prints and `item("...")` literals use (`stone`,
`grass block`, `zombie`, `player`); a list joins as `a or b`
or `a, b or c` in the header. Every slot present must match,
and a slot whose value the event does not have never matches:
an attacker filter stays silent for fall damage, a block
filter for an air click. The engine evaluates the same rule
over its Bukkit values when an event fires.

**Clicked entity.** `clickedEntity()` is the entity a right
click interacted with (`clicked entity` in Skript), with no
value for block or air clicks. Right-clicking an entity has
no clicked block; the hand item is still `eventItem()`.

**The new events** are the _player_ forms, like Skript's bare
headers — verified live that the bare `on pick up` /
`on drop` do **not** fire for mobs (a zombie taking wheat
fired only Skript's explicit `entity pick up` variant, which
is not in this subset), so the engine does not dispatch
non-player pickups either:

- `onPickup` — a player picks up an item. `eventItem()` is
  the stack; `cancelEvent()` refuses the pickup.
- `onDrop` — a player drops an item. `cancelEvent()` keeps
  the item in the inventory (the behavior test tosses the
  same compass twice to prove it never left).
- `onRespawn` — a player respawns. **Not cancellable**:
  Skript rejects `cancel event` inside it at parse time.
- `onBedEnter` / `onBedLeave` — `eventBlock()` is the bed;
  entering is cancellable, leaving is not.

Fishing is deliberately not here: Skript 2.17 splits it into
state sub-events (cast / caught / hooked / bite / escape /
...), a design surface of its own, and its bite timing is
random, which makes for flaky behavior tests. Death filters
(`on death of zombie:`) are also not included: the subset's
death event is player-only while Skript's covers any entity,
so a victim filter would promise semantics the engine half
cannot have. **Update (generalized events, below):** both
gaps are closed — death is generalized to every entity with
its victim filter, the entity pickup/drop forms exist, and
the fishing family is in, with the random bite timing tamed
by the test design described there.

`examples/events2.ts` exercises all of it — filtered breaks,
places, clicks and damage reports, wheat pickups singled
out, an undroppable compass, respawns and bed use — and
`examples/behavior/events2.behavior.ts` drives a bot through
it under both runtimes.

## Event cancellation state and handler priority

Core language, like everything above: the same script runs
under Skript and under the engine. Everything here was
probed against the real Skript 2.17.1 (six one-level damage
handlers, with and without a cancelling handler among them,
a dedicated probe for the undeclared handler's dispatch
slot, plus parse probes for the header shapes).

**Reading the state.** `eventCancelled()` is the condition
`event is cancelled` (native negation `event is not
cancelled`; the `the event is cancelled` spelling also
parses but is not emitted). It is a leaf condition, so it
works in `ifElse`, in `and`/`or`/`not` logic, and as a
`whileLoop` head. What it reads is the _live_ state of the
event being handled — which, given the dispatch rule below,
means: **false when the handler starts, true after the
handler itself calls `cancelEvent()`, false again after
`uncancelEvent()`**. In an event that cannot be cancelled
(respawn, bed leave) it always reads false — the condition
parses there too — and outside an event (a command, a
function body) the engine reads false.

**Priorities.** Every event builder accepts a `priority`:
the filtered builders carry it in their filter object
(`onDamage(body, { victim: "zombie", priority: "highest" })`),
the unfiltered ones in a trailing options object
(`onJoin(body, { priority: "low" })`). The value is one of
`"lowest" | "low" | "normal" | "high" | "highest" |
"monitor"` — anything else is rejected by the builder (an
unknown level is a parse error in Skript). It emits the
header suffix `with priority <level>`, always **after**
every filter slot: `on damage of zombie with priority
highest:`. With no priority declared the header is exactly
the old form — but read the dispatch note below before
assuming where such a handler runs. There is no
`priority:` section line: that shape is a parse error in
the original.

**Dispatch order and the skip rule.** Handlers for one
event run slot by slot — **lowest → low → normal → high →
highest → monitor** — and handlers in the same slot run in
declaration order (a first join's `firstJoin` and `join`
handlers share one ladder). One probed subtlety decides
where existing code sits on that ladder: **a handler with
no priority declared dispatches in the _high_ slot, not
the normal one** — interleaved by declaration order with
the explicit-`high` handlers. Only an explicit `"normal"`
lands in the normal slot. (Probed directly: an undeclared
handler declared before an explicit-`normal` one still ran
after it, and before an explicit-`highest` one.) And once
the event is cancelled, **no later handler runs at all** —
monitor included. A handler only ever starts while the
event is un-cancelled. That is the mechanic behind the
safe-zone pattern from real server work: put the guard
that cancels at an early priority (`lowest`, `low` or
`normal` — all ahead of the high slot where undeclared
handlers sit) and the XP/reward handler at `highest` or
`monitor`, and a cancelled hit never reaches the reward
handler — no per-module area checks needed. (Reading
`eventCancelled()` at the top of the late handler and
stopping is the belt-and-braces form; the skip rule is what
actually closes the hole.) A handler body suspended by a
`wait` is the one exception to reason about: the remaining
handlers start while it waits, as under Skript, so a cancel
issued only after a wait cannot hold them back.

**One recorded divergence (cross-plugin interleaving).**
Skript registers each trigger as its own Bukkit listener at
the trigger's priority, so its handlers interleave with
_other plugins'_ listeners phase by phase. The engine
dispatches its whole handler set from its own listeners,
which are registered at Bukkit's default (normal) priority:
priorities order the script's handlers among themselves,
and the skip rule applies inside that set — including the
case where the event arrives already cancelled by an
earlier-phase plugin, in which case no handler runs — but
relative to other plugins the engine acts as one
normal-phase listener. A protection plugin that cancels at,
say, the high phase therefore cannot hold back engine
handlers the way it holds back a high-priority Skript
trigger.

`examples/priority.ts` exercises all of it — eight damage
handlers declared out of order around a low-priority guard
that cancels hits on one named bot, including an undeclared
handler pinning the high-slot rule — and
`examples/behavior/priority.behavior.ts` asserts the exact
broadcast sequence per victim (and the guarded bot's
untouched health) under both runtimes.

## More events (feedback D)

Six more event builders, all taking the standard
`(body, options?)` shape (a priority rides in the options
object, as with every unfiltered builder). The five core
headers were probed live against the real Skript 2.17.1 —
`on consume:`, `on craft:`, `on inventory drag:`,
`on projectile hit:` and `on toggle sneak:` all parse —
and the same scripts run under the engine jar from its own
Bukkit listeners.

- `onConsume` — a player consumes an item (eats or
  drinks; Bukkit `PlayerItemConsumeEvent`). `player()` is
  the consumer, `eventItem()` the consumed stack.
  **Cancellable**: cancelling leaves the item uneaten.
- `onCraft` — a player takes a crafted result out of a
  crafting inventory (Bukkit `CraftItemEvent`).
  `player()` is the clicking player, `eventItem()` the
  crafted result, `eventInventory()` the crafting
  inventory. **Cancellable**.
- `onInventoryDrag` — an inventory drag (Bukkit
  `InventoryDragEvent`); `player()`, `eventInventory()`
  and the drag values documented with the GUI slice above
  (`eventItem()` is the post-drag cursor — see the phase
  28 notes). **Cancellable**. The builder predates this
  batch and originally took no options; it now accepts
  the standard options object like the other builders.
- `onProjectileHit` — a projectile hits something
  (Bukkit `ProjectileHitEvent`). `attacker()` is the
  shooter when it is an entity (no value for a dispenser
  shot), `victim()` the hit entity (no value for a block
  hit), `eventBlock()` the hit block (no value for an
  entity hit). **Not cancellable** in Bukkit, so no
  cancellable is packed and a `cancelEvent()` in the
  handler is a no-op — the `onRespawn` precedent.
- `onToggleSneak` — a player starts or stops sneaking
  (Bukkit `PlayerToggleSneakEvent`); fires on both
  transitions. `player()` only. **Cancellable**:
  cancelling keeps the previous sneak state.
- `onSwapHand` — a player swaps their main-hand and
  off-hand items (Bukkit `PlayerSwapHandItemsEvent`).
  `player()`, and `eventItem()` is the item moving
  **into** the main hand. **Cancellable**. **Engine-only**:
  the swap-hand event exists in Skript under no spelling
  (`on swap hand`, `on item swap`, `on hand swap`,
  `on swap`, `on offhand swap` were all tried and
  rejected), so it is registered in `ENGINE_ONLY_EVENTS`
  and scripts using it deploy IR-only, per the
  established mechanism.

`examples/events4.ts` exercises the five core events (plus
a `/ev4open` GUI command the drag test uses), and
`examples/behavior/events4.behavior.ts` drives a bot
through sneak toggles, a table-free planks craft, a GUI
drag and a skeleton's arrows under both runtimes. Consume
is covered by the golden fixture and load checks only:
mineflayer bots spawn with full hunger and vanilla
refuses to eat at full hunger, so no bot action drives
it; swap hand likewise has no bot action (mineflayer
exposes no swap-hands control) on top of being
engine-only.

## Text operations

Texts are core language: the same script runs under Skript
(as emitted `.sk`) and under the engine jar. Every semantic
below was probed against the real Skript 2.17.1 (see the
development log) — several differ from the "obvious" behavior:

- `textLength(t)` counts UTF-16 code units (an emoji counts
  2), like Java strings. A missing text yields no value; an
  empty text has length 0.
- `substring(t, from, to)` is 1-based and inclusive at both
  ends. The range is _fitted_: `from` is clamped up to 1 and
  `to` down to the length, and when the fitted `from` exceeds
  the fitted `to` the result is **no value** (not an empty
  text, never swapped). `firstChars(t, n)` / `lastChars(t, n)`
  are the same rule with the other end pinned, so a count of
  0 or less yields no value. `charAt(t, i)` is strict instead:
  an index outside 1..length yields no value, and the result
  is a single UTF-16 code unit.
- `upperCase(t)` / `lowerCase(t)` convert case; a missing
  text yields no value. The single-text operations map
  element-wise over a list of texts, like the original's
  plural forms.
- `splitText(t, delim[, caseSensitive])` yields a **list**:
  the delimiter matches literally (never a regex) and
  case-**insensitively** by default; the trailing empty part
  is kept (`a,b,,c,` → 5 parts); an empty text is one empty
  part; an empty delimiter yields one part per character
  plus a trailing empty part; a missing text yields no
  values. The result composes with the list machinery —
  assign it to a list variable to loop it (with
  `loopIndex()`), size it, or read its entries, exactly like
  a list built by hand. (In Skript itself, `size of` and
  `loop` also accept a split directly — a loop over a split
  has no loop-index there; this subset keeps sizes and
  loops list-variable-shaped.)
- `joinText(list[, delim])` concatenates a list's **text**
  elements (players count as their name). Numbers and other
  non-text elements are **skipped**, not converted — joining
  `(1, "x")` yields `"x"`. An empty remainder yields no
  value; the default delimiter is `""`. A split result can
  be joined directly: `joinText(splitText(t, str(",")),
  str("+"))`.
- `contains(a, b)`: for texts, a case-**insensitive**
  substring test (an empty part is always contained); for a
  list container, element membership under the comparison
  rules. `startsWith` / `endsWith` are case-**sensitive** —
  the asymmetry is the original's own, pinned by probes.
  Missing operands are false. All three are leaf conditions
  with native negated forms, so they work in `whileLoop`
  heads too.
- `replaceAllIn(var, find, repl[, caseSensitive])` /
  `replaceFirstIn(...)` rewrite the text a scalar variable
  holds: literal, case-insensitive matching by default; an
  empty search text inserts the replacement at every gap
  (all) or at the start (first); a missing or non-text
  target is left untouched.
- Colors: `colored(t)` / `formatted(t)` parse `&` codes
  (including the `&x` hex sequence) and the named
  MiniMessage-style tags (`<red>`, `<bold>`, closing tags,
  `<reset>`) into formatting; `uncolored(t)` /
  `unformatted(t)` strip **all** formatting codes (colors
  and styles alike). Unknown tags, stray closing tags and
  the `&#RRGGBB` form stay literal. String literals are
  parsed the same way in both runtimes — Skript 2.17 reads
  literals as text components, and the engine converts
  literals to §-coded strings — while values that arrive at
  runtime (chat text, computed strings) keep their raw `&`
  characters until `colored` / `formatted` is applied.
  One model boundary: Skript's texts are components and the
  engine's are §-coded strings. Plain-text behavior and the
  formatting a player sees agree, and a parsed value
  compares equal to the equivalent § literal in both
  runtimes (the `/paeq` and `/fmteq` commands of the sample
  pin this), but an expression that _counts_ § characters —
  the length of a color-coded chat message, say — can
  differ, because a component has no § characters to count.

`examples/text.ts` exercises all of it — a shout command
with a `!` prefix rule, character surgery, CSV splitting and
joining, text checks, replace demos and the paint commands —
and `examples/behavior/text.behavior.ts` asserts the
observable behavior under both runtimes.

## Items, inventories and GUIs

Items, inventories and GUIs are core language: the same
script runs under Skript (as emitted `.sk`) and under the
engine jar. Every semantic below was probed against the
real Skript 2.17.1 (console probes plus a mineflayer bot
clicking through a live GUI; see the development log):

- **Type-name validation (feedback A7)**: `item(name)`
  takes `ItemName | (string & {})` — the canonical spaced
  lowercase names (the `ItemName` type in
  `src/item-names.ts`, generated from the Paper API
  material list) are offered as editor completions, but
  any string stays legal. At build/verify time the CLI
  checks every `item("...")` (and `give(...)`) literal
  against the canonical Bukkit material names (the list
  in `src/cli/material-names.ts`, generated from the
  Paper API jar). Normalization folds case, underscores
  vs spaces, surrounding whitespace, a leading amount
  (`3 stone`) and a `minecraft:` namespace. A **near miss**
  (edit distance at most 2 after normalization) in `item()`
  is a **build error** that prints the TypeScript call-site location
  recorded by `item()` and a did-you-mean suggestion
  (`"stnoe"` → `"stone"`). In `give()`, or behind a leading
  amount (`3 stones`), a near miss is only a warning with the
  same suggestion. Any other unknown name is a
  **warning only** (the build still exits 0 and the warnings
  ride along in the `--json` result), because Skript resolves
  aliases this list does not know and newer Minecraft versions
  add blocks. A known name with a leading amount also warns:
  Skript reads `3 stone` as a stack of 3, but the engine does
  not resolve it — use `withAmount()`, or the amount argument
  of `give()`. A name Skript would
  resolve can still be a silent no-op under the engine, which
  knows material names only. The engine therefore also logs
  **one warning per distinct name** when a name in a
  paint fill, the paint `replace` option, or
  `setBlockAt` resolves to no material (for the first 256
  names; later ones stay silent) — the operation
  itself stays the documented no-op.

- **Item construction** composes suffixes over any
  item-valued expression: `withName(item, nameText)`,
  `withLore(item, ...lines)` and `withAmount(item,
  countExpr)` — `<item> named <text>`, `<item> with lore
  <a> and <b>`, `<count> of <item>`. The wrappers
  materialize a real stack: a bare item name becomes a
  fresh stack, a stack is cloned and re-meta'd.
  `typeOf` of a meta'd stack is still its material.
- **Item printing**: a stack prints as its type name,
  pluralized with its amount above 1 (`3 diamond
  swords`), plus ` named <name>` when it carries a
  custom name. Lore never prints.
- **Equality**: two stacks compare by type + amount plus
  a **directional** meta match: the right-hand stack is
  a pattern, and every meta field it specifies — a name
  (compared case-**sensitively**), lore lines, an
  enchantment set — must be matched exactly by the
  left-hand stack, while fields it does not specify
  leave the left free. So an enchanted, named stack
  `is` a plain one, but not the other way round; and
  when the pattern is enchanted, extra enchantments on
  the left fail the match too. A stack compared against
  an item _literal_ (or a type name) specifies no meta,
  so `eventItem() is item("stone")` ignores meta
  entirely. (A phase-17 summary described this rule as
  symmetric both-carry; direction probes in phase 28
  corrected it.)
- **Meta reads**: `nameOf(item)` is the custom name — no
  value when the item is unnamed (for an inventory it is
  the title; for a player, their name). `loreOf(item)`
  is the lore lines as a list — no value when there is
  no lore. `amountOf(item)` is the stack size (for a
  list value it is the list size, like the original's
  generic amount expression).
- **Meta statements**: `setItemName(var, text)`,
  `setItemLore(var, ...lines)` and `setItemAmount(var,
  count)` rewrite the item a scalar variable holds
  (`set name of {v} to ...` and friends). A variable
  holding a bare type name is materialized first; a
  variable with no item value is left untouched.
  `giveItem(player, item)` hands an item-valued
  expression (meta included) to a player. Overflow
  **differs between the runtimes**. Under the engine,
  if the item does not fit — in whole or in part — the
  part that does not fit drops naturally at the
  player's feet, so it can be picked back up once
  space exists (the engine drops exactly the un-fitted
  remainder reported by the inventory add). Under
  Skript, an item given to a full inventory
  **vanishes** (probed on Skript 2.17.1; `examples/giveoverflow.ts` and
  `examples/behavior/giveoverflow.behavior.ts` pin
  both).
- **Hidden item tags (engine-only)**: names and lore
  can be faked by a modified client, so authenticity
  markers live in the item's PersistentDataContainer,
  which Skript cannot access at all — the three tag
  builders are engine builtins, and a script using any
  of them deploys IR-only. `setItemTag(var, key, value)`
  writes a tag into the item a scalar variable holds
  (mirroring `setItemName`: a bare type name is
  materialized first, a variable with no item value is
  a no-op, and a value that is not text / number /
  boolean is a no-op). `itemTag(item, key)` reads the
  tag value back — no value when the tag is missing,
  the item has no meta, or the value is not an item.
  `hasItemTag(item, key)` is the leaf-condition form —
  false in exactly those cases. Keys are validated at
  build time: lowercase `[a-z0-9._-]` only; the engine
  namespaces every key with the plugin's own
  NamespacedKey (`skript-ts`), so script tags can
  neither collide with nor read another plugin's tags.
  Type mapping: text -> PDC `STRING`, number -> PDC
  `DOUBLE`, boolean -> PDC `BYTE` (1/0, read back as a
  boolean). Tags persist through the engine's variable
  store: the `__item` encoding carries them alongside
  material / amount / name / lore, so a tagged stack in
  a global variable keeps its tags across restarts;
  saves written before tags existed have no tag field
  and still decode (as untagged stacks).
  `examples/itemtags.ts` exercises all of it — a
  `/tagitem` command that stamps a sword with a text,
  a number and a boolean tag, and a `/tagcheck` command
  that reads them back and branches on `hasItemTag` —
  and `examples/behavior/itemtags.behavior.ts` drives a
  bot through the flow under the engine.
- **Chunk tags (engine-only)**: the chunk counterpart
  of the hidden item tags, with the same rules — a
  script using any of them deploys IR-only, keys are
  validated at build time (lowercase `[a-z0-9._-]`
  only), the engine namespaces every key with the
  plugin's own NamespacedKey (`skript-ts`), and the
  type mapping is identical (text -> `STRING`, number
  -> `DOUBLE`, boolean -> `BYTE` 1/0). The subset has
  no chunk value type, so the target is a **location
  or a block** expression (an entity target resolves
  via its location) and the chunk containing it is the
  tag's home: `setChunkTag(target, key, value)` writes
  (a value that is not text / number / boolean is a
  no-op), `chunkTag(target, key)` reads (no value when
  the tag is missing), `hasChunkTag(target, key)` is
  the leaf-condition form, and `deleteChunkTag(target,
  key)` removes a tag. Access **never force-loads a
  chunk**: Bukkit's chunk PersistentDataContainer is
  only available on loaded chunks, so a target in an
  unloaded chunk reads as no value / false and writes
  are no-ops. Persistence is delegated to the world
  data — Bukkit saves a chunk's PDC with the chunk —
  so a record such as "a block was placed in this
  chunk" survives restarts without growing
  `variables.json`. `examples/chunktags.ts` exercises
  it — a `/chunkmark` command that places a stone block
  and stamps its chunk with a text, a number and a
  boolean tag, and a `/chunkcheck` command that reads
  them back, branches on `hasChunkTag`, and deletes
  the text tag — and
  `examples/behavior/chunktags.behavior.ts` drives a
  bot through the flow under the engine.
- **Per-player sidebars (engine-only)**: Skript core has
  no sidebar / scoreboard-objective syntax at all (the
  sidebar forms in the wild belong to addons), so — like
  the phase 26 HTTP client — the sidebar builders are a
  skript-ts engine extension and a script using any of
  them deploys IR-only. `setSidebar(player, title,
  ...lines)` replaces the player's WHOLE sidebar in one
  statement: HUDs are redrawn wholesale, so there is
  deliberately no line-at-a-time setter, and lines are
  addressed by 1-based position for reading back. At
  most 15 lines are shown (the vanilla sidebar limit);
  extra lines are dropped from the end. A line with no
  value renders as an empty line, keeping positions
  stable; other values render through the usual text
  path, so `&` / § formatting behaves exactly like
  `send`. Duplicate and empty lines are fine — the
  engine's scoreboard entry names are internal keys and
  the visible text rides on each score's custom name,
  with the score numbers hidden. `clearSidebar(player)`
  removes the sidebar and restores the server's main
  scoreboard. Setting a sidebar replaces the player's
  scoreboard, so it competes with any other plugin that
  assigns one (PlaceholderAPI displays and the like);
  clearing cannot restore another plugin's board.
  Nothing is persisted: quitting forgets the sidebar
  and a script reload clears every player's sidebar.
  The read-back forms are `sidebarTitleOf(player)` (the
  current title text, no value when there is none),
  `sidebarLine(player, n)` (the 1-based line's text, no
  value out of range), `sidebarLineCount(player)` (no
  value when there is no sidebar) and the leaf
  condition `hasSidebar(player)`.
  `examples/sidebar.ts` exercises all of it — `/sbset`
  sets a colored title and four lines (a duplicate and
  an empty line among them), `/sbread` reads everything
  back, `/sbclear` removes it — and
  `examples/behavior/sidebar.behavior.ts` drives a bot
  through the flow under the engine, observing the
  state through the read-back expressions (mineflayer
  cannot fully parse the 1.21 score packets' custom
  display names).
- **Held items**: `toolOf(player)` is the item in the
  player's main hand (`tool of %player%`, Skript's
  player-tool expression) and `offHandToolOf(player)` the
  item in the off hand (`offhand tool of %player%`). An
  empty hand reads as the `air` item (the tool expressions
  have a value for an empty hand; event-item does not).
  They read the live hand wherever a player value exists;
  in a block break the main-hand read is the digging tool,
  where `eventItem()` is the broken block instead (see the
  gameplay events section).
- **Inventories as values**: `chestInventory(rows[,
  title])` creates a fresh virtual chest inventory (rows
  clamp to 1..6) that exists independently of any
  player; `currentInventoryOf(player)` is the inventory
  the player is viewing (their own crafting inventory
  when nothing is open, as in the original);
  `eventInventory()` is the top inventory of an
  inventory event. `slotItem(inv, slot)` reads a
  0-based slot — an in-range empty slot reads as an
  **air item of amount 0** (it is set, its type is air;
  an out-of-range slot has no value) — and
  `setSlot(inv, slot, item)` writes one — a player used
  as the inventory means their own inventory, and a
  valueless item clears the slot. `openInventory(player,
  inv)` shows an inventory value; `openGui(player,
  rows[, title])` builds and opens a chest GUI in one
  statement; `closeInventory(player)` closes the view.
- **Inventory events**: `onInventoryClick` fires for
  every inventory click, in script GUIs and vanilla
  containers alike. Inside, `eventItem()` is the clicked
  slot's item (no value for an empty slot),
  `eventInventory()` the view's top inventory,
  `clickedSlotIndex()` the slot's index within the
  inventory that was clicked (a click in the player's
  own bottom inventory counts from its top-left), and
  `clickedRawSlotIndex()` the index within the whole
  view. `cancelEvent()` inside is the standard GUI
  guard: a cancelled click moves nothing.
  `onInventoryClose` fires when a view closes, by
  script or by the player.
- **GUI identity (engine-only)**: a title is not an
  identity. `nameOf(eventInventory())` reads the real
  title of _any_ inventory, so a player-renamed chest
  titled `Shop Menu` is indistinguishable from the
  script's own shop GUI — a click handler guarding on
  the title alone can be spoofed. The unspoofable form
  is a **handle**: `guiHandle(id)` builds a typed
  identifier (the id is a non-empty string), and
  passing it as `openGui(player, rows[, title], gui)`'s
  fourth argument registers the opened GUI under that
  id in the engine's own registry — a value no player
  action can forge, because it never comes from the
  inventory itself. Inside inventory events,
  `guiEventIs(handle)` is true exactly when the event's
  inventory is a script GUI registered with that id,
  and `guiEventId()` reads the registered id as text
  (no value when the event's inventory is not a tagged
  script GUI — an untagged GUI, a vanilla container, or
  a renamed lookalike). Matching is always by handle /
  id, never by title text. The identity lives in the
  engine, so all three constructs are **engine-only**:
  scripts using them deploy IR-only, and the tagged
  open is a distinct statement kind so that plain
  untagged `openGui` stays core language.
  `examples/guiidentity.ts` exercises it — a tagged
  `/shopgui` and an untagged `/plaingui` with the same
  title report different identities — and
  `examples/behavior/guiidentity.behavior.ts` drives a
  bot through both under the engine.
- **Inventory operations**: `hasItem(target, item)`
  tests whether an inventory holds at least the item
  pattern's amount (`<target> has <item>`; negated
  `<target> does not have <item>`), and
  `itemCountIn(target, item)` counts the matching
  items (`amount of <item> in <target>`). Matching is
  the directional rule from Equality above: a bare
  pattern matches named stacks, a named pattern
  matches only its own. A player target reads the
  player's whole inventory — main storage, armor and
  offhand all count. `removeItem(target, item)`
  removes up to the pattern's amount in slot order
  and `removeAllItems(target, item)` removes every
  match (`remove <item> from <target>` / `remove all
  <item> from <target>`); a remove that asks for more
  than the inventory holds is partial — it removes
  what exists and never fails. `canHoldItem(target,
  item)` (`<target> can hold <item>`; negated `can't
  hold`) applies the original's stricter capacity
  rule instead: only the 36 storage slots count
  (armor and offhand never do), an empty slot fits a
  full max-size stack of the pattern's material, and
  a partial stack only takes more of an exactly
  similar stack (meta equal both ways) — an empty
  inventory holds 2304 diamonds but only 36 diamond
  swords. `freeSpaceFor(target, item)` returns that
  capacity as a number, but the original has **no
  expression** for it (every free-space amount form
  failed to parse in probes), so it is
  **engine-only**: scripts using it deploy IR-only.
  All of the above was probed against the real
  Skript 2.17.1.

One model boundary, as with texts: display names and
lore are components in Skript and §-coded strings in
the engine, converted at the meta boundary — the
formatting a player sees agrees, and plain-text reads
(the name without codes) match.

`examples/gui.ts` exercises all of it — a `/gem`
command that builds a named, lored sword through the
meta statements, a `/geminfo` read-back, and a `/menu`
chest GUI guarded by its click handler — and
`examples/behavior/gui.behavior.ts` drives a bot
through the whole flow under both runtimes, including
the cancelled click that keeps the GUI's diamond out
of the bot's inventory.

Phase 28 (GUI slice 2) adds drags, slot add/remove and
enchantments, all probed against the real Skript
2.17.1:

- **Drag events**: `onInventoryDrag` fires for every
  inventory drag. `eventInventory()` is the view's top
  inventory (even for bottom-only drags) and
  `eventItem()` is the cursor item as it will be
  **after** the drag — an air item of amount 0, never
  no-value, when the drag distributes everything.
  `draggedSlots()` is the list of slot values that
  actually receive items, loopable with `loopList`;
  `slotIndexOf(slotValue)` is a slot's index within
  its own inventory (bottom slots use the player
  inventory's numbering). `cancelEvent()` stops the
  distribution — but cancelling **clicks** does not: a
  GUI whose click handler cancels everything still
  lets drags through (the original has the same hole,
  and the behavior test pins it). No event value
  exposes the drag's button or mode in the original.
  `clickedClickType()` reads a click event's type
  (`left mouse button`, `left mouse button with
  shift`, `drop key`, …).
- **Slot / inventory add and remove**:
  `addToSlot(inv, slot, item)`, `removeFromSlot(inv,
  slot, item)`, `addToInventory(inv, item)` and
  `removeFromInventory(inv, item)` are the original's
  generic add/remove changers, restricted to item
  operands (a bare number is a build-time error, like
  the original's load error). Slot add onto an empty
  slot is a set: it may exceed the material max and is
  uncapped in a player inventory, but caps at 99 in a
  chest-like inventory. Onto an occupied slot it
  merges only similar stacks — similarity is the
  symmetric both-carry rule over name, lore and
  enchantments, and the result keeps the slot stack's
  meta — capped at the material max, which can shrink
  an over-max stack; anything else silently drops the
  operand. Inventory add merges similar partial stacks
  in slot order, then fills empty slots at the
  material max, then silently drops the remainder.
  Removes match by material only (meta is ignored on
  both sides) and empty the slot they drain.
- **Enchantments**: `withEnchantment(itemLiteral,
  name, level)` composes the literal suffix
  (`diamond sword of sharpness 5`); in a literal chain
  the suffix order is count, item, enchantments, name,
  lore — the name-first order parses but silently
  evaluates to no value. Names are the space forms
  (`fire aspect`, `binding curse`); the level is a
  build-time integer. `enchantItem(var, name, level)`
  and `enchantSlot(inv, slot, name, level)` are the
  effect form for variable-held and slotted items:
  incompatible enchantments and over-cap levels apply,
  and level 0 removes. `enchantmentLevelOf(item,
  name)` reads a level (no value when absent) and
  `enchantmentsOf(item)` the print forms as a list
  (`sharpness 5`; the curses print as `curse of
  binding` / `curse of vanishing`). Enchanted items in
  variables persist across a server restart in both
  runtimes. List machinery is not limited to list
  variables: `loopList` and `listSize` accept any
  list-valued expression, such as `draggedSlots()`.
- **Cursor (engine-only)**: the original has no cursor
  syntax at all — every spelling is a parse error, and
  the click / drag events reject the cursor
  event-value — so `eventCursor()` (a click or drag
  event's pre-click / pre-drag cursor item, no value
  when empty) and `setCursorItem(player, item)` are
  engine builtins: building such a script for Skript
  is a build-time error. Inside a click or drag event
  the replacement is applied as the event completes —
  the event's own cursor setter does not survive the
  click's resolution on Paper (probed: the server sent
  the replacement, then a resync whose carried item
  was the vanilla click outcome), so the engine sets
  the clicker's cursor a tick later; anywhere else it
  sets the player's cursor directly.

`examples/gui2.ts` and `examples/behavior/gui2.behavior.ts`
cover all of it under both runtimes;
`examples/gui2cursor.ts` and its behavior test cover
the cursor slice under the engine.

Still out of scope (recorded, not forgotten):
meta beyond name, lore, amount and enchantments
(durability, item flags, custom model data), and the
drag's button/mode (not exposed by the original).

## World operations and periodical events

Blocks, locations, world state and the periodical
trigger are core language: the same script runs under
Skript (as emitted `.sk`) and under the engine jar.
Every semantic below was probed against the real
Skript 2.17.1 (console probe rounds; see the
development log):

- **Blocks and locations as values**: `blockAt(loc)`
  is the block at a location (`block at %location%`);
  `setBlockAt(loc, item)` writes an item's material
  there (`set block at ... to ...`; an air item clears
  the block). A block prints as `'<type>' at <cx>,
  <cy>, <cz> in world '<name>'` with its **center**
  coordinates, and `locationOf` a block is its center
  location — the engine reproduces both forms.
- **Locations**: `location(x, y, z)` builds a location
  in the server's main world; `location(x, y, z,
  world)` takes a world expression. A location prints
  as `x: <x>, y: <y>, z: <z>, yaw: <yaw>, pitch:
  <pitch> in '<world>'`. `xOf` / `yOf` / `zOf` read
  coordinates (`x-coordinate of ...`).
  `offsetLocation(loc, dx, dy, dz)` shifts a location
  by a vector (`%location% ~ vector(...)`); the
  components are expressions.
- **Relative blocks**: `relativeBlock(target,
  direction[, amount])` is the block in a direction
  from a block or location — `above`, `below`,
  `north`, `south`, `east`, `west` (absolute) and
  `front` / `behind` (facing-relative: they follow the
  target location's direction; a block's own location
  faces south). The emitted shapes differ per
  direction (`block above %t%`, `block 2 north of
  %t%`, `block in front of %t%`, `block behind %t%`),
  all probed.
- **Worlds**: `world("name")` is a world by name (no
  value for an unknown name). `worldOf(target)` —
  core since this phase; it was an engine builtin in
  the MundoSK slice — reads the world of a player,
  location or block.
- **World clock**: `worldTime(world)` reads the
  world's clock as an `H:MM` text (`time in %world%`):
  0 ticks reads `6:00`, 6000 `12:00`, 18000 `0:00`.
  `setWorldTime(world, value)` sets it; the value is a
  `clockTime("13:00")` literal or any expression
  carrying a clock text (a variable set from
  `worldTime` round-trips — probed). The original's
  timespan set form parses but its effect could not
  be verified, so it is deliberately not offered;
  time arithmetic is not part of the subset.
- **Weather**: `worldWeather(world)` reads `clear`,
  `rain` or `thunder` (`weather in %world%`);
  `setWorldWeather(world, name)` sets it by literal
  name. Weather values compare against the
  `weatherType("rain")` literal — emitted **bare**
  (`is rain`): the quoted text form parses but never
  compares equal, and a plain text does not convert
  (setting weather from a text variable silently does
  nothing in the original — both probed).
- **Periodical events**: `every(amount, unit, body)`
  is the periodical trigger (`every 3 seconds:`). The
  amount is a number **literal** — the original
  rejects expression periods at parse time — and may
  be fractional (`every 2.5 seconds` fires on
  cadence); units are `ticks` / `seconds` / `minutes`.
  The first firing comes one full period after the
  script loads, and a reload re-anchors the schedule
  (probed with timed logs). The body runs with no
  event context, like a function body.

One original-side quirk applies to this family (and
to `typeOf` over a variable): Skript 2.17.1 does not
parse these composite expressions inside string
interpolations — they are value-position constructs
there. Assign to a variable first and interpolate the
variable, as the sample does; the engine has no such
restriction.

`examples/world.ts` exercises all of it — a 3-second
heartbeat periodical, `/wstat` / `/wday` / `/wnight` /
`/wcalm` / `/wstorm` world-state commands, `/wpos`
coordinate read-back, and `/wbuild` + `/wraze`
placing and clearing real blocks — and
`examples/behavior/world.behavior.ts` drives a bot
through the whole flow under both runtimes, including
measuring the heartbeat's cadence.

Out of scope for this slice (recorded, not
forgotten): facing-relative offsets from _entities_
(the location form is probed and included; an
entity's facing needs a live-facing probe design),
and world time arithmetic.

## World paint: shapes and fills

Bulk world building composed as _shape × fill_:
a shape value describes a set of block positions, a
fill value decides which material each position
gets, and the `paint` statement writes the whole
region as **one engine operation** — never as a
sequence of per-block statements. This family is
**engine-only** (an engine builtin, like the addon
slices): the bulk single-operation semantics and the
seeded, position-pure material selection below have
no Skript text form, so the emitter throws on these
kinds, scripts using them deploy as IR only, and
Skript-mode deployment skips them. Shapes and fills
are runtime-only values (like data sources): they
can be stored in variables and reused, but are never
persisted across restarts.

Shapes (positions are block positions; a location
contributes its block coordinates, and the first
location's world anchors the whole shape):

| TS builder                         | Shape                                                                                                                                                             |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cuboid(from, to)`                 | every block between the two corner locations, inclusive, in either corner order                                                                                   |
| `sphere(center, radius)`           | every block whose integer offset from the center block satisfies dx²+dy²+dz² ≤ radius²                                                                            |
| `cylinder(center, radius, height)` | dx²+dz² ≤ radius² over the center block, from its Y up `height` layers (a layer count: rounded, at least 1)                                                       |
| `blockLine(from, to)`              | the blocks on the segment between the two locations, stepped along the dominant axis with per-axis rounding, so the line stays connected; both endpoints included |

A negative radius, or a cylinder height of zero or
less, paints nothing.

Fills (the item expressions resolve to materials by
the same rules as `setBlockAt` — a stack's type, a
type name, or a block's type):

| TS builder                                          | Fill                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------- |
| `uniformFill(item)`                                 | that item's material at every position                                          |
| `mixFill([[item, weight], ...], seed?)`             | per position, one entry picked by cumulative weight                             |
| `noiseFill(base, spot, { scale?, amount?, seed? })` | the spot material where a seeded value noise peaks, the base material elsewhere |

- **Determinism is the contract**: mix and noise
  selection is a pure function of (seed, x, y, z) —
  a splitmix64-style position hash — so repainting
  the same shape with the same fill reproduces the
  same world exactly, on any run and any server.
  The pattern depends on the absolute world
  coordinates: the same shape painted somewhere else
  gets a different, still reproducible, pattern.
  Seeds are builder-level numbers (default 0),
  truncated to whole numbers by the engine.
- **Mix**: weights are relative (normalized at pick
  time) and must be positive; entries whose item
  resolves to no material are dropped when the fill
  is evaluated, and if none remain the fill has no
  value and the paint is a no-op.
- **Noise**: 3D value noise — hashed lattice values
  on a grid of `scale`-block cells (default 4),
  trilinearly interpolated with smoothstep weights.
  A position gets the spot material when its noise
  value reaches `1 - amount`; `amount` (default
  0.5) is the _approximate_ spot coverage, because
  value noise is not uniformly distributed. Amount
  0 paints all base, amount 1 paints all spot. A
  side whose item resolves to no material leaves
  its positions untouched.

The statement: `paint(shape, fill)` writes every
position of the shape; `paint(shape, fill,
{ replace: item })` writes only positions currently
holding the replace item's material — and a replace
item that resolves to no material makes the whole
statement a no-op rather than degrading into an
unrestricted paint. An item name in a fill or in
`replace` that resolves to no material logs one engine
warning per distinct name (never per block) and otherwise
changes nothing. Blocks already holding the
picked material are left untouched, and writes
apply **no physics updates** (placed gravel does
not fall, water does not flow from the write).
Reading a position's block loads its chunk, as with
`blockAt`.

`examples/paint.ts` drives the family from commands
anchored at the player's feet — noise- and
weight-mixed floors, a wall with replace-restricted
repaints, a rising line, a sphere and a cylinder —
and `examples/behavior/paint.behavior.ts` verifies
the geometry and the seed reproducibility against a
live server under the engine.

## World migrations: a world as code (engine-only)

Describe the finished world in TypeScript, and apply only
what changed since the last time, the way SQL migrations
work. Each difference is a numbered **Ver.** kept as a
file; the world remembers which Ver. it is at. There is
no `.sk` form: the world's server must run the engine.
[world-migration.md](world-migration.md) covers the file
format and what the engine does.

```ts
// world.ts
import { cuboid, defineWorld, item, location, mixFill } from "skript-ts";

export default defineWorld({
  world: "world",
  draw(canvas) {
    canvas.paint(
      cuboid(location(0, 63, 0), location(31, 63, 31)),
      mixFill([
        [item("stone bricks"), 3],
        [item("andesite"), 1],
      ]),
    );
    canvas.set(4, 64, 4, "oak_stairs[facing=north,half=top]");
  },
});
```

```sh
skript-ts world make "plaza"                # world.migrations/0001-plaza.stsworld
skript-ts world up --server-dir ./server    # to the newest Ver.
# edit world.ts, then
skript-ts world make "wider plaza"          # Ver.2 holds only the difference
skript-ts world up --server-dir ./server
skript-ts world up 1 --server-dir ./server  # back to Ver.1
skript-ts world status --server-dir ./server
```

| `defineWorld` option | Meaning                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| `draw(canvas)`       | draws the **whole finished world**, from nothing, every time                                                 |
| `world`              | name of the Minecraft world (default `"world"`)                                                              |
| `base`               | what an undrawn cell is taken to hold: a block, or `(x, y, z) => block` (default air)                        |
| `height`             | lowest and highest drawable y (default `[-64, 319]`)                                                         |
| `checks`             | functions run on the canvas before `make`; a returned list of texts or a throw stops it, and no Ver. is made |

| Canvas method                      | Meaning                                                        |
| ---------------------------------- | -------------------------------------------------------------- |
| `paint(shape, fill, { replace? })` | the shapes and fills of `paint()` above, with the same results |
| `set(x, y, z, block)`              | one block; `null` makes the cell undrawn again                 |
| `get(x, y, z)`                     | the block as text, or `null` when undrawn                      |
| `forEach((x, y, z, block) => ...)` | every drawn cell                                               |

- **Blocks** are names with optional states,
  `"stone bricks"` or `"oak_stairs[facing=north]"`, as a
  text or in `item(...)`. States left out take the
  server's default, except that leaves are
  `persistent=true` unless stated: other leaves decay.
  Block entity data (`{...}`) is not supported.
- **Positions** are fixed numbers in `location(x, y, z)`,
  without a world. `replace` with a bare name matches any
  state, as in `paint()`; with states written out, it
  matches only cells drawn with exactly the same states.
  An undrawn cell counts as its base block. Painting over
  a block of the same material gives it the fill's states,
  where `paint()` on the server would leave it alone.
- **Drawn and undrawn cells.** Only drawn cells are ever
  written; drawn `air` clears a cell. A cell that stops
  being drawn, or that a step back to an older Ver.
  leaves undrawn, becomes its `base` block — what the
  world held before Ver.1 is not recorded.
- **What a migration touches.** Only the cells that
  differ between two Vers. Blocks players placed or broke
  anywhere else stay as they are; inside the difference
  the migration wins. A block that already is what it
  should be is not rewritten, so a chest keeps its items.
- Writes apply **no physics**, like `paint()`. The game
  goes on afterwards: grass under a solid block still
  turns to dirt, for example.

| Command                 | Notes                                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `world make <name>`     | needs no server; makes nothing when nothing changed                                                                                            |
| `world up [Ver.]`       | needs a running server and an explicit `--server-dir`; `--budget-ms <n>` is the time per tick to use (default 25); `--from-scratch`, see below |
| `world status`          | without `--server-dir`, lists the files only; warns when the world's Ver. is not from these files                                              |
| `world baseline <Ver.>` | records a Ver. without writing blocks, for a world that already looks like it; refused once a Ver. is recorded                                 |

All take `--file` (default `world.ts`), `--dir` (default:
the definition's name with `.migrations`) and `--json`.
Keep the migration files in version control and never edit
them: each one names its predecessor by hash, and a
damaged, missing or foreign file stops `up` before a block
changes. To redo the newest Ver. before it was applied
anywhere, delete its file and `make` again.

`make` refuses names and states that Minecraft 1.21.11
does not have. If the server still refuses a Ver. for its
blocks or its height, `up` stops before writing any more of
it and names the file; Vers. made on top of it cannot get past
it. As long as no server has it, delete that file and any
newer ones, fix the definition, and `make` again. `up`
without any migration files is an error.

A world that is already built but has no record needs
`baseline`, not `up`: starting over would write every drawn
cell, players' changes included. So on a world without a
record `up` first looks at up to 64 chunks of the drawing,
and stops before writing when a quarter or more of its
blocks are there already (air and blocks equal to `base` do
not count). `--from-scratch` skips that look and writes
everything; a new world needs it when the drawing mostly
repeats the terrain, such as grass on a flat world's
surface. The look cannot recognize a world that has become
very different from Ver.1.

`up` over several Vers. applies and records them one at a
time. If the server stops halfway, only the Ver. it was
working on stays unrecorded; the ones before it are done.
Run the same command again to finish, or name the Ver. you
came from to undo. Nothing is said in chat.

`examples/worldmap.ts` is the sample definition.
`examples/behavior/worldmap.behavior.ts` and
`worldcrash.behavior.ts` compare the region files on disk
with the drawing, including after a killed server.

## Particles and fireworks (engine-only)

Fire-and-forget visual effects, executed natively on
the Bukkit API. The real Skript 2.17.1 has **no**
native particle or firework effect (probed: `show 10
of flame at ...`, `draw ...` and `launch firework at
...` are all parse errors), so both statements are
**engine-only** builtins, like the addon slices: the
emitter throws on these kinds, scripts using them
deploy as IR only, and Skript-mode deployment skips
them. Neither statement has a result, and neither can
fail a script — every failure mode below is a warned
no-op or a skipped option in the engine.

| TS builder                                         | Effect                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `spawnParticle(particle, location, count?, opts?)` | `world.spawnParticle(...)` at the location (default count 1)                 |
| `launchFirework(location, options?)`               | spawn a Firework at the location and apply one effect built from the options |
| `particleShape(particle, center, shape, options?)` | one `spawnParticle` per sampled point of a curve (see below)                 |
| `animateParticles(particle, center, shape, opts)`  | frames of a shape, spaced by waits, rotating/growing/drawing on              |

- **Particle name contract**: `particle` is a Bukkit
  `Particle` enum name as a plain string — `"FLAME"`,
  `"HEART"`, `"CRIT_PORTAL"`, and so on. The builder
  validates only the **shape**: uppercase snake case
  (`RangeError` otherwise). Enum membership is a
  server-version fact, so the engine resolves the name
  with `Particle.valueOf` inside a guard: an unknown
  (but well-shaped) name logs a warning and spawns
  nothing — it never crashes the script. A `count` of
  0 or less is likewise a no-op. The location is any
  location-valued expression (a location, a block, or
  an entity — the engine's usual at-position coercion).
- **Dust colour and size**: `spawnParticle("DUST", loc, count,
  { dust: { color: "#RRGGBB", size? } })` spawns with Bukkit
  `Particle.DustOptions` (colour validated at build time,
  `RangeError` on a bad hex string or a negative/non-finite
  size). Every `"DUST"` spawn carries dust options in the
  engine — Paper rejects a data-less DUST spawn (probed on
  the sandbox: `missing required data class
  Particle$DustOptions`) — so a missing colour defaults to
  white and a missing size to 1, with or without the `dust`
  option. The dust options are ignored for every other
  particle name.
- **Firework options** (all builder-level literals,
  validated at build time — `RangeError` on a bad
  shape):
  - `power?: number` — flight power, default 1; the
    engine clamps it to >= 0 (and to Bukkit's maximum
    of 255).
  - `colors?: readonly string[]` — the effect's colors
    as `"#RRGGBB"` hex strings. Engine side, an
    unparseable color is skipped; when no color
    remains (or none was given) the effect defaults to
    white.
  - `type?: "BALL" | "BALL_LARGE" | "BURST" |
    "CREEPER" | "STAR"` — the `FireworkEffect.Type`
    name, default `"BALL"`.
  - `flicker?: boolean`, `trail?: boolean` — the
    effect's flags, default false.

### Shapes from curves (build time)

`particleShape` and `animateParticles` turn a curve into
`spawnParticle` statements. Everything is computed **at build
time** (like the song scheduling in [Sound and
music](#sound-and-music)): the curve is sampled in Node, and
each sampled point becomes one statement placing the particle
at the centre expression plus a fixed offset
(`offsetLocation(center, x, y, z)`). The centre stays a runtime
expression — a player, a location variable — so the shape
follows it, while no curve math runs on the server.

A shape is any of:

- a **curve**: anything with `getPoint(t)` returning a point
  with numeric `x`/`y`/`z` — the structural `CurveLike` type.
  The curve classes of the `three` package
  (`CatmullRomCurve3`, `CubicBezierCurve3`, …) satisfy it
  directly once your own project installs `three` as a
  devDependency (skript-ts does not depend on `three`; its
  curve classes compute in plain Node — see
  [libraries](libraries.md)). Sampling calls `getPoint(t)`
  with no target first, because three.js curves fill a plain
  target object by calling methods on it; a curve that needs
  a target and answers nothing finite is retried with a
  minimal one.
- a **function** `(t) => ({ x, y, z })` of your own, `t` from
  0 to 1 along the curve;
- a **ready point list** (`fibonacciSphere(...)`), taken
  as-is.

Presets, each a `CurveLike` around the origin:
`circleCurve(radius, { y? })` (horizontal),
`spiralCurve(radius, height, turns)`,
`lineCurve(from, to)`, `bezierCurve(...controlPoints)`
(de Casteljau; 2 points are a line, 4 the cubic),
`catmullRomCurve(points)` (passes through every point), and
`fibonacciSphere(radius, points)` returning a point list over
a sphere's surface. `sampleCurve(curve, points, { closed? })`
is exported for anyone who wants the points themselves.
Bad shapes fail the build with a `RangeError` (a negative
radius, a non-finite coordinate, a curve returning no finite
point, …).

`particleShape(particle, center, shape, options?)` returns
one statement per point, to splice into a body:

```ts
command("ring", null, [
  ...particleShape("FLAME", locationOf(player()), circleCurve(2), {
    points: 24,
    closed: true, // a circle: do not duplicate the first point at the end
  }),
]);
```

Options (all evaluated at build time):

| Option                            | Meaning                                                              |
| --------------------------------- | -------------------------------------------------------------------- |
| `points?: number`                 | samples along the curve (default 32; ignored for a point list)       |
| `count?: number`                  | particles spawned at each point (default 1)                          |
| `closed?: boolean`                | the curve closes on itself: sample at `i/points`, not `i/(points-1)` |
| `color?: string \| (t) => string` | dust colour (`"DUST"` only), per point at `t` along the curve        |
| `size?: number \| (t) => number`  | dust size (`"DUST"` only); without a colour the dust is white        |

`color`/`size` on a particle other than `"DUST"` warn once at
build time and are dropped. Each point is one
`world.spawnParticle` call in the engine, so the particle
total is `points × count` (× `frames` below); past 1000 the
build warns and names the total — a warning, not an error.

### Animating a shape

`animateParticles(particle, center, shape, options)` returns
`frames` frames of the shape, precomputed at build time and
spaced by `wait`s — the same unfolding a song's playback
uses, so statements after the animation run when its last
frame has spawned. On top of the shape options:

| Option                            | Meaning                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------- |
| `frames: number`                  | how many frames (positive integer; 1 is a static shape, no wait)                          |
| `intervalTicks?: number`          | game ticks between frames (default 1)                                                     |
| `rotate?: number`                 | radians per frame about the centre's Y axis (positive turns counter-clockwise from above) |
| `scale?: number \| (t) => number` | offset scale per frame (`t` = frame progress 0–1); `t => 0.5 + t` grows the shape         |
| `reveal?: boolean`                | draw on progressively: frame _f_ shows the first (_f_+1)/`frames` of the points           |

`color`/`size` functions receive the frame's progress, so a
colour can travel through the effect as it grows. Animations
are finite by construction: there is no stop/loop token (a
song's playback machinery) — repeat the statements or call
the effect again from a periodical for a looping aura.

```ts
command("aura", null, [
  ...animateParticles("DUST", locationOf(player()), spiralCurve(1.5, 3, 2), {
    points: 40,
    frames: 20,
    intervalTicks: 2,
    rotate: Math.PI / 8,
    scale: (t) => 0.6 + 0.8 * t,
    color: (t) => (t < 0.5 ? "#FF8800" : "#FF0088"),
    size: 1.5,
  }),
]);
```

`examples/particles.ts` drives both from commands at the
player's location (`/ring`, `/wave`, `/spiral`), and
`examples/behavior/particles.behavior.ts` pins the execution
contract under the engine: the effects are visual, so the
test asserts that each statement runs without errors (proven
by the follow-up broadcast in the same trigger — for
`/spiral`, after its waits), not the visuals themselves.

## Player state and effects

Player / entity state reads and writes, potion
effects, and the spawn / drop / sound effects are
core language: the same script runs under Skript
(as emitted `.sk`) and under the engine jar. Every
semantic below was probed against the real Skript
2.17.1 with NBT ground truth read back through the
server console (see the development log):

- **Units — the load-bearing fact**: health and
  max health are in **hearts** (half the Bukkit hit
  points): a full-health player reads `10`, and
  fractions are exact (`6.3` hearts is 12.6 HP).
  Food level is in **drumsticks** (half the food
  points); saturation is **not scaled**. The engine
  applies the same ×2 / ÷2 conversions, so both
  runtimes agree numerically.
- **State expressions**: `healthOf(t)`,
  `maxHealthOf(t)` (any living entity),
  `foodLevelOf(p)`, `saturationOf(p)` (players),
  `gameModeOf(p)` (the mode's name as text),
  `experienceOf(p)`, `levelOf(p)`.
- **State writes**: `setHealth`, `setMaxHealth`,
  `setFoodLevel`, `setSaturation`, `setExperience`,
  `setLevel` — each in the expression's own units.
  Probed behavior: health writes clamp to the
  maximum and `0` kills; a food write rounds to
  whole food points (`6.3` drumsticks lands on 13
  points); saturation is not clamped to the food
  level; setting max health rewrites the attribute
  base and leaves current health alone; setting
  the level preserves the progress fraction
  (total 47 → set level 2 → total reads 21);
  setting the experience sets the total exactly
  and re-derives level + progress. `heal(t)` refills
  to full, `heal(t, n)` heals `n` hearts. The
  generic changers `addTo(expr, n)` /
  `removeFrom(expr, n)` cover the health, food,
  experience and level expressions (`add 41 to
  experience of player`).
- **Game mode**: like weather in phase 18, the
  value does not interconvert with plain text —
  a quoted-text comparison is a parse error in the
  original and a set from a text variable silently
  does nothing (both probed). So `gameModeOf`
  returns the name for display, `setGameMode(p,
  "creative")` takes a validated literal, and
  comparisons use the `gameModeType("creative")`
  literal, emitted bare (`is creative`).
- **Experience**: `experienceOf` is the **total**
  points, computed from level + progress — not the
  raw total field, which goes stale under script
  writes (probed). One observability note: when a
  single trigger writes experience several times,
  the server syncs only the final state to the
  client, so behavior tests assert intermediate
  totals through script readbacks.
- **Potions**: `applyPotion(t, type[, {level,
  durationSeconds}])` and `removePotion(t, type)`.
  The type is a validated display name (`"speed"`,
  `"fire resistance"`, `"instant health"`, ... —
  all 31 vanilla names probed, plus `swiftness` as
  an alias of speed). Defaults in the original,
  probed from the entity's NBT: **level 1** and a
  **30-second** duration (600 ticks) when no
  duration is given. The original has **no
  remove-all form** (three candidate phrasings all
  failed to parse), so none is offered; remove one
  type per statement. Instant health / damage are
  ordinary types here, with one platform quirk:
  on this Paper version an applied instant effect
  also lingers as a stored, decaying effect entry
  (observed in NBT) — the engine makes the same
  Bukkit call, so the behavior matches.
- **Spawn**: `spawnEntity(type, at[, count])`
  spawns at a location or at an entity;
  `lastSpawnedEntity()` reads the most recent
  spawn (`last spawned entity`), and `typeOf` it
  prints its type name.
- **Drop**: `dropItem(itemExpr, at)` drops an
  item-valued expression (phase-17 stacks compose,
  meta included) into the world at a location or
  entity.
- **Sound**: `playSound(name, at, options?)` and the
  rest of the audio builders have their own section,
  [Sound and music](#sound-and-music).

`examples/state.ts` exercises all of it — `/ststat`
state read-back, `/stset`, `/stheal`, `/stgm`
game-mode round-trip, `/stxp` + `/stxpfrac`
experience flows, `/stmax`, the potion trio
`/stfx` / `/stpoison` / `/stcure`, `/stinstant`,
`/stspawn`, `/stdrop` and `/stsound` — and
`examples/behavior/state.behavior.ts` drives a bot
through the whole flow under both runtimes,
asserting on the bot's own health, food, game
mode, experience level, visible entities,
inventory and received sound packets.

Out of scope for this slice (recorded, not
forgotten): applying several potion types in one
statement (the original parses `and` lists; the
subset takes one type per statement), a
remove-all potion form (does not exist in the
original), the generic add / remove changers over
max health and saturation (unprobed for those two
expressions), and food / game-mode state on
non-player entities (player-only in the
original's type system).

## Sound and music

Sound effects, instruments and songs, in three layers. All of it is
core language: the same script runs under Skript (as emitted `.sk`)
and under the engine jar. `examples/music.ts` uses every builder and
`examples/behavior/music.behavior.ts` checks the sound packets two
bots receive (names, volumes, pitches, order and spacing) under both.

### Sound effects

| TypeScript                           | Skript                                                                                                         |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `playSound(name, at, options?)`      | `play sound "<name>" [in <c> category] [with volume <v>] [with pitch <p>] at <location/entity> [to <players>]` |
| `stopSound(name, players, options?)` | `stop sound "<name>" [in <c> category] for <players>`                                                          |
| `stopAllSounds(players, options?)`   | `stop all sounds [in <c> category] for <players>`                                                              |

`playSound` options: `volume` and `pitch` (a number or a number
expression), `category` (`master`, `music`, `record`, `weather`,
`block`, `hostile`, `neutral`, `player`, `ambient`, `voice`) and `to`
(one player, or a list variable of players). The stop builders take
`category`. Probed on the wire against the real Skript 2.17.1:

- Volume and pitch **do** reach the client, in the word order above.
  (Earlier versions of this page said that they did not.) Without a
  value both are 1, and the original clamps neither. The client plays
  pitches of 0.5 to 2 only, so a plain number outside that range is a
  build-time error here. A volume above 1 is not louder; it carries
  further, 16 blocks per 1.
- At a location (or a block) the sound stays there. **At an entity or
  player it follows them**: the packet names the entity.
- Without `to`, everybody in range hears it. With `to`, only those
  players do. A `to` or `at` without a value plays nothing.
- Names resolve through the sound registry, ignoring case. A name that
  is not in it is sent as it is, so sounds from a resource pack work
  (`"example:pack.chime"`). The engine also logs a warning, once, for
  an unknown name in the `minecraft` namespace.
- Without a category, a sound plays as `master`, and **`stopSound`
  stops `master` sounds only**. Pass it the category the sound was
  played with (`record` for instruments and songs). `stopAllSounds`
  without a category stops everything.
- 2.17.1 has no `ui` category (parse error).

### Instruments

An instrument turns note names in scientific pitch notation (`"C4"`,
`"F#3"`, `"Bb5"`) into a sound and a pitch. A number is a MIDI note number
(60 is C4), not a frequency as in Tone.js.

```ts
const harp = noteBlock("harp");
harp.resolve("A4"); // { sound: "block.note_block.harp", pitch: 1.189207 }
harp.triggerAttack("C4", { to: player() }); // a statement
// A chord is an array of statements: spread it into the body.
const body = [...harp.triggerAttack(["C4", "E4", "G4"], { at: locationOf(player()) })];

// Any playsound sound, by the note it is heard as at pitch 1.
const cat = sampler("entity.cat.ambient", "A4");
// Several samples: each note uses the nearest one.
const wide = sampler({ "F#2": "block.note_block.bass", "F#4": "block.note_block.pling" });
```

The pitch is `2^(semitones from the base note / 12)`, so pitch 0.5–2
gives one sample two octaves. The note-block sounds are not in the
same octave:

| Instruments                                       | Base note (pitch 1) | Range   |
| ------------------------------------------------- | ------------------- | ------- |
| `bass`, `didgeridoo`                              | F#2                 | F#1–F#3 |
| `guitar`                                          | F#3                 | F#2–F#4 |
| `harp`, `pling`, `iron_xylophone`, `bit`, `banjo` | F#4                 | F#3–F#5 |
| `flute`, `cow_bell`                               | F#5                 | F#4–F#6 |
| `bell`, `chime`, `xylophone`                      | F#6                 | F#5–F#7 |
| `basedrum`, `snare`, `hat`                        | no definite pitch   | —       |

Sources: the formula and the ranges are those of the Minecraft Wiki's
[Note Block](https://minecraft.wiki/w/Note_Block) page. The base notes
were also measured from the spectrum of the sound files of 1.21.11, in
steps of 17 cents: each has its peak at the note above, the strongest
one except for `chime` and `banjo`, which have louder overtones.

- A note outside an instrument's range is a build-time error that
  lists the note blocks that can play it. It is never moved to another
  octave.
- `"x"` instead of a note is the recorded sound at pitch 1, meant for
  drums and sound effects. Note names work on drums too, with F#4 as
  the recorded sound.
- `triggerAttack` needs `to` (private, following the player unless
  `at` fixes a place) or `at` (everybody around). There is no
  `triggerRelease`: sounds ring out. Cut one with `stopSound`.
- Note blocks play in the `record` category, the "Jukebox/Note
  Blocks" slider, and samplers in `master`; `category` changes it.

### Songs

`defineSong(name, options)` places the notes of its tracks on game
ticks when the script is built. The names and the time notation follow
Tone.js.

```ts
const tune = defineSong("tune", {
  bpm: 150,
  timeSignature: 4, // or [6, 8]
  tracks: [
    { instrument: noteBlock("harp"), part: sequence(["C4", ["D4", "E4"], null, "G4"], "4n") },
    {
      instrument: noteBlock("bass"),
      volume: 0.8,
      part: part([
        ["0:0:0", "C2"],
        ["0:2:0", "G2"],
      ]),
    },
    { instrument: noteBlock("hat"), volume: 0.4, part: noteLoop("x", "8n") },
  ],
});

export const tuneScript = script(
  ...tune.defs, // in exactly one script
  command("tune", null, [tune.play({ to: player(), loop: true })]),
  command("quiet", null, [tune.stop({ to: player() })]),
);
```

| Builder                                  | Tone.js         | Meaning                                                                                                                              |
| ---------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `part(events, options?)`                 | `Tone.Part`     | notes at written times: `[time, note]` or `{ time, note, duration?, velocity? }`; an array of notes is a chord                       |
| `sequence(steps, subdivision, options?)` | `Tone.Sequence` | evenly spaced steps: a note, `chord("C4", "E4")`, `{ note, velocity?, duration? }`, `null` (rest), or an array that divides the step |
| `noteLoop(note, interval, options?)`     | `Tone.Loop`     | the same note at every interval, until the song ends                                                                                 |

Times: `"4n"` (quarter note), `"4n."` (dotted), `"8t"` (triplet),
`"1m"` (measure), `"0:2:0"` (bars:quarters:sixteenths) or a number of
seconds. Part options are `start` and `loop` (a count, or `true` to
repeat until the song ends; once by default, also for `sequence`,
which loops by default in Tone.js), and `part` also takes `loopEnd`.

Song options: `bpm` (120), `timeSignature` (4), `length` (by default
the whole measures the tracks fill), `category` (`record`) and
`maxErrorMs`. Tracks have `volume` (linear, not decibels) and
`category`. A `duration` only decides where the content ends: it does
not cut the sound.

**Playing.** `play({ to: player })` is private and follows the player
(`at` fixes a place instead). `play({ at: place, id: "stage" })` is for
everybody around a place; the `id` names the playback. `loop` is a
count or `true`. `to` is one player (loop over several); without a
value nothing plays. The trigger that calls `play` goes on at once.
`stop({ to })` or `stop({ id })` ends that playback, and `stopAll()`
every playback of the song; notes already sounding ring out.

- Any number of playbacks run at once without affecting each other:
  different songs, and one song for different players or ids. Starting
  a song again for the same target restarts it.
- A private playback ends when its player leaves the server.
- A playback goes on over a script reload, with the notes it started
  with, and can still be stopped. A server restart ends it.

**Timing.** A tick is 50 ms, so a note can sound up to 25 ms from its
written time. The time of each note is rounded, not the gap between
notes, so the error never adds up. (Only a note right before the end can
be further off: it must not pass the start of the next loop.) If the
song is not a whole number of ticks long, the start of each pass is
rounded in the same way. Passes then differ by one tick, and that start
can add up to 25 ms of its own, but no more however long the loop runs.
`song.timing` has the numbers at build time: `seconds`, `ticks`,
`maxErrorMs` (within a pass), `loopErrorMs` (what a pass's start can
add) and `mergedNotes` (notes too close together to get ticks of their
own). With `maxErrorMs` in the options, a larger error within a pass
fails the build. A quarter note is `1200 / bpm` ticks: sixteenths are
exact at bpm 50, 60, 75, 100, 150 and 300, and eighths also at bpm 120
and 200. On a server below 20 ticks per second the whole song slows
down.

**In the output.** A song is a function `skts_song_<name>` made of
`wait` and `play sound` lines, plus an `on quit` handler. The variables
`{skts_song_<name>::*}` and `{skts_song_serial}` hold which playback is
current; do not write to them. Probed for this: `wait` takes only a
constant number of ticks (`wait {_n} ticks` does not parse), and it
waits exactly that many.

Not covered: note blocks placed in the world (reading or setting their
instrument and note), tempo changes inside a song, cutting a note at
the end of its duration, and asking whether a song is playing.

## Entity equipment, names, AI, tags, attributes and velocity

Entity manipulation beyond health (feedback D, ext-entity
wave) is core language: the same script runs under Skript
(as emitted `.sk`) and under the engine jar. Semantics were
probed against the real Skript 2.17.1 in the sandbox (probe
rounds in the lane findings):

- **Equipment**: `equipmentOf(entity, slot)` /
  `setEquipment(entity, slot, item)` with `slot` one of
  `"helmet"`, `"chestplate"`, `"leggings"`, `"boots"`,
  `"mainhand"`, `"offhand"` (a validated literal). The armor
  slots emit the original's armor forms (`helmet of
  %entity%`, ...); the hands emit its tool forms over living
  entities (`tool of %entity%` / `offhand tool of %entity%`)
  — so for a player, `equipmentOf(p, "mainhand")` reads the
  same live hand as `toolOf(p)`, which stays as the
  player-spelled convenience. An empty slot reads as the
  `air` item (probed: the original's slot read of an empty
  slot is an amount-0 air stack — `"0 airs"` in string form;
  the engine normalizes it to the plain air item, the
  recorded G3 string-form divergence the tool reads already
  carry). A target with no equipment (a non-living entity)
  has no value, and writing to one does nothing. Setting a
  slot from an item expression with no value clears the
  slot (probed: `set boots of %entity% to air` empties it).
- **Custom name**: `customNameOf(entity)` /
  `setCustomName(entity, text)` — the entity's name-tag
  name (`custom name of %entity%`). This is NOT a player's
  account name: `nameOf(player)` stays the account name,
  and an item's display name is also `nameOf` — the three
  are kept distinct in the API names on purpose. An unnamed
  entity's custom name has no value. Visibility is separate:
  `customNameVisible(entity)` reads it (the original's
  `%entity%'s custom name is visible` condition, probed)
  and `setCustomNameVisible(entity, bool)` writes it
  through the original's `show / hide custom name of
  %entity%` effects — the original has **no** "set …
  visibility" form (probed: that spelling does not parse).
- **AI and scoreboard tags**: `hasAi(entity)` /
  `setAi(entity, bool)` switch a living entity's AI (a mob
  with AI off stands still and does not act), and
  `addEntityTag` / `removeEntityTag` / `hasEntityTag` edit
  and test the entity's Bukkit scoreboard tag set (the
  original's `scoreboard tags of %entity%` list).
- **General attributes**: `attributeOf(entity, name)` reads
  the **base** value and `setAttribute(entity, name,
  value)` writes the **base** value of one validated
  attribute literal (probed: the original's read ignores
  equipment and other modifiers — a zombie holding a
  sword still reads its base attack damage, and worn
  armor does not move its armor read): `"attack
  damage"`, `"movement speed"`, `"armor"`, `"armor
  toughness"`, `"knockback resistance"`, `"max health"`,
  `"attack speed"`, `"follow range"`, `"scale"`, `"step
  height"`. Values are the raw
  Bukkit attribute numbers — in particular `"max health"`
  reads **hit points** (20 for a full-health player), NOT
  the hearts of `maxHealthOf`; the other attributes are
  unitless raw values (movement speed 0.23 is a zombie's,
  attack damage is in half-hearts as Bukkit counts them).
  An entity lacking the attribute (attack damage on a cow)
  reads no value and ignores writes.
- **Velocity**: the original's velocity is a vector and the
  subset has no vector type, so reads are per-component —
  `velocityComponentOf(entity, "x" | "y" | "z")`, in blocks
  per tick — and the write takes the three components:
  `setVelocity(entity, x, y, z)` replaces the velocity
  outright, which covers the practical use (knockback /
  launching) without a vector value type.

`examples/entity.ts` exercises all of it — `/entmake`
spawns and dresses a zombie (AI frozen, iron helmet /
chestplate / sword, name "Boss Zombie", tag "boss", attack
damage 5, armor 2), `/entcheck` reads it back, `/entvel`
launches it and reads the components in the same trigger,
`/entstrip` renames and untags it, `/enthand` compares the
player's hand through both hand reads — and
`examples/behavior/entity.behavior.ts` drives a bot through
the whole flow under both runtimes.

## Command definitions

Commands take any number of typed arguments, plus the
`permission`, `usage` and `aliases` section entries and —
since feedback C6 — the cooldown entries and `executableBy`
— core language, identical under Skript and under the
engine jar.
Every behavior below was probed against the real Skript
2.17.1 (see the development log): the original registers its
commands with **Brigadier**, so argument failures are
vanilla Brigadier messages and the trigger never runs; the
engine's matcher reproduces them exactly.

- **Arguments**: `command(name, [cmdArg(type, optional?),
  ...], body, options?)`. Types: `"text"`, `"player"`,
  `"offlinePlayer"`, `"integer"`, `"number"`, `"boolean"`,
  `"item"`; `argument(n)` reads the parsed value (1-based)
  in the body. The legacy single-argument form is unchanged.
- **Parsing**: a `player` argument resolves an **online**
  player by full name, case-insensitively; an offline or
  unknown name fails with `No player was found` (no context
  line) and selectors (`@a`, ...) are rejected. `integer`
  is Brigadier's long (`Expected long`, `Invalid long
  '...'`), `number` its double (`Expected double`),
  `boolean` only the lowercase literals `true` / `false`.
  An `item` argument is one token, a namespaced item id
  (`diamond_sword`, `minecraft:diamond_sword`); unknown ids
  fail with `Unknown item 'minecraft:...'`. `offlinePlayer`
  accepts **any** name. A `text` argument takes one token —
  or the rest of the line in last position. A bad value,
  leftover tokens (`Incorrect argument for command`) and
  missing required arguments all fail the invocation; the
  feedback is **one** chat message: the reason, a newline,
  and a `<--[HERE]` context line.
- **Optional arguments** (`[<type>]`): omitting one yields
  no value; a supplied value is still validated. Optional
  arguments before required ones **backtrack** — in
  `[<integer>] <text>`, the input `hello` reads as the text.
  **Argument defaults are not offered**: the original's
  `[<type> = <expr>]` form loads but is broken (probed: a
  supplied value fails dispatch, an omitted one never
  applies the default), so the subset has no defaults.
- **Sections**: `permission` (a sender without it cannot
  address the command — the failure reads like an unknown
  command, operator and console senders pass), `usage`
  (sent verbatim, and only for the missing-argument
  failure), `aliases` (extra names, with or without a
  leading slash). **`permission message` is not offered**:
  deprecated in the original and never delivered (probed).
- **Executable by** (`executableBy`, feedback C6):
  `"players"` rejects non-player senders, `"console"`
  rejects player senders, `"both"` (emitted as
  `executable by: players and console`) allows everyone;
  absent allows everyone. Under the engine a rejected
  sender gets exactly the permission gate's failure — the
  command behaves as an unknown command and the body never
  runs.
- **Cooldown** (`cooldown`, `cooldownMessage`,
  `cooldownBypass`, feedback C6): `cooldown` is a plain
  number of **seconds** (positive, fractions allowed;
  emitted as a timespan, `cooldown: 2.5 seconds`). The
  engine keeps the last successful run per (command name,
  player UUID) in memory: a player who runs the command
  again inside the cooldown does not run the body and is
  sent the `cooldownMessage` instead; a run that is not
  blocked records the timestamp. Holders of the
  `cooldownBypass` permission skip the cooldown entirely,
  console senders are never cooled down, and an invocation
  that fails the permission / executable-by / argument
  checks neither starts nor is blocked by a cooldown. The
  state is forgotten when the program is (re)loaded, like
  the original's cooldowns without a storage entry
  (`cooldown storage:` is not offered). **Verbatim-message
  limitation**: the engine sends the cooldown message with
  the usual color-code parsing but otherwise as-is — the
  `%remaining time%` / `%elapsed time%` substitutions the
  original performs are **not** applied under the engine in
  this version, so those placeholders stay literal there
  (they are substituted under Skript); with no declared
  message, a blocked run is silent under the engine.

`examples/commands.ts` exercises all of it — `/cpoke`,
`/croll`, `/citem`, `/ctell`, `/cmix`, `/coff`, `/cadmin`,
`/cuse`, `/calias` (+ `/ca2`, `/ca3`) — and
`examples/behavior/commands.behavior.ts` drives two bots
through the whole flow under both runtimes, including the
exact failure messages and the permission gate seen from a
sender without the permission. `examples/cooldown.ts`
exercises the C6 entries — `/ccool` (all four options),
`/cponly`, `/cconly`, `/cboth` — and
`examples/behavior/cooldown.behavior.ts` drives the
cooldown sequence (run, blocked run with the message,
post-cooldown run) and the console/player executable-by
rejections under both runtimes with identical expectations.

Deliberate divergences and deferrals (recorded): the
engine matches whole space-separated tokens where
Brigadier's reader can stop mid-token (junk fused to a
number is a whole-token error here, not a partial parse);
tab completion is the platform default in engine mode
versus Brigadier's suggestions; the engine's cooldown
message is not placeholder-substituted (see above);
`prefix` sections, `cooldown storage:` and
expression-typed custom arguments are out of scope for
this slice.

## Display effects and boss bars

Titles, the action bar, and boss bars — core language,
identical under Skript and under the engine jar. Every
behavior below was probed against the real Skript 2.17.1
with the client's packets captured raw (see the
development log).

- **Titles**: `sendTitle(target, text, options?)` with
  `options.subtitle` and literal timing options `fadeIn` /
  `stay` / `fadeOut` (each `{ amount, unit }`, fractional
  amounts allowed). The emitted tail comes **after** the
  target — `... to player for 5 seconds with fadein 1
  second and fade out 1 second` (putting `for` before `to`
  is a parse error in the original). Wire behavior: with
  **no** timing given, no times packet is sent at all (the
  client keeps its previous timings); with **any** timing
  given, one times packet precedes the text packets and the
  unspecified parts are filled with the defaults **fade-in
  10 / stay 70 / fade-out 20 ticks**. Packets go out in the
  order times → subtitle → title. A title-only send sends
  no subtitle packet and vice versa. `sendSubtitle(target,
  text, timingOptions?)` is the subtitle-only form.
  `clearTitle(target)` hides the title; `resetTitle(target)`
  also resets the timings (one packet, carrying the reset
  flag). Title texts are any expression, stringified like a
  chat message.
- **Action bar**: `sendActionBar(target, message)` — one
  packet, no timing concept.
- **Boss bars** (core since Skript 2.16): the create
  expression `bossBar({ title?, color? })` makes a bar
  value — fresh bars have an empty title, progress 1, a
  white color and a solid style (all read off the add
  packet). `setBossBarTitle` / `setBossBarColor` (a literal
  name: pink, blue, red, green, yellow, purple, white) /
  `setBossBarProgress` write the properties — progress is
  a **fraction** 0..1 that the original clamps (writing 50
  reads back 1; percent literals in hand-written Skript are
  the same fraction divided by 100). `addBossBarViewer` /
  `removeBossBarViewer` manage the viewer set, and
  `bossBarTitleOf` / `bossBarProgressOf` read the
  properties back. **A bar cannot be saved**: storing one
  in a persistent variable is a load error in the original
  ("a boss bar cannot be saved"), so bars live in locals;
  the engine keeps the value in memory and drops it on
  variable save instead of erroring (recorded divergence).

- **Keyed boss bars, styles, flags, sections** (phase 24,
  probed on 2.17.1): `keyedBossBar(key, { title?, color? })`
  creates a bar in the server's persistent boss bar storage;
  evaluating the create **replaces** any bar stored under
  the key with a fresh one (empty title, progress **0** —
  the vanilla custom-bossbar default). `keyedBossBarOf(key)`
  fetches by key: a missing key yields no value and never
  creates a bar. Keys are full namespaced keys (a bare key
  lives in `minecraft:`; lowercase letters, digits, `.`
  `_` `-`, plus `/` in the key part) — an invalid key is a
  runtime error in the original and yields nothing here.
  `deleteKeyedBossBar(key)` removes a stored bar (a silent
  no-op when missing). Keyed bars **can** be saved: a
  persistent variable records the key and resolves it on
  load. They survive restarts — except progress, which the
  vanilla storage does not save and which reads back 0.
  `bossBarKeyOf(bar)` reads the full `namespace:key` text
  (not set for plain bars). `setBossBarStyle(bar, style)`
  writes a style literal (`solid`, `6 notches`, `10
  notches`, `12 notches`, `20 notches`);
  `bossBarStyleOf(bar)` reads it back as `solid` or
  `N segments` (the original's asymmetric spellings).
  `setBossBarFlag(bar, flag, enabled)` with flags
  `darkenSky` / `createFog` / `playBossMusic` emits the
  make / make-no-longer effects; the conditions
  `bossBarDarkensSky` / `bossBarCreatesFog` /
  `bossBarPlaysBossMusic` read them (fresh bars have all
  flags off). `createBossBarSection(target, body, { key?,
  color? })` is the section creation form: the body
  addresses the new bar as `eventBossBar()` (`event-bossbar`)
  and the target is bound after the body runs; the section
  head takes a color but no title clause (the docs'
  keyed+title section example does not parse in the
  original — set the title in the body). Recorded, not
  reproduced: deleting the keyed **create** expression
  crashes the original (ClassCastException), so deletion
  here emits the fetch form; and the enclosing event's
  `player` is not visible inside a section in the original
  either.

`examples/display.ts` exercises all of it — a timed title
with subtitle and an action bar on join, the `/dtplain`,
`/dtstay`, `/dtsub`, `/dtclear`, `/dtreset` and `/dbar`
commands, and the `/dbshow` / `/dbfresh` boss bar
lifecycles — and `examples/behavior/display.behavior.ts`
asserts on the client's actual title / action bar /
boss bar packets under both runtimes.

`examples/bossbar.ts` runs the keyed battery as the
`/bossbar` command, and
`examples/behavior/bossbar.behavior.ts` asserts the
narrated sequence (create / reset / style / flag / key /
sections / variable storage / delete) and the shown bar's
wire packet under both runtimes.

Deliberate deferrals (recorded): plural audiences as title
targets (the original's `%audiences%`; this subset's sends
target one player, as elsewhere).

## Generalized events: death, entity pickup/drop and fishing

The v0 event set started player-shaped; this section
generalizes it to the shapes the original has, all as core
language (TS API, `.sk` emitter and jar engine with identical
semantics), with every rule below probed against the real
Skript 2.17.1 — header parsing by probe scripts, runtime
matching by driving mobs, a fishing bot and console damage
on the sandbox server.

**Death covers every living entity now.** `onDeath(body)`
fires for any entity's death, and takes the victim filter
from the _Event filters_ section's family:
`onDeath(body, { victim })` — `on death of zombie or
skeleton:`. Inside, `victim()` is the dead entity and
`attacker()` is the damager of its **last damage cause**
when that cause was an entity attack — _any_ entity, probed:
a zombie killed by an iron golem reads attacker
`iron golem`, a command kill reads no attacker, a player's
sword kill reads `player`. A projectile killing blow
resolves to the shooter, exactly as in damage events: a
snow golem shot dead by a skeleton reads attacker
`skeleton` (pinned live). Three honest limits, all probed:
the header has **no attacker filter** (`on death … by
player:` does not parse in the original, so none is
offered); `player` does not exist in a death event in the
original (a parse error there — write `victim()`; for a
player victim the engine still fills the player values, so
v0 handlers keep working); and the event is not cancellable
in either runtime (a `cancelEvent()` inside is the
established no-op).

**Entity pickup and drop.** `onEntityPickup(body, { item })`
and `onEntityDrop(body, { item })` are the explicit entity
forms (`on entity pick up of wheat:`, `on entity drop of
egg:`), with the phase-16 `{ item }` filter. The new value
`eventEntity()` is the entity the event is about. The forms
differ in who they cover, exactly as probed: entity pickup
fires for **every** picker, players included (a player
pickup fires the bare form _and_ this one, with
`eventEntity()` = the player), while entity drop never
fires for a player (a player's toss is only the bare form —
the two are different Bukkit events underneath). In an
entity drop, `droppedItemEntity()` is the dropped item as
an entity and `itemOfEntity(entity)` reads the stack it
carries (`item of event-dropped item`); the stack is also
`eventItem()`. Cancelling works in both forms.

**Fishing** is a family of state sub-events, not one event —
the original has no generic `on fishing:` at all (a parse
error). Each Bukkit fishing state has its sub-event, plus
one state-change event that fires for all of them:

| builder                | header                     | state name          |
| ---------------------- | -------------------------- | ------------------- |
| `onFishCast`           | `on fishing line cast:`    | `fishing line cast` |
| `onFishApproach`       | `on fish approaching:`     | `lured`             |
| `onFishBite`           | `on fish bite:`            | `bite`              |
| `onFishCaught`         | `on fish caught:`          | `fish caught`       |
| `onEntityHooked`       | `on entity hooked:`        | `entity caught`     |
| `onHookInGround`       | `on bobber in ground:`     | `bobber in ground`  |
| `onFishEscape`         | `on fish escape:`          | `fish escape`       |
| `onFishReelIn`         | `on fishing rod reel in:`  | `reel in`           |
| `onFishingStateChange` | `on fishing state change:` | (any)               |

The state names are what `eventFishingState()` prints;
`fishingState("bite")` builds the matching literal (unknown
names are rejected at build time), so a state-change handler
can branch: `if equals(eventFishingState(), fishingState("bite"))`.
`fishingHook()` is the bobber (its type name prints as
`fish hook`). In the two catch states `eventEntity()` is
the caught thing: for a fish it is the item entity, and
`itemOfEntity(eventEntity())` is the caught stack; for an
entity catch it is the hooked entity (also `hookedEntity()`).
Fishing events have **no event-item** — the original rejects
it at parse time. The fishing wait-time / bite-time
expressions are not offered: they are timespan-valued, and
this subset has no timespan value type yet (the same
prerequisite as the title timings).

The bite timing is the original's random draw, so the
behavior tests tame it instead of fighting it: a deep,
wide pond (a shallow pool stalls the approach and the bite
never comes — found by probing), a Lure III rod, and the
escape tested through its deterministic route (a bite that
is not reeled in becomes an escape about a second later).

`examples/events3.ts` exercises all of it — filtered mob and
player deaths, mob and player pickups, a chicken's egg drop,
and the full fishing family with a state-change logger —
and `examples/behavior/events3.behavior.ts`,
`fishing.behavior.ts` and `fishing2.behavior.ts` drive bots
through it under both runtimes. One honest exception:
`onHookInGround` is implemented and golden-tested, but the
behavior tests do not assert it — extended probing (dry
rests, shallow water, a raised reef, wall impacts, reeling
a resting bobber, even a slime bouncing on it) never made
Bukkit produce the IN_GROUND state on demand in the test
sandbox, so there is no deterministic trigger to assert
against. Both runtimes dispatch it from the same Bukkit
event the original wraps, so it fires exactly when the
platform produces it — the original has the same platform
dependency.

## Timespans as values

Timespans are now a first-class value type on all three paths (TS API, .sk emitter, jar engine), with every rule probed against the real Skript 2.17.1. A timespan is a whole number of milliseconds (a month is 30 days, a year is 365 days); the literal builder `timespan(amount, unit)` covers all eight units — ticks, seconds, minutes, hours, days, weeks, months, years — and rounds the amount to the nearest millisecond.

Printing decomposes greedily from years down to minutes and shows the sub-minute remainder as seconds rounded to two decimals without carry: 59.999 seconds prints "60 seconds" and 119.999 seconds prints "1 minute and 60 seconds"; a unit is singular only for an exact count of one, so 999 milliseconds prints "1 seconds"; zero prints "0 seconds" and the infinite value prints "forever".

**Arithmetic.** Addition and subtraction work between two timespans — subtraction saturates at zero, and if either operand is infinite the result is infinite for both operations (even eternity minus eternity); multiplication takes a number on either side (a negative or NaN factor yields no value, a zero factor yields zero even for eternity, overflow yields eternity).

Division by a number truncates toward zero in milliseconds (dividing by zero yields eternity unless the dividend is zero), while dividing two timespans yields their numeric ratio; any other mix with numbers or texts yields no value. A missing operand counts as the other side's zero — as the number zero for multiplication — and two missing operands yield no value.

Comparisons order by milliseconds (5 seconds equals 100 ticks), eternity is greater than every finite value and equal to itself, and against numbers or texts both equality and ordering are false. The engine's number printing was aligned to the original in passing: fractional numbers print rounded to two decimals (5 / 3 prints "1.67").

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

**Shifting.** A date plus or minus a timespan (the `plus` / `minus` builders) is the date shifted by that span, which is how deadlines are written: store `plus(now(), timespan(5, "minutes"))` per player, later test `now()` against it, and read the remaining time as `differenceBetween(deadline, now())`. The `time` sample's `/cdstart` and `/cdleft` commands are exactly this shape, and the behavior test drives the none → cooling → ready sequence. The pairing is asymmetric: a timespan plus a date, a date minus a date, and a date plus a number all have no value; the difference expression is the only way to subtract two dates. The add / remove statements on a variable holding a date shift it by a timespan the same way, and adding a plain number leaves the variable unchanged (both probed). The eternal corners follow the timespan rules without a dedicated probe: shifting by an eternal timespan has no value, and a difference with an eternal side stays eternal.

**Equality, ordering, printing.** Dates compare by their millisecond count: two `now()` readings some 150 ms apart are unequal, and the ordering conditions sort dates as expected; a date equals nothing of another type. A date prints in the original's configured date format — under the default configuration (`date format: default`) that is the JVM's default SHORT/SHORT date-time form, e.g. `11/13/26, 12:40 PM` on an en_US / JST host. The engine prints the same JVM default form and does not read a Skript configuration file, so under a customized Skript date format the two runtimes print the same date differently; values and comparisons are unaffected.

**Types and storage.** Dates type function parameters and returns as `date` / `dates` (plurals collect, as for timespans), store in local and global variables and in list elements, and persist in the engine's variable store (a `__date` record of epoch milliseconds). One divergence is recorded rather than papered over: the original's `type of` on a date reads `<none>`, while the engine names it `date`, following its uniform naming of value types; the behavior battery pins no `type of` line for dates in either mode.

**Not adopted.** Date formatting is out of scope for this feedback item: there is no builder for custom format strings or formatted-date expressions, and dates print in the default form only. Reading a date back from text is likewise unsupported.

## String escaping

Literal text follows Skript's escaping: `"` is doubled (`""`) and a literal
`%` is doubled (`%%`). This applies to `str()` values, the literal parts of
`fmt()`, and permission strings — never to emitted placeholders.

## Resource packs: generation foundation (RP-1)

Build-time only: a project exports one pack definition and
`skript-ts build` generates the pack zip plus a manifest next to the
built scripts. Nothing is deployed or sent to players yet — the zip
is placed into a client's `resourcepacks` folder by hand.

| TS builder                                                                                      | Result in the pack                                                                                                               |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `defineTexture({ id, palette, map, size?, transparentChar? })`                                  | a PNG rendered from the pixel map at `assets/<ns>/textures/<path>.png`                                                           |
| `defineTexture({ id, source: { kind: "png", path } })`                                          | the PNG file copied to the same place (path resolves against the defining file's directory)                                      |
| `defineItem({ id, baseItem, texture?, model?, modelParent?, displayName? })`                    | a data-driven item definition at `assets/<ns>/items/<path>.json`, plus a model JSON when a texture is given                      |
| `defineFontChar({ id, texture, char, height?, ascent })`                                        | one bitmap provider in the pack's own font, `assets/<packNs>/font/default.json` (mirrored into `minecraft:default` since fb3 H1) |
| `definePack({ namespace, description, required?, packFormat?, textures?, items?, fontChars? })` | the pack itself: `<namespace>.zip` + `<namespace>.resourcepack.json` in the build output (`packFormat` is fb3 H2)                |

Semantics, pinned against the real 1.21.11 client jar (the formats
are Mojang's, so the jar files themselves are the probe):

- **pack.mcmeta** uses the 1.21.9+ form: `min_format` / `max_format`
  are `[75, 0]`, the resource pack format of 1.21.11 (read from the
  version metadata of the 1.21.11 jar). The legacy lone
  `pack_format` number is not emitted by default; `definePack`'s
  `packFormat` option (fb3 H2, see the fb3 section) can target
  other versions and ranges, including that lone-number form.
- **Item definitions** are the data-driven form:
  `{ "model": { "type": "minecraft:model", "model": "<id>" } }`.
  The model id defaults to `<itemNs>:item/<itemPath>`; the model
  JSON is `{ "parent": "minecraft:item/generated", "textures":
  { "layer0": "<texId>" } }` (`modelParent` overrides the parent).
  An item shows in game once a stack carries the matching
  `minecraft:item_model` component — assigning it from scripts is
  RP-2, so in RP-1 the check is a vanilla command:
  `/give @s minecraft:amethyst_shard[item_model="example:gem"]`.
- **Pixel maps**: one character is one pixel; the palette maps a
  character to `#RRGGBB`, `#RRGGBBAA`, or `"transparent"` (alpha 0).
  The transparent character defaults to `.` and must map to
  `"transparent"` when it appears in the palette. Size defaults to
  16x16; each side may be 1–256. Rendering is exact — no scaling.
- **Validation is all at build time**: a map row whose length
  differs from the width (reported with its line number), a
  character missing from the palette (line and column), duplicate
  texture / item / font-char ids after namespace resolution,
  duplicate font characters, a string texture reference that is not
  declared, a PNG source that is missing or not a PNG, and an item
  with neither texture nor model are all build errors. Inline
  `TextureDef` objects referenced by items or font chars are
  collected automatically; re-declaring the same resolved id with a
  different definition object is an error.
- **The manifest** (`<namespace>.resourcepack.json`) records the
  namespace, description, the `required` flag (declared now, acted
  on by the distribution phase), the zip file name, its SHA-1 and
  size, the pack format, and the sorted entry list. Generation is
  deterministic — zip entries are sorted and timestamps pinned to
  1980-01-01 — so an unchanged pack rebuilds to the identical SHA-1.
- **One pack per project**: exporting two `definePack` results is a
  build error. Multiple packs, CustomModelData numbering, scripted
  giving, pack sending and status events are later RP phases.

`examples/resourcepack.ts` exercises all of it — the pixel-map gem,
a PNG-sourced coin texture, the custom item, and a coin glyph in the
pack font — and `tests/resourcepack.test.ts` pins the validation,
the exact generated JSON, the PNG pixels, the zip structure and the
manifest hash.

## Resource packs: model assignment and giving (RP-2)

Scripts hand players the pack's items by reference, and the build
assigns every defined item a CustomModelData number from a
persisted registry.

| TS builder                | Meaning                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `customItem(ref)`         | an item expression for a pack item: the id as written (a bare path resolves against the pack namespace) or the `ItemDef` itself |
| `itemModelOf(item)`       | the item's `item_model` component id as text; no value when unset                                                               |
| `customModelDataOf(item)` | the item's first CustomModelData float as a number; 0 when unset                                                                |

Semantics, pinned by probes against the real Skript 2.17.1 (the
suffix forms and read-backs) and by the behavior suite:

- **Resolution happens at project-build time.** A `customItem`
  node starts unresolved (only the ref); `buildProject` resolves
  it against the project's pack — filling the resolved item id
  (the `item_model` component value), the base item, the registry
  number and the defined display name — before emit and IR. A ref
  that names no pack item, or any `customItem` in a project with
  no pack, is a build error; emitting an unresolved node throws.
- **The emitted form is one suffix chain** (probed):
  `<base> with item model "<id>" with custom model data <n> named
  "<name>"` (the last two parts only when present). It composes
  with the phase-17 suffixes (`3 of ...` via `withAmount`) and
  with `giveItem`. The engine materializes the same stack
  natively (item model, CustomModelData floats[0], display name).
- **The registry** (`resourcepack-registry.json` at the project
  root, `{ "version": 1, "items": { "<ns>:<path>": <number> } }`)
  persists name → number assignments. Allocation is
  **append-only** (max + 1, never the smallest free slot); entries
  are never removed, so a deleted definition's number stays
  reserved forever and re-registering the same name restores its
  original number. A definition may request an explicit number
  (`customModelData` on `defineItem`); a request that collides
  with any existing assignment — including a reserved one — or
  that renumbers an existing name is a build error. The registry
  is written back only when a build allocates something new.
- **The manifest gains an `items` array** (declaration order):
  each entry records the resolved `id`, `baseItem`, the `model`
  used in the item definition JSON, and the allocated
  `customModelData`. This is the contract the distribution phase
  (RP-3: R2 + per-join signed URL + SHA-1) reads — the zip's
  SHA-1 and size fields are unchanged from RP-1.
- **Client-side note**: a numeric CustomModelData does not by
  itself switch models in the vanilla item-definition format
  (numeric dispatch would need `range_dispatch` plus a copy of
  the base definition). Display is carried by the `item_model`
  component — a stack carrying it ignores the base definition —
  and the number is the compatibility record: the registry
  assignment, the stack's floats[0], and the manifest entry.
- **Equality and persistence follow phase 17**: the item model
  and the first CustomModelData float join the both-carry rule
  (each decides equality only when both stacks carry it), and
  the engine's variable store persists both components with the
  stack. Reading the model of a stack without one yields no
  value; reading its custom model data yields 0 — for item
  targets; a non-item target yields no value for both.

`examples/customitems.ts` exercises the flow end to end (store
the gem in a variable, give it, read the components back), and
`examples/behavior/customitems.behavior.ts` pins both runtimes:
the given shard carries `item_model "example:gem"`, CustomModelData
1 and the defined name, and the script's read-back agrees.
`tests/packregistry.test.ts` pins the allocation rules,
`tests/customitems.test.ts` pins resolution and emission, and the
manifest entries are pinned in `tests/resourcepack.test.ts`.

## Resource packs: font characters and UI text (RP-4)

A font char's character may be left to the build: omit `char`
in `defineFontChar` and the project build auto-allocates one
from a persisted registry, exactly parallel to the RP-2
CustomModelData registry. Scripts read a font char back as
text with `fontCharOf` and compose it into UI text through the
existing text positions.

| TS builder                                         | Meaning                                                                                                                                             |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineFontChar({ id, texture, height?, ascent })` | a font glyph with an auto-allocated character (omit `char`; an explicit `char` still pins the character, as in RP-1)                                |
| `fontCharOf(ref)`                                  | a text expression for a pack font char's character: the id as written (a bare path resolves against the pack namespace) or the `FontCharDef` itself |

Semantics:

- **The font-char registry** (`fontchar-registry.json` at the
  project root, `{ "version": 1, "chars": { "<ns>:<path>":
  <code point> } }`) persists id → code point assignments.
  Allocation is **append-only**: an auto-allocation takes the
  largest private-use code point on record plus one, starting
  at U+E000, entries are never removed, so a deleted
  definition's character stays reserved forever, and
  re-registering the same id restores its original character.
  An explicit `char` that collides with any existing
  assignment — including a reserved one — or that renumbers an
  existing id is a build error. Explicit characters outside
  the private use area (U+E000–U+F8FF) are recorded but never
  move the auto-allocation sequence; running out of private-use
  code points is a build error ("private use area exhausted").
  The registry is written back only when a build allocates
  something new.
- **Resolution happens at project-build time**, like RP-2.
  `buildProject` allocates the pack's font chars after the
  CustomModelData allocation, fills each definition's `char`
  from the registry before pack generation (pack generation
  itself refuses a definition whose char is still unresolved),
  and resolves every `fontCharOf` node in the scripts against
  the pack — replacing the node with a string literal carrying
  the resolved character before emit and IR. A ref that names
  no pack font char, or any `fontCharOf` in a project with no
  matching font char, is a build error; emitting an unresolved
  node throws.
- **UI drawing needs no new machinery**: the resolved character
  is ordinary text, so it renders wherever text already goes —
  compose it with `fmt()` into `send` messages, chest GUI
  titles (`openGui` / `chestInventory` titles), item names and
  lore, and the client draws the glyph for it. Ordinary text is
  drawn with the `minecraft:default` font, so the glyph must
  be registered there, not only in the pack font — since fb3
  H1 the generated pack registers its providers in both (see
  the fb3 section).

`examples/resourcepack.ts` exercises all three definition
forms — the coin glyph and the gem icon auto-allocate (U+E000
and U+E001 on a fresh registry), the star glyph pins U+E100
explicitly — and `examples/fontui.ts` draws them: `/fontui`
sends a message carrying the coin glyph (the `FontCharDef`
handle form) and opens a chest GUI titled with the gem icon
(the string id form). `examples/behavior/fontui.behavior.ts`
pins both runtimes (the message contains U+E000, the opened
window's title contains U+E001), the registry rules are pinned
in `tests/resourcepack.test.ts`, and resolution, emission and
the sample's golden fixture are pinned in
`tests/fontchar-resolve.test.ts`.

## Cloudflare: R2 objects (CF-3)

The R2 client extends the CF-1 common base (handles, the async
completion discipline, the `cfResponse` event, and the fixed
error vocabulary) with S3-compatible object operations. All of
it is **engine-only**: every kind below is registered in
`ENGINE_ONLY_KINDS`, so a script using any of them builds IR
only and Skript-mode deployment skips it.

Handles resolve from environment variables, exactly as in CF-1
(the handle is uppercased, non `[A-Z0-9]` characters fold to
`_`): for handle `H`, `SKRIPTTS_CF_<H>_ACCOUNT_ID`,
`SKRIPTTS_CF_<H>_R2_ACCESS_KEY_ID` and
`SKRIPTTS_CF_<H>_R2_SECRET_ACCESS_KEY`. The handle named
`default` additionally falls back to the unprefixed
`SKRIPTTS_CF_ACCOUNT_ID` / `SKRIPTTS_CF_R2_ACCESS_KEY_ID` /
`SKRIPTTS_CF_R2_SECRET_ACCESS_KEY`. A handle that cannot be
fully resolved completes with error kind `policy`, naming the
missing variables in the server log (values are never logged).
Scripts name a handle, a bucket and a key — never a URL or a
credential. The destination is fixed to
`https://<accountId>.r2.cloudflarestorage.com` with
virtual-host-style addressing (`<bucket>.<host>/<key>`).

`SKRIPTTS_CF_<H>_R2_ENDPOINT`, when set, replaces the endpoint
for that handle and switches addressing to **path-style**
(`<endpoint>/<bucket>/<key>`); the plugin and the client both
log a loud warning, because the override exists for
verification stubs only.

Signing is AWS Signature V4 (region `auto`, service `s3`),
JDK-only. Operations are asynchronous: the statement returns
immediately and the outcome arrives as a `cfResponse` event
read through `cfId()`, `cfError()` and `cfOk()` (the CF-1
accessors). The completion restores the player whose context
started the operation (a join handler, a command executor) as
the event's player when they are still online, so a
`cfResponse` handler can use `player()` — CF-1's D1 path
created a playerless context, and carrying the originator
through is backward compatible because D1 scripts never read
`player()` there.

| TS builder                                             | Meaning                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cfR2Put(id, handle, bucket, key, path, opts?)`        | upload the server file at `path` to `bucket`/`key` (Class A)                                                                                                                               |
| `cfR2Get(id, handle, bucket, key, path, opts?)`        | download `bucket`/`key` to `path`, via a `.part-<seq>` file renamed into place (Class B)                                                                                                   |
| `cfR2Head(id, handle, bucket, key, opts?)`             | read the object's size; the completion carries it in `cfR2Size()` (Class B)                                                                                                                |
| `cfR2Delete(id, handle, bucket, key, opts?)`           | delete the object (Class A)                                                                                                                                                                |
| `cfR2List(id, handle, bucket, prefix?, store?, opts?)` | list keys under `prefix` (first page, at most 1000 keys); the store variable receives `<var>::1..<n>` key texts and the count as its own value, the database list convention (Class A)     |
| `cfR2Presign(id, handle, bucket, key, ttlSeconds)`     | sign a GET URL locally — no request is sent; the completion carries it in `cfSignedUrl()` (Class B, charged as the download proxy). A literal ttl is build-validated to 60..604800 seconds |
| `cfSignedUrl()`                                        | the presigned GET URL of a `cfR2Presign` completion; no value for other operations                                                                                                         |
| `cfR2Size()`                                           | the object size in bytes of a `cfR2Head` completion; no value otherwise                                                                                                                    |

`opts` accepts `{ timeoutSeconds }` with the CF-1 / HTTP range
(1..120, default 15). File paths are relative to the engine
data folder root (`plugins/skript-ts/`); absolute paths and
`..` escapes complete with error kind `policy` and nothing is
read or written.

Error mapping (onto the CF-1 vocabulary `policy | network |
timeout | size | io | busy | auth | notfound | quota | api`):
S3 `401`/`403`, `SignatureDoesNotMatch`, `AccessDenied`,
`InvalidAccessKeyId`, `AuthFailure` → `auth`; `404`,
`NoSuchKey`, `NoSuchBucket` → `notfound`; `429`, `SlowDown`,
`TooManyRequests` → `quota`; anything else → `api`. Transport
failures follow the phase-26 discipline (`timeout`, `network`,
`io`, `size` for an over-8 MiB non-download body, `busy` past 8
concurrent operations).

**The quota breakwater (mandatory).** R2 bills overages, so
every operation is counted _before dispatch_ in a persistent
monthly counter, `plugins/skript-ts/cf-r2-usage.json`
(`{"month": "YYYY-MM", "classA": n, "classB": n}`, UTC month,
reset when the month changes, written via temp file + rename
under a lock). Put / Delete / List are Class A; Get / Head /
presign issuance are Class B. The limits come from
`plugins/skript-ts/config.json`:
`"cloudflare": { "r2MonthlyClassALimit": 100000,
"r2MonthlyClassBLimit": 1000000 }` — 10% of the R2 free tier
(1M / 10M operations a month). An operation that would exceed
its class limit is never sent: it completes with error kind
`quota` and a SEVERE log line.

`examples/behavior/packdist.behavior.ts` verifies the client
against a local S3 stub (signatures unverified there); the
real-account connection is verified separately by the
coordinator, never by the behavior suite.

## Resource packs: distribution and status branching (RP-3)

Pack _generation_ (RP-1/RP-2/RP-4) works in both runtimes.
Pack _distribution_ is **engine-only**, for one reason: the
distribution flow hands the client a presigned R2 URL, and a
presigned URL has no Skript equivalent — Skript can only point
a player at a fixed URL from `server.properties`, it cannot
sign per-join URLs or branch on the client's answer with
script-visible values. The builders below are therefore all
registered in `ENGINE_ONLY_KINDS` / `ENGINE_ONLY_EVENTS`.

**Deployment.** The CLI's engine deploy (and the watch loop)
copies each built pack's zip and manifest into
`plugins/skript-ts/packs/` (deployPacks in
`src/cli/project.ts`), tracked by a dedicated manifest file
(`.skript-ts-packs-manifest.json`) so a pack a previous deploy
placed but the current build no longer produces is swept, and
script deployment never sweeps pack files. At enable and on
every script load the engine indexes
`packs/*.resourcepack.json` into namespace → `{ sha1, required,
zipFile }`; a manifest that fails to parse disables only that
pack (a warning is logged).

| TS builder                                   | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packSha1(namespace)`                        | the deployed manifest's SHA-1 for the namespace (a builder-level literal); no value when the pack is absent                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `packRequired(namespace)`                    | the deployed manifest's `required` flag; `false` when the pack is absent                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `sendResourcePack(player, url, sha1, opts?)` | offer one pack through Paper's Adventure API (`ResourcePackRequest` + `player.sendResourcePacks(...)`). `opts`: `{ required?: boolean \| expression, prompt?: text expression }`. The prompt accepts any text-valued expression — `colored(...)`, a variable, a call — not only string / format literals (feedback H3; a plain string is also accepted), and the engine renders it through the general text path. A literal sha1 is build-validated as 40 hex digits; the engine re-validates at runtime and refuses (warned no-op) otherwise |
| `onResourcePackStatus(body)`                 | event fired from Paper's `PlayerResourcePackStatusEvent`; inside it, `player()` is the answering player                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `resourcePackStatus()`                       | the status text inside the event: `"accepted"`, `"downloaded"`, `"successfully_loaded"`, `"declined"` or `"failed_download"` (the Bukkit enum name lowercased, so a future status passes through in the same shape)                                                                                                                                                                                                                                                                                                                           |

`examples/packdist.ts` is the reference flow: on join it
uploads the deployed `packs/example.zip` with `cfR2Put`,
presigns it on the put's `cfResponse`, offers it with
`sendResourcePack(player(), cfSignedUrl(), packSha1("example"),
{ required: packRequired("example"), prompt: ... })`, and
reports each `onResourcePackStatus` back to the player.
`examples/behavior/packdist.behavior.ts` pins the flow against
the S3 stub: the bot is offered the pack, downloads the
presigned URL itself, its SHA-1 matches the manifest, and the
accepted → downloaded → successfully_loaded transitions are
observed through the script; a quota section (gated on a tiny
configured Class A limit) pins the breakwater's `quota`
completion.

## Cloudflare: integration sample and free-tier audit (CF-4)

CF-1/CF-2 (D1) and CF-3 (R2) are separate clients over one
common base. `examples/cfjournal.ts` is the sample that joins
them into one practical flow — a join journal with
resource-pack distribution:

- On join it creates its D1 table if needed
  (`pack_events (id, player, kind)`), journals the join as a
  bound-parameter insert, and uploads the deployed
  `packs/example.zip` to R2 under a second handle
  (`journal`), exactly like the RP-3 reference flow.
- The put's completion presigns the pack; the presign's
  completion offers it with `sendResourcePack`. Each client
  answer comes back through `onResourcePackStatus`, and a
  `successfully_loaded` answer is journaled as a second event
  kind.
- `/cfjstats` reads both counts back out of D1 and broadcasts
  them (`cfjournal joins N`, `cfjournal pack loads N`).
- Error completions are deliberately silent (a journal must
  not spam chat when the infrastructure is down);
  `examples/cloudflare.ts` remains the diagnostic counterpart
  that reports every error kind.

`examples/behavior/cfjournal.behavior.ts` verifies the whole
flow with both stubs up at once (the cloudflare suite's D1
stub design plus the packdist suite's S3 stub): the join is
journaled with the player name proven bound, the offered
pack's SHA-1 matches the manifest, the three status
transitions are observed, and the stats command reads back
exactly the two journaled events. Like the other CF suites it
is environment-gated and never touches a real account.

**Operation ids are a server-wide namespace.** A `cfResponse`
completion is delivered to _every_ loaded script's handler;
handlers tell completions apart by `cfId()` alone. Two
scripts that reuse one id therefore react to each other's
operations — found in this phase's verification, where the
sample's original `packup` id collided with the packdist
sample's: in the packdist suite (R2 stub up, journal stub
down) cfjournal's handler treated the packdist put's success
as its own and presigned a URL on the dead endpoint, and the
hijacked offer won the race to the test bot. The sample now
prefixes every id with `cfj-`; scripts that use Cloudflare
operations should namespace their ids the same way.

**Free-tier audit of the 2026-11-14 real-account
verification.** The RP-3/CF-3 verification ran against the
project's real Cloudflare account (Free plan, no payment
method). Every operation it performed, and its size against
the free tier:

| Operation                                        | Count                                                                                                       | Notes                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R2 bucket create (REST)                          | 1                                                                                                           | dedicated bucket `skript-ts-packs`; the tsumu-press thumbnail bucket was not touched                                                                                                                                                                                        |
| R2 API token issue                               | 1                                                                                                           | Bucket Item Read/Write; the value is stored only in a mode-600 file beside the connector and is never logged or recorded                                                                                                                                                    |
| Credential probe (coordinator)                   | PUT 1 / GET 1 / DELETE 1                                                                                    | PUT 200, unauthenticated presigned GET 200 with a byte-identical body, DELETE 204; proved the S3 derivation (Access Key ID = token id, Secret = SHA-256 hex of the token value) before the engine run                                                                       |
| Engine real flow (`realpack`)                    | Put 1 (Class A), presign 1 (Class B), plus the earlier failed Put attempts that exposed the double-hash bug | join → upload → presigned URL → pack offer → SHA-1 matched both the build manifest and the offered hash → accepted / downloaded / successfully_loaded observed through the script; the engine's monthly counter afterwards read `{"month":"2026-11","classA":2,"classB":2}` |
| Cleanup of the test object                       | HEAD 1, DELETE 1                                                                                            | `example.zip` (1,529 bytes) confirmed present, then deleted; the bucket was left empty                                                                                                                                                                                      |
| D1 real flow (`reald1`, on a throwaway database) | create / insert (bound) / read back, plus three error probes                                                | malformed SQL → `api`, unconfigured handle → `policy`, wrong token → `auth`, all against the live endpoint; the verification table was dropped afterwards and its absence confirmed via REST; the tsumu-press database was not touched                                      |

Totals: a few dozen API calls overall and at most 1,529
bytes stored at any moment. Against the R2 free tier
(1,000,000 Class A and 10,000,000 Class B operations per
month, 10 GB of storage) and the D1 free plan, the whole
verification sits within rounding error of zero, and no
billable usage was incurred. Two standing rules fall out of
the audit and stay in force: scripts use the dedicated
`skript-ts-packs` bucket (never the tsumu-press resources),
and the monthly-counter breakwater described in the CF-3
section remains mandatory for script-side R2 use, because
R2 alone can overage-bill. Placing the R2 key pair into a
resident server's environment is the operator's job; scripts
and IR never carry credentials.

The audit also records why the real-account run matters: the
engine's first R2 Put implementation double-hashed the
payload digest and failed with `XAmzContentSHA256Mismatch`
(HTTP 400) on every Put. The S3 stub does not verify
signatures, so stub verification could not see it; only the
real endpoint surfaced it. Fixed in 6ba056b and re-verified
end to end.

## Resource packs: PNG ingestion hardening, self-check and quantize CLI (RP-5)

RP-5 hardens the path from a generated texture file to a pack a
client can be trusted to load, and automates every check that can
be done without a rendering client.

- **PNG validation (IHDR).** A PNG-source texture is no longer
  checked by signature alone: `generatePack` parses the IHDR
  chunk and reads its width and height. A missing or malformed
  IHDR, a truncated file, and any side outside the sanity range
  **1..4096** are clear build errors (the range exists to catch
  corrupt files, not to limit legitimate textures).
- **Manifest `textures` array (additive).** The manifest gains a
  `textures` array in pack declaration order; each entry is
  `{ id, source: "pixelmap" | "png", width, height }` — the size
  comes from the pixel map's `size` for pixel-map textures and
  from IHDR for PNG-source textures. All existing manifest fields
  are unchanged.
- **Build-time self-verification (`checkPack`).** `src/packcheck.ts`
  exports `checkPack(zipBytes, manifest): string[]` (empty =
  sound). It re-computes the zip's SHA-1 against `manifest.sha1`,
  checks that every manifest-declared file is in the zip and that
  the zip holds no undeclared file, that every texture a model
  JSON references exists, that font providers have no duplicate
  characters and reference existing textures, and that PNG-source
  textures' IHDR dimensions match the manifest `textures` record.
  `buildPacks` runs it on every generated pack; any problem is a
  build error, so a broken pack never reaches deployment.
- **Quantize CLI.** `skript-ts quantize <png-file> [--colors N]
  [--size WxH] [--id <resource-id>]` decodes a PNG, optionally
  resizes it with nearest-neighbor sampling to `WxH` (each side
  1..256, the texture size limit), quantizes it to at most `N`
  colors (default 16) with median-cut, and prints a
  `defineTexture` pixel-map source (palette + character map) to
  stdout. `--json` prints a JSON object carrying the same source
  plus the palette and dimensions. The default id is
  `item/<file base name>` when that is a valid resource path.
  - **Decoder coverage** (`src/pngdecode.ts`): non-interlaced,
    bit depth 8, color types 2 (RGB), 6 (RGBA) and 3 (palette,
    PLTE + optional tRNS); IDAT inflation is `node:zlib`, and all
    five PNG scanline filters are undone. Anything else — 16-bit,
    interlaced, grayscale (0), grayscale+alpha (4), other bit
    depths — fails with an explicit `unsupported` error, never a
    silent mis-decode.
  - **Transparency rule**: a pixel whose alpha is **below 128**
    is transparent and maps to `"."`; a pixel whose alpha is
    **128 or above** is opaque — its alpha is discarded and its
    RGB is quantized as a fully opaque color. `--colors N` bounds
    the total palette size, counting the `"."` transparent entry
    when the image has transparent pixels.
- **Honest remainder — no visual client check.** Verifying that
  a real client _renders_ the pack correctly (screenshots /
  pixel comparison on screen) has **not** been done: this
  environment has no rendering-capable client. Protocol-level
  application is covered instead by the RP-3 verification, where
  a bot downloads the offered pack, its SHA-1 matches the
  manifest, and the accepted → downloaded → successfully_loaded
  status transitions are observed. Visual confirmation remains
  an open item for an environment with a real client.

`tests/rp5.test.ts` pins the IHDR validation (valid, truncated,
bad signature, 0 / out-of-range dimensions), the manifest
`textures` records, `checkPack` (sound pack plus missing file,
extra file, hash mismatch, broken model reference, duplicate
font character and IHDR mismatch), the PNG decoder round-trips
(RGBA / RGB / palette, Sub and Up filters, unsupported formats),
and quantization (palette budget, map dimensions, the alpha
threshold rule).

## Resource packs: default-font glyphs and pack format ranges (fb3 H1/H2)

Two fixes from the third feedback round, both in pack
generation; neither changes any script-facing builder except
`definePack`.

- **H1 — font glyphs also live in `minecraft:default`.** A font
  file at `assets/<ns>/font/default.json` defines the font
  `<ns>:default`, which the client uses only for text whose
  component explicitly names that font. skript-ts font chars
  are plain text (`fontCharOf` resolves to a string literal,
  RP-4), and untagged text is drawn with `minecraft:default` —
  so a glyph registered only in the pack font rendered as tofu
  (a box) in messages, GUI titles, item names and lore. The
  alternative — making the emitters/engine attach a font name
  to every text carrying a glyph — has no channel in Skript's
  plain-string text and would break the RP-4 "ordinary text"
  design, so generation now mirrors the pack's bitmap
  providers into `assets/minecraft/font/default.json` as well.
  Font definitions for the same font id combine across the
  pack stack (a pack's providers are added to the font, they
  do not replace lower packs' providers), so the vanilla
  glyphs stay intact and the pack glyphs render in ordinary
  text. The pack font file itself is unchanged, so text that
  explicitly selects `<ns>:default` keeps working.
  `examples/behavior/fontui.behavior.ts` now opens the built
  pack zip and asserts both glyphs the script sends (U+E000,
  U+E001) are registered in the `minecraft:default` file, in
  addition to the message/title content checks. What remains
  unverified is the real client's pixels (this environment
  has no rendering client — the same honest remainder as
  RP-5): the registration the client needs is now checked
  automatically, the on-screen result is a manual check.
- **H2 — `definePack` takes a `packFormat` option.** One
  version is a bare major number (`75`) or a `[major, minor]`
  pair (`[75, 0]`); the option is either one version or an
  inclusive range `{ min, max }` whose sides are each one
  version. Generation mapping: a single bare number emits the
  legacy lone `pack_format` field; a single pair emits
  `min_format` / `max_format` equal to it; a range emits
  `min_format` / `max_format` with each side kept in the
  shape it was written in (number stays a number, pair stays
  a pair) — both field shapes are legal on 1.21.9+. Omitted,
  the output is exactly the pre-H2 default (`min_format` /
  `max_format` both `[75, 0]`). Validation is at define time:
  non-negative integers only, and a range whose min compares
  greater than its max (a bare number compares as `[n, 0]`)
  is a build error. The manifest's `packFormat` records the
  spec's minimum as a `[major, minor]` pair, so its shape is
  unchanged for existing consumers.

`tests/resourcepack.test.ts` pins the mirrored font file (and
its absence for font-less packs) and the whole H2 matrix:
default, lone number, single pair, mixed-shape range, pair
range, and the validation errors.

## Smelt, move and area events

| TypeScript API                            | Emitted as                               | Tier   |
| ----------------------------------------- | ---------------------------------------- | ------ |
| `onSmelt(body, { item }?)`                | `on smelt [of <types>]:`                 | core   |
| `onMove(body)`                            | `on player move:`                        | core   |
| `defineArea(name, corner1, corner2)`      | —                                        | engine |
| `onAreaEnter(body)` / `onAreaLeave(body)` | —                                        | engine |
| `smeltedItem()`                           | `smelted item`                           | core   |
| `setSmeltedItem(item)`                    | `set the smelted item to <item>`         | core   |
| `eventLocation()` / `pastEventLocation()` | `event-location` / `past event-location` | core   |
| `areaName()`                              | —                                        | engine |

Semantics, probed against the real Skript 2.17.1 (the area
events are engine-only by design, so they have no original
counterpart to probe):

- **smelt** — the `item` filter matches the **source** item
  in the furnace's input slot (`on smelt of raw iron` fires
  for raw iron, not for the iron ingot it produces).
  `eventBlock()` is the furnace block and `eventItem()` that
  block in item form; the result is the dedicated
  `smeltedItem()`, rewritable with `setSmeltedItem()`. There
  is no player. The event is cancellable: a cancelled smelt
  leaves the source in the input slot and produces no result.
  `examples/smelt.ts` exercises the rewrite and the cancel.
- **move** — fires on every position change, including
  sub-block movement (per movement packet, probed with a
  walking bot), and never for look-only changes.
  `eventLocation()` is the destination (with yaw/pitch),
  `pastEventLocation()` the origin. Cancellable — a cancelled
  move simply does not happen. The subset ships the player
  form only; the original's entity-type forms and its
  turn-around variant stay out of scope.
- **areas** — `defineArea` is a top-level declaration; its
  two corner expressions are evaluated once when the engine
  loads the program (a definition whose corners are not two
  locations in one world is dropped with a warning). The
  engine tracks each player's block position as they move
  and fires `areaEnter` / `areaLeave` on transitions, with
  `areaName()`, `eventLocation()` and `pastEventLocation()`
  set; a move cancelled by an `onMove` handler produces no
  transition. A player who joins inside an area is recorded
  as inside silently — entering is a transition, and there
  is none at join. Definitions are not persisted: the script
  is the source of truth. This replaces the once-a-second
  position polling scripts used to write by hand.
  `examples/areas.ts` defines one zone and announces both
  transitions.
