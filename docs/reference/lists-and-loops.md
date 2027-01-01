# Lists, loops, while and wait

Part of the [supported subset](../reference.md).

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

**A variable that holds an entity that is gone** (measured on the
real Skript 2.17.1 without a restart; the engine does the same). An
entity is gone when it was killed or removed, or when its chunk was
unloaded:

- **The variable stays set, and `healthOf` reads `0`.** `isSet` is
  therefore no check for a living entity; compare `healthOf` with 0.
  Type, maximum health, location, names, tags, attributes and
  equipment still read as they last were.
- **Nothing written reaches the world.** Health stays 0; other values
  can be read back through the variable, and that is all. The one
  exception is a player who is dead and has not respawned: they are
  still connected, so a health written or healed is stored on them,
  although `healthOf` keeps reading `0` until they respawn. (In the
  first second after the death, a written health is read back.)
- **A chunk that is loaded again brings a new entity.** It does not
  equal the one in the variable, which stays gone. To find an entity
  again, tag it (`addEntityTag`) and look for the tag.
- **An entity that moved to another world is not gone**: the variable
  still reads and changes it.
- **A player who left** reads the same way (health `0`), but only
  until they reconnect: a variable or a list, global or local, then
  holds the connected player, also in a trigger that was waiting.
  `player()` and a `loopValue()` from before the wait stay the player
  who left. After a `wait`, use a variable.

`examples/stale.ts` and its behavior suite cover the health and the
reconnect in both runtimes.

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
- **`listSize`** of a variable that holds one value is no value, except
  for an item, where it is the amount.
- **A list where one value belongs** is a mistake that the types cannot
  see in `localList` and the like. For `canHoldItem`, `chunkLoaded`,
  `isOnline` and `isOp`, Skript asks for every one of them, and the engine for none: the
  condition is false. `equipmentOf` a list is empty in Skript and has no
  value in the engine.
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
A number or a plain word that is written out (`num(4)`,
`str("color")`) is emitted bare, as `{name::4}` and
`{name::color}`. One Skript-mode caveat: a **literal** with other
characters, such as a space, does not parse inside `fmt()` under
Skript 2.17.1 (`%{vindex::%"a b"%}%` is a load error), so the emitter
refuses it at build time; set a local variable to it first. Expression segments (variables, arguments,
player, ...) are fine there, and the engine has no such
restriction.
`examples/varindex.ts` + `examples/behavior/varindex.behavior.ts`
pin all of this under both runtimes.

Loop forms: `loopTimes` counts `loopValue()` from 1 to the count
(a fractional count floors) and has **no** `loopIndex()` — Skript
rejects it there ("There's no loop that matches 'loop-index'"),
and the player loop is the same; only the list loop provides an
index. `loopRange` is inclusive and descends when the start is
greater than the end (`numbers from 4 to 2` yields 4, 3, 2).

`whileLoop` re-evaluates its condition before every iteration.
Any condition works, with `and()`, `or()` and `not()` as well; see
[Logic in while loops](while-logic.md) for how they are written.
A boolean expression is accepted as the head too: it lowers to
the leaf `equals(expr, true)` (see [Conditions](conditions.md)), emitted
as `while <expr> is true:`.

`wait` suspends the rest of the trigger: everything after it —
the remainder of enclosing blocks, the remaining iterations of an
enclosing loop, the statements after the loop — runs after the
duration, in order. In Skript this is the runtime's own delay
behavior; the engine implements the same continuation semantics
on the Bukkit scheduler. Amounts may be fractional (`wait 0.5
seconds`); units are `ticks`, `seconds` and `minutes`.
