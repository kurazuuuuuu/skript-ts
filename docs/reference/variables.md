# Variable handles

Part of the [supported subset](../reference.md).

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

`memoryVar(name, ...indices)` (feedback #7) is `variable()`
with the name `-{name}` — the same node and type, so it works
wherever a `variable()` does: `set(memoryVar("last_place",
player()), locationOf(player()))`. Neither runtime writes a
`-`-prefixed variable to its store file (Skript's
`variables.csv`, the engine's `variables.json`): in Skript
this is the original's own rule (probed on 2.17.1 — after a
shutdown the csv holds the plain variable but not the `-` one,
and after a restart the `-` value is gone while the plain one
survives), and the engine mirrors it, including not scheduling
a save at all when only memory variables change. The value
lives for the session: it survives a script reload (probed
under Skript; the engine's store likewise survives its own
script reload) and is gone at a restart — silently: nothing
is written anywhere, so after the restart the variable simply
reads as not set, exactly like one that was never stored.
Anything that must survive a restart belongs in `variable()`
instead. `memoryList(name)` is the whole-list form —
`listVar()` under the same `-` name, holding exactly the
entries `memoryVar(name, index)` addresses.
Both reject an empty name and a name that already starts with
"-" (they add the prefix themselves) with a RangeError.
`examples/memoryvar.ts` shows both.

Keying note: in the engine, a player used as a variable index
keys by the player's **UUID** (feedback B6), so a handle's
slots survive a rename. Skript mode emits the same
`{name::%player%}` text, and the player index expands per the
server's Skript configuration (its "use player UUIDs in
variable names" setting). `examples/varhandles.ts` shows an
economy flow built on both handles.

`uuidOf(player)` (feedback B6-3) reads the UUID of a player,
another entity or a world as a text value, in both runtimes: the
engine reads the UUID directly, and Skript mode emits the original's
`uuid of %player%` (probed against the real Skript 2.17.1 —
the form parses and yields the same hyphenated lowercase
UUID string the engine produces). Any other target has
no value. Because the result is plain text it also works as
a variable index, addressing the same entry a player index
addresses under UUID keying. `examples/uuidof.ts` exercises
it as a value and as an index, and
`examples/behavior/uuidof.behavior.ts` pins both under both
runtimes.
