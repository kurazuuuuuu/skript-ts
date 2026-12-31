# Verification and the build / verify CLI

How skript-ts is verified, and the CLI that drives building and
verification. Moved out of the README.

## Verification

Two stages, both required:

1. **Golden tests** — `pnpm typecheck` and `pnpm test` (vitest). Every
   construct and every sample program is compared against expected `.sk`
   output in [`tests/fixtures/`](../tests/fixtures/).
2. **Real server check** — the emitted sample `.sk` files are loaded by an
   actual Paper server with the Skript plugin, and the console log must
   show no Skript errors. The server harness lives in `server/`
   (gitignored): Paper 1.21.11, Skript 2.17.1, Temurin JDK 21.
   `pnpm exec tsx examples/to-sk-files.ts` regenerates the `.sk` files
   of the five core samples (welcome, kit, chatlog, death, spawn) into
   `server/plugins/Skript/scripts/` for manual runs; the CLI's
   `build --deploy` and `verify` deploy the full sample set.

## Build & verify CLI

`bin/skript-ts.mjs` (run from the project root) drives the whole
pipeline. Stages are shown one line each: a running stage updates its
own line in place on a TTY, a finished stage stays with a ✓ or ✗, and
non-TTY output falls back to append-only lines.

```sh
# typecheck -> transpile into build/ (add --deploy to also copy into a server)
bin/skript-ts.mjs build [--src examples] [--out build] [--deploy] [--engine] [--engine-jar <path>] [--server-dir server] [--json]

# full verification against the throwaway sandbox server in server/
bin/skript-ts.mjs verify [--engine] [--engine-jar <path>] [--no-behavior] [--no-fresh] [--fast] [--json]
```

The CLI resolves its own toolchain (the tsx loader, the TypeScript
compiler) from the skript-ts package itself, and the behavior-test
bot library loads lazily only for `verify`'s behavior stage — a
project that merely consumes skript-ts (for example as a git
submodule) needs no tsx / TypeScript / mineflayer installation of
its own. The engine jar is resolved in this order: an explicit
`--engine-jar <path>`, then `<project>/engine/build/skript-ts.jar`,
then the jar built inside the skript-ts package — so a submodule
consumer needs no bridge copy of the jar at the project root. The
engine directory is chosen as a unit: the pinned PlaceholderAPI
companion comes from the same directory as the jar.

`verify` runs: typecheck → transpile → deploy → server start → script
load check (initial load plus `skript reload all`) → behavior tests →
stop. With `--json`, progress goes to stderr and a single JSON result
(per-stage status, mapped errors, behavior results) is printed to
stdout; the exit code is 0 only when everything passes.

For semantics probes there is a resident mode: `probe start` boots the
sandbox once under a background host process, each
`probe run <probe-dir> [--commands <file>]` swaps the hand-written
`.sk` probes into the scripts folder and reloads instead of rebooting,
and `probe stop` shuts it down (verifying no process or `session.lock`
is left behind). `probe status` reports whether it is running.

For engine-mode development there is a watch loop:
`bin/skript-ts.mjs watch --server-dir server [--src <dir>] [--yes] [--engine-jar <path>] [--no-engine-jar]`
runs against a server that is **already running** with the engine jar.
At startup watch places the resolved engine jar into the server;
`--no-engine-jar` skips that placement entirely (and the Skript.jar
disabling that comes with it) for servers whose plugin set is
managed elsewhere, instead of overwriting a running server's jar
(watch never starts or stops it). Each save is typechecked, transpiled
and deployed, and the engine reloads it without a restart: the CLI
writes a `reload.request` marker into the plugin data folder only
after the deploy completes, the engine polls for it, reloads, and
answers with `reload.status`. Byte-identical IR is skipped entirely
(no deploy, no reload), and a failed round leaves the running program
untouched. Note that a reload resets named timers and re-anchors
periodical triggers (first fire one full period after the reload)
while global variables persist — the same semantics as Skript's
`/skript reload`. Because the deploy target is a live server,
`--server-dir` is required explicitly, and the target (server dir,
world, MOTD, deploy folder) is confirmed before the first round.

Transpiling also writes a source map next to each `.sk` file
(`<name>.sk.map.json`) recording, for every emitted line, the AST node
path and the TypeScript call site that produced it. When Skript reports
a parse error, `verify` reports it mapped back to the TypeScript
position, e.g. `death.sk:2 → examples/death.ts:5:5 (body[0].body[0])`.

Before booting, `verify` wipes the sandbox's per-player state
(playerdata, Skript `variables.csv`, `ops.json`) so behavior tests
start from a clean slate; pass `--no-fresh` to keep it.

The behavior stage dominates a full run (measured at roughly 90% of
the total), so for the inner dev loop `verify --fast` runs a
deterministic one-in-three subsample of the behavior suites instead:
a suite is in the sample when the FNV-1a hash of its file name is
divisible by 3, which keeps membership stable as suites are added or
removed. The JSON result records a per-suite `durationMs` either way,
and the stage note names the slowest suite. `--fast` is a dev-loop
signal only — the full run without it remains the gate.

### Behavior tests

Load checks prove a script parses; behavior tests prove it _works_.
Tests are TypeScript modules in `<src>/behavior/*.behavior.ts` whose
default export receives a context (`src/behavior.ts`): connect a
[mineflayer](https://github.com/PrismarineJS/mineflayer) bot over a
real connection, wait for chat messages, run console commands, and
assert on inventory. The suites in
[`examples/behavior/`](../examples/behavior/) cover the welcome
broadcast and first-join item, the `/kit` permission flow, the op
chat-log relay, the death counter, and every later area (logic, lists,
functions, gameplay, events, text, GUIs, world, player state, display,
timespans, boss bars, command definitions, HTTP) plus the engine
builtins.

## CI and releases

GitHub Actions (`.github/workflows/ci.yml`) runs on
every pull request and on every push to `main`: `pnpm check`,
`pnpm test`, and the engine jar build with its unit checks, as
parallel jobs. On a pull request the jobs the changed paths cannot
affect are skipped (`.github/scripts/ci-plan.sh`); the `CI Gate` job
always reports the combined result. `pnpm check`
is the Vite+ toolchain check: Oxfmt format check, Oxlint, and the
tsgolint type check in one pass (see `vite.config.ts`). The server-backed
`verify` above has its own workflow, `.github/workflows/verify.yml`:
it boots a real Paper server and runs `verify` (Skript mode) and
`verify --engine` as two parallel jobs. A pull request runs only the
modes it can affect (`.github/scripts/verify-plan.sh`): engine changes
run engine mode, harness, behavior suite and dependency changes run
both, and a change to the library or the samples runs the modes whose
emitted files (`.sk` or `.ir.json`) it changes, or both when any
other output (such as a resource pack) changes. Merging does not run
them again; a daily run covers `main` when it has moved, and the
workflow can be started by hand. The `Verify (Skript + engine)` job
always reports the combined result. The Cloudflare suites run against their local stubs there, so no
credentials are needed. When a run fails, the server logs and the
`--json` results are attached to it as a
`verify-logs-<mode>` artifact.
With the pre-push hook on (`git config core.hooksPath .githooks`),
the same gates and the AI review run on this machine before a branch
is pushed (`.githooks/gate.sh`), and the pass is recorded as the
commit statuses `local/gate` and `local/ai-review`. The workflows
accept those when the repository owner set them, and then run
nothing. `git push --no-verify` skips the hook and leaves the work to
GitHub, as do pull requests from Dependabot and forks.
Pushing a `v*` tag runs `.github/workflows/release.yml`, which
re-runs the fast gates and the dependency audit, builds
`skript-ts.jar`, and publishes a GitHub Release (as a prerelease)
with the jar, a CLI bundle zip and a SHA-256 checksum file attached;
the artifacts and the checksum file carry signed build-provenance
attestations (see [SECURITY.md](../SECURITY.md)).
