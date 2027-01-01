---
name: skript-ts
description: Develop Minecraft Paper server scripts with skript-ts — typed TypeScript that runs on the skript-ts engine jar or, where Skript has the constructs, transpiles to .sk. Use when writing, reviewing, or debugging skript-ts programs, or when extending the skript-ts library itself. Covers the builder API, verified Skript semantics, and the real-server verification workflow.
---

# skript-ts

Write Minecraft (Paper) server scripts and games as typed TypeScript. A program is an ordinary
TypeScript module that builds an AST with builder functions from
the project's `src/api.ts` and emits it with `emit()` from
`src/index.ts` (in this repository the import path is
`"skript-ts"`). The clean-room engine jar runs it, with no Skript
plugin. A program that uses only constructs with a `.sk` form also
runs under Skript 2.17.1. That form exists for a fixed set of
constructs; all others are engine-only, as the reference says,
and so are the addons except quests.

## Read in this order

1. [writing-guide.md](writing-guide.md) — how to write: module
   shape, patterns, recipes, and what each expression holds at
   runtime (mapped to the Bukkit classes you already know).
2. [type-map.md](type-map.md) — the complete type
   correspondence: every value-returning builder mapped to the
   Bukkit/Paper class it holds at runtime, the closed name
   sets `tsc` checks, and where the static typing goes next.
3. [semantics.md](semantics.md) — the verified semantic facts
   that differ from intuition. The full canonical reference is
   the repository's `docs/reference.md`; anything not listed
   there is outside the supported subset.
4. [verification.md](verification.md) — how to prove a change:
   golden gates first, then a real server. A script that merely
   parses is not verified.

## The workflow

1. Write the program as builders — never hand-write `.sk` text.
2. `pnpm typecheck` and `pnpm test` (golden tests against
   `tests/fixtures/`: the `.sk` text, or the IR of engine-only ones).
   For a script that places blocks, `bin/skript-ts.mjs preview
   <script>` draws the build in seconds; look at it first.
3. `bin/skript-ts.mjs verify --engine` boots a real Paper server
   with the engine and runs the mineflayer behavior suites. A change
   to what has a `.sk` form, and a script that is to run under
   Skript, also needs `bin/skript-ts.mjs verify`.
4. If a semantic question comes up that the reference does not
   answer, probe it against the real Skript (see
   verification.md) — never guess semantics.

## Rules that bite first

- **Bodies are arrays.** Every event builder, command body, loop
  body and `if` branch takes an array of statements.
- **One TS file per `.sk` file**, same relative path and name.
- **Use `fmt()`** to compose messages from expressions; the
  emitter doubles quotes and percent signs for you.
- **Use `victim()` in death events** — `player()` there is a
  load error under Skript.
- **Stay inside the subset.** A construct outside
  `docs/reference.md` is a library change (API + engine + tests),
  not a script trick. New ones are engine-only. Whether a feature
  belongs in the library at all is decided by the table in
  `docs/extensions.md`.
- **Variables are dynamic by design.** Values from the variable
  store are loose-typed on purpose (Skript compatibility).
- **Engine-only constructs have no `.sk` form.** A program using one
  is engine-only as a whole: the build writes IR only, and it runs
  under `verify --engine`. Look for the mark in the reference before
  you use a construct in a script for a server with Skript.
