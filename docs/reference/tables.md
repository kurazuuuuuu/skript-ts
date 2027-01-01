# Tables

Part of the [supported subset](../reference.md).

`table(name, entries)` (feedback #8) defines a build-time
read-only table from a plain object whose values share one
scalar type — `const price = table("price", { bread: 5,
apple: 3 })` — and the returned handle reads from it:
`price.get(id)`, or `price.get(id, 0)` when a missing key
should read as a default instead of no value. The handle's
reads are typed from the entries (a number table reads as
`NumExpr`, a text table as `TextExpr`, a boolean table as
`BoolExpr`), and the key may be a literal or any expression.

Include the handle — or its `.definition` — in `script()`:
that is where the entries are stored, once. Under Skript the
definition emits one `on load` trigger that first deletes
the whole `{-price::*}` list and then fills the memory-only
variables (`{-price::bread}` and friends, never saved) —
the delete keeps a reload faithful, since memory variables
survive one and an entry removed from the table must stop
reading — and each `get` is an indexed read of them; in the
engine the definition allocates one map at load and each
`get` reads through it. Define each table name once (names
are case-insensitive storage): two scripts defining the
same name share the Skript variables, and in both runtimes
the later definition in load order replaces the earlier. However often the table is read, the entries are
stored once — not once per lookup, as a `when` chain in
front of every read would (measured on an 80-entry table
with three lookups: 1,706 bytes of IR against 15,805 for the
when-chain form). One ordering note: under Skript the fill
runs in `on load` order, so an `onLoad` handler that reads a
table must come after the table's definition in `script()`
(or in a later-loading file); the engine builds its tables
before load handlers run, so it reads them in any order.
Text entries are literals: color codes in them are read
when the text is shown, like those of any string literal.

Keys match by Skript's variable-index rules, probed on the
real 2.17.1 and mirrored in the engine and the preview:
matching is case-insensitive. Literal keys — the entries,
and literal keys passed to `get()` however written (a plain
string, `str(...)`, or a `fmt(...)` of literals) — are
canonicalized at build time the way JavaScript reads a
number: `"05"` and `5` written literally both address
the `5` entry, `"0x10"` addresses the `16` entry, and
`"1d"` is its own text key in both runtimes. A key arriving at run
time is used verbatim (apart from case), as an expression
index is under Skript: a variable holding the text `"5"` or
the number `5` lands on the `5` entry, but a variable
holding `"05"`, `"5.0"` or `"0x10"` misses it (probed). The
builder enforces what those rules imply: keys differing only
by case or numeric form (`Bread` / `bread`, `"5"` / `"05"`)
are a build error, as are an empty key, surrounding
whitespace, control characters, and keys containing `"`,
`%`, `{`, `}` or `:` (those cannot be written as a variable
index in the emitted `.sk` — a quoted colon key truncates at
the colon under Skript, and a quoted key breaks inside
message interpolations; both probed). Table names
reject whitespace and the same characters. Values must be
finite scalars of one shared type. A missing key reads as no value, like
an unset variable. `examples/table.ts` shows all of it.
