# Verification procedure (layer 3)

How to prove a skript-ts change works. The full CLI reference is
the repository's `docs/verification.md`; first-time environment
setup is `docs/agent-setup.md`. This file is the working
procedure and how to read the results.

## The gates, in order

Run all of them from the repository root. A later gate never
excuses a failing earlier one.

1. **Typecheck** — `pnpm typecheck`. Malformed programs must
   die here, before any server is involved.
2. **Golden tests** — `pnpm test`. Constructs and sample programs
   are compared against the expected output in `tests/fixtures/`:
   the `.sk` text, or the IR of engine-only ones. If you changed an emission on purpose,
   the fixture change is part of your change — review its diff
   like code.
3. **Real server, Skript mode** — `bin/skript-ts.mjs verify`, required
   for anything that changes what has a `.sk` form; engine-only
   features do not need it.
   Boots the sandbox Paper server, deploys the emitted `.sk`,
   checks the load (initial load plus `skript reload all`), and
   runs the mineflayer behavior suites in
   `examples/behavior/`. They run in a fixed world: mobs do not
   spawn by themselves, time and weather stand still, and before
   each suite the difficulty is peaceful again, it is a clear
   morning and all entities in loaded chunks but the players are
   gone. A suite that needs anything else sets it itself.
4. **Real server, engine mode** — `bin/skript-ts.mjs verify
   --engine`, required for anything touching the engine, the
   IR, or engine builtins. Deployment installs the jar and IR
   and renames `Skript.jar` aside; a plain `verify` afterwards
   restores Skript mode. The two runtimes must never be live at
   once (scripts would run twice).

In a checkout of skript-ts itself, with Docker, add `--container` to 3 and 4 (or set
`SKRIPT_TS_CONTAINER=1`): the run then has its own server and
ports, so it cannot collide with another `verify` on the same
machine, and needs no provisioned `server/`. The engine jar is
still built outside, with a JDK.

`--json` on `verify` prints one machine-readable result to
stdout (progress moves to stderr); exit code 0 means every
stage passed.

## Looking at a build without a server

For scripts that place blocks (`paint`, `setBlockAt`, console
`setblock` / `fill`), look at the result before booting anything:

```sh
bin/skript-ts.mjs preview examples/paint.ts --at 0,64,0 --view iso,south
```

It writes PNGs to `build/preview/`, for a small build in about a
second (seconds for hundreds of thousands of blocks). Open them
and check proportions, gaps and orientation, then fix the script
and repeat. Useful options: `--run "/command args"` to preview one
command (by default all entries run, so a clearing command wipes
what a building one placed), `--slice y=70` to look inside,
`--eye` / `--target` for a walk-up view, `--json` for block counts
and bounds.

Read the `NOT SHOWN` list every time: it names the statements the
picture leaves out, with their source lines (the first 12; `--json`
lists all). A preview is not a
verification — it does not replace the gates above. The options and
limits are in the repository's `docs/preview.md`.

## Reading the results

- **Stage lines**: one line per stage; finished stages keep a
  ✓ or ✗. Read the first ✗ — later stages often fail as a
  consequence.
- **Load errors** are reported mapped back to TypeScript
  positions through the `.sk.map.json` source maps, e.g.
  `death.sk:2 → examples/death.ts:5:5 (body[0].body[0])`.
  Fix the `.ts`; never edit generated `.sk` files.
- **Load check ≠ behavior.** A script can parse perfectly and
  still do the wrong thing (a variable interpolated without
  `%...%` is literal text, for instance). Behavior suites are
  the specification, in both runtimes for what has a `.sk` form; a
  semantic change without a behavior test proving it is unfinished.

## Writing a behavior suite

- Wait for what you expect. To let a script's `wait` go by, use
  `t.passTicks(n)`: the server runs those ticks as fast as it can. A
  bot's own movement goes by the clock, and so does `t.sleep(ms)`.
  Loading chunks does as well: after a far teleport, wait with
  `t.waitForLoaded(x1, z1, x2, z2)` before you `fill`.
- Look only at what arrived after the action: `bot.run(command,
  ...replies)`, or `bot.mark()` before it and `bot.waitNew(mark, ...)`
  after. `waitForMessage` accepts messages from before.
- `bot.expectNone(mark, ...)` proves that something did not happen, up
  to now. Let time pass first for scripts that wait.
- `bot.clickChat`, `bot.visibleEntities`, `t.waitForEntity`,
  `t.waitForNoEntity` and `t.waitUntil` cover clickable chat, mobs and
  everything else. `docs/verification.md` has an example.
- Break the script on purpose once and see the suite fail.

## Probing unknown semantics

When the reference does not state a behavior, measure it. For a
construct with a `.sk` form, ask the real Skript:

1. `bin/skript-ts.mjs probe start` — boots the sandbox once
   under a resident host.
2. Write small hand-written `.sk` probes into a directory and
   run `bin/skript-ts.mjs probe run <probe-dir>
   [--commands <file>] [--out <file>]` — the probes are swapped
   into the scripts folder and reloaded; each console command
   line is sent in turn; the round's log slice lands in the out
   file. Parse errors in a probe are findings, not failures.
3. `bin/skript-ts.mjs probe stop` — shuts down and verifies no
   server process or `session.lock` is left behind.
   `probe status` reports liveness.

The world of `server/` still has what the last `verify` set: peaceful
difficulty, no natural spawns, time and weather standing still, no
random ticks. When the behavior depends on it, set it back first:
`difficulty easy`, `gamerule spawn_mobs true`, `gamerule advance_time
true`.

Record what you measured in the change (and in
`docs/reference.md` when it generalizes). Never encode a guessed
behavior into the API, the emitter, or the engine.

## Watch mode (engine development)

Against an **already running** engine server:
`bin/skript-ts.mjs watch --server-dir server`. Each save is
typechecked, transpiled and deployed; the engine reloads
without a restart. Byte-identical IR is skipped entirely, and a
failed round leaves the running program untouched. Note that a
reload resets named timers and re-anchors periodical triggers,
while global variables persist — the same semantics as
`/skript reload`.

## Sandbox discipline

- Verification only ever boots the throwaway sandbox in
  `server/`. Never point `--server-dir` at a real server.
- `verify` wipes per-player state (playerdata, `variables.csv`,
  `ops.json`) before booting so behavior tests start clean;
  `--no-fresh` keeps it. The world itself persists between
  runs — behavior tests are written to tolerate that. With or
  without `--no-fresh` they remove the entities in the loaded
  chunks and change game rules, so never run them on a server
  somebody plays on.
