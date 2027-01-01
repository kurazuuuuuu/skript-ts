# Verification and the build / verify CLI

How skript-ts is verified, and the CLI that drives building and
verification. Moved out of the README.

## Verification

Two stages, both required:

1. **Golden tests** — `pnpm typecheck` and `pnpm test` (vitest).
   Constructs and sample programs are compared against the expected output
   in [`tests/fixtures/`](../tests/fixtures/): the `.sk` text, or the IR of
   [engine-only](reference.md#the-sk-output) ones. A new feature
   adds `tests/golden/<feature>.test.ts`, named like its folder in
   `src/features/`, and its fixtures. The tests of some older features,
   such as `tests/sidebar.test.ts`, are directly in `tests/`.
2. **Real server check** — an actual Paper server loads the samples and
   the [behavior tests](#behavior-tests) play them, with the engine
   (`verify --engine`) and, for what has a `.sk` form, with the Skript
   plugin (`verify`). There the console log must show no Skript errors.
   The server harness lives in `server/`
   (gitignored): Paper 1.21.11, Skript 2.17.1, Temurin JDK 21.
   `pnpm exec tsx examples/to-sk-files.ts` regenerates the `.sk` files
   of the five core samples (welcome, kit, chatlog, death, spawn) into
   `server/plugins/Skript/scripts/` for manual runs; the CLI's
   `build --deploy` and `verify` deploy the full sample set.

What no test covers yet is looked for by hand: [tools/parity](parity.md)
runs one generated program in both runtimes and lists what differs.

## Build & verify CLI

`bin/skript-ts.mjs` (run from the project root) drives the whole
pipeline. Stages are shown one line each: a running stage updates its
own line in place on a TTY, a finished stage stays with a ✓ or ✗, and
non-TTY output falls back to append-only lines.

```sh
# typecheck -> transpile into build/ (add --deploy to also copy into a server)
bin/skript-ts.mjs build [--src examples] [--out build] [--deploy] [--engine] [--engine-jar <path>] [--server-dir server] [--json]

# full verification against the throwaway sandbox server in server/
bin/skript-ts.mjs verify [--engine] [--engine-jar <path>] [--suites <a,b,...>] [--no-behavior] [--no-fresh] [--fast] [--container] [--json]

# scaffold a minimal consuming project (package.json, tsconfig.json, one sample script, .gitignore)
bin/skript-ts.mjs init [folder] [--json]
```

`init` asks no questions and never overwrites an existing file: it
creates only what is missing and prints what it created and what it
left (or the same as JSON with `--json`). With no folder it scaffolds
the current directory. The package is not published to npm, so the
scaffold's dependency is a sibling checkout (`file:../skript-ts` — the
current distribution form: clone this repository beside the project
and build it once there). Swap it for a local pack (`npm pack`
tarball) when working offline. Installing skript-ts with
pnpm 11 or newer stops once with
`ERR_PNPM_IGNORED_BUILDS` until dependency build scripts are
approved: run `pnpm approve-builds` and approve `esbuild` (which
tsx uses), or allow it beforehand in the project's
`pnpm-workspace.yaml` (`allowBuilds: { esbuild: true }`).

The CLI resolves its own toolchain (the tsx loader, the TypeScript
compiler) from the skript-ts package itself — a project that merely
consumes skript-ts (for example as a git submodule) needs no tsx /
TypeScript installation of its own. The behavior-test bot library
(mineflayer, most of whose install size is the `minecraft-data`
tree) is an optional peer dependency: it loads lazily only for
`verify`'s behavior stage, and production installs skip it
entirely (measured: ~592 MB with it, ~49 MB without). If a behavior
run finds it missing, it stops and prints the install command
(`pnpm add -D mineflayer`); `build` and `verify --no-behavior`
work without it. The engine jar is resolved in this order: an explicit
`--engine-jar <path>`, then `<project>/engine/build/skript-ts.jar`,
then the jar built inside the skript-ts package — so a submodule
consumer needs no bridge copy of the jar at the project root. The
engine directory is chosen as a unit: the pinned PlaceholderAPI
companion comes from the same directory as the jar. Putting the
server back into Skript mode removes those companion jars only when
this tool deployed them into that folder and they are unchanged
since: the deploy records each jar's SHA-512 in a marker file
(`plugins/.skript-ts-deployed.json`) in the folder. A `Vault.jar` or
`PlaceholderAPI.jar` the user placed there herself — whose bytes may
be the official, pinned ones — has no such record, so it is kept, as
is every jar when the marker is missing. The marker is removed once
an uninstall has processed it. Jars deployed before the marker
existed have no record and stay until an engine-mode deploy records
them again (or they are removed by hand); the deploy note says when
a jar was kept.

In a checkout of this repository, `verify --engine` also deploys the
real Vault and the plugin of `engine/test-plugin/`, which gives it an
economy, for the sample `vault`. Without them (`engine/fetch-libs.sh`
and `engine/build.sh` make them) its suite checks only what happens
without Vault. No other project gets them, and neither does a server
that `watch` deploys to.

`verify` runs: Type check → Transform → Deploy → Server start → Load
check (initial load plus `skript reload all`) → Behavior tests → Stop.
With `--json`, progress goes to stderr and a single JSON result
(per-stage status, mapped errors, behavior results) is printed to
stdout; the exit code is 0 only when everything passes.

The load check also compares how many scripts the server loaded with how
many were built, so a script that never got there does not go unnoticed.
In Skript mode a `.sk` file of your own in `plugins/Skript/scripts` makes
it fail for that reason; Skript skips files and folders whose name starts
with `-`, and so does the count.

The sandbox server is booted with capped JVM memory settings
(512m heap, SerialGC, metaspace/code-cache/direct-memory caps —
see `src/cli/server.ts` and the memory note in
[agent-setup.md](agent-setup.md)), and the sandbox's server
settings are the low-memory ones from that setup, so the whole
process stays below 1 GiB even with several sandboxes running side
by side. A sandbox provisioned before those settings existed keeps
the old server settings — and can exceed 1 GiB by a little — until
they are applied (re-running `.github/scripts/verify-sandbox.sh`
or the manual steps in the setup guide rewrites them); the JVM
caps apply either way. The default max heap is 512m (was 1G);
use `SKRIPT_TS_SERVER_HEAP=1G` for a non-flat world or a server
with many plugins, where 512m may not hold.
`SKRIPT_TS_SERVER_HEAP` and `SKRIPT_TS_SERVER_JVM_ARGS` override
the heap and append extra JVM arguments. A server never outlives the
process that started it, not even when that is killed: a small shell
next to it notices and stops it. On Windows that watcher is not used
(`stopAfterParent` does nothing there), so a server whose process is
killed may stay running; stop it from its console or with the task
manager.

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
start from a clean slate; pass `--no-fresh` to keep it. That does not
keep the world as it was: the behavior tests remove the entities in the
loaded chunks and change game rules, difficulty, time and weather either
way (see [Behavior tests](#behavior-tests)). Do not run them on a server
you play on.

It also writes `spawn-protection=0` to the sandbox's `server.properties`.
With spawn protection on, the server silently ignores right clicks near
the spawn by every bot that is no operator, as soon as any suite has
made one an operator.

The behavior stage dominates a full run (measured at roughly 90% of
the total), so for the inner dev loop `verify --fast` runs a
deterministic one-in-three subsample of the behavior suites instead:
a suite is in the sample when the FNV-1a hash of its file name is
divisible by 3, which keeps membership stable as suites are added or
removed. The JSON result records a per-suite `durationMs` either way,
and the stage note names the slowest suite. `--fast` is a dev-loop
signal only and never decides whether a change may be merged.

`verify --suites kit,gui` runs just the named suites (file names
without `.behavior.ts`); an unknown name is an error, and an empty
list (`--suites ""`) stops after the load check. The default is every
suite.

### In a container

`verify --container` runs the same verification (CLI, Paper, bot and
stub servers) inside one Docker container. Two runs on one machine
otherwise get in each other's way: each needs a free Minecraft port and
a server directory of its own, and the suites' stub servers use fixed
ports. In a container all of that is private to the run, nothing is
published to the host, and any number of runs can overlap as far as CPU
and memory allow. It works with every Docker (Docker Desktop, OrbStack,
Docker Engine) and needs no provisioned `server/`, and a JDK only to
build the engine jar:

```sh
bin/skript-ts.mjs verify --container [--engine] [--fast] [--json]
export SKRIPT_TS_CONTAINER=1   # make it your default; --no-container overrides it
```

Exit code and `--json` result are those of a run without a container.
When the container does not get as far as a result, the exit code is 2
and `--json` reports one failed stage, `Container`.
What differs:

- **Files.** The project is mounted read-only and copied inside, without
  `node_modules`, `.git`, `server/`, `build/` and `.env` files. The run
  gets a new server directory and never touches yours, so
  `--server-dir`, `--java`, `--out` and `--no-fresh` cannot be combined
  with `--container`; under `SKRIPT_TS_CONTAINER=1` they mean a run
  without a container. The emitted `build/` is gone with the container;
  run `skript-ts build` to look at it. For `--engine`, build the jar
  first as usual. It works in a checkout of this repository only, not in
  a project that uses skript-ts.
- **Logs.** The server's logs go to
  `.verify-container/<time>-<mode>-<pid>/` while it runs; the ten
  newest of ended runs are kept. Deleting `build/` does not affect them.
- **Environment.** Only variables whose names start with `SKRIPTTS_`
  are passed on, which are those the engine and the suites read, and
  the server's memory settings (`SKRIPT_TS_SERVER_*`). A script that
  reads another one with `env()` does not see it.
- **Memory.** The container may use 3 GB. When that is not enough, the
  run says so; `SKRIPT_TS_CONTAINER_MEMORY=4g` allows more. It is this
  much because the suite `worldcrash` starts a second server.
- **Interrupting.** Ctrl-C, a killed CLI and a closed terminal all end
  the container, and with it every process of the run.

The image holds Node, a JDK and the npm packages of `pnpm-lock.yaml`,
and nothing of the project or of Minecraft
([docker/verify/Dockerfile](../docker/verify/Dockerfile)). Its tag is a
hash of those inputs, so every checkout with the same dependencies
shares one image and editing code never rebuilds it. A missing image is
pulled from `ghcr.io/kurazuuuuuu/skript-ts-verify` if it is published
there and built otherwise. `SKRIPT_TS_CONTAINER_IMAGE` names another
image: without a tag it is looked up and built the same way, with a tag
it is used as it is. The server jars are downloaded and checked by
`.github/scripts/verify-sandbox.sh`, once per version, into a volume
that all runs start from.

Images and volumes of older versions stay until you remove them. Both
carry the label `dev.skript-ts.verify`; what is still needed comes back
with the next run:

```sh
docker image prune --all --filter label=dev.skript-ts.verify
docker volume prune --all --filter label=dev.skript-ts.verify
```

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

Wait for what you expect instead of sleeping, and look only at what
arrived after the action. `waitForMessage` also finds messages from
before, so a second check for the same text passes whatever happens.

```ts
const bot = await t.connect("QuestBot");
// Send, then wait for each reply that arrives after the command.
const from = await bot.run("/quest talk", "Guide: Hello!", /^Quest: /);
await bot.clickChat(from, "[Accept]"); // runs its run_command
await bot.waitNew(from, "Quest accepted");
await bot.expectNone(from, /^Error/); // nothing of the kind until now
await t.console('summon iron_golem 5 -60 5 {Tags:["boss"]}');
await t.waitForEntity("@e[tag=boss]"); // asks the server
await t.waitUntil(
  "the boss in sight",
  () => bot.visibleEntities(), // type, name and position
  (seen) => seen.some((entity) => entity.type === "iron_golem"),
);
```

- A string has to be the whole message; use a RegExp for a part of it.
- `expectNone` sends a marker and looks at everything that arrives
  before it. It needs no fixed delay, but it cannot see what happens
  later: when the script waits, or a mob or a timer acts, let that time
  pass first. After a chat message (not a command) wait for what the
  script does with it, because the server handles chat on the side and
  the marker could overtake it; `expectNone` insists on that.
- To let a script's `wait` or `every`, or an effect, go by, use
  `t.passTicks(n)`: the server runs those ticks as fast as it can
  (`/tick sprint`), 100 of them in about 0.1 s, and skips none. What goes
  by the clock does not pass with them: a bot that walks, falls or digs, a
  web request, `now()`, a command's cooldown. Wait for what these cause,
  or by the clock, with `t.sleep(ms)`.
- Before a `fill` or the like that follows a teleport or `/forceload`,
  wait for the chunks with `t.waitForLoaded(x1, z1, x2, z2)`. Loading goes
  by the clock, too, and a `fill` fails until it is done.
- `waitForEntity` and `waitForNoEntity` count entities in loaded chunks
  only, and measure distances from the world spawn.
- A timeout shows what was seen last. When a bot is kicked or loses its
  connection, its waits and the running `waitUntil` fail at once with the
  reason; `bot.lost()` returns it.

The suites share one server, so `verify` keeps its world still
(`src/cli/test-world.ts`): no mobs spawn by themselves, time and
weather stand still, and there are no random ticks (nothing grows).
Before each suite it sets peaceful difficulty, morning and a clear
sky, and removes every entity but players from the loaded chunks. A
suite that needs night or hostile mobs asks for them itself, with
`t.console("difficulty easy")` for example.

A suite that starts a server of its own, as `worldcrash` and `varrestart`
do, gets none of this there: that server has the defaults.

The game rules and the difficulty stay in the world of `server/` after
the run. To probe something that depends on them, set them back first, for
example `difficulty easy` (on peaceful a hostile mob is gone at once),
`gamerule spawn_mobs true` and `gamerule advance_time true`.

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
`verify --engine` as parallel jobs. A pull request runs only the
suites it can affect (see below). When the suites of a mode would take
longer than ten minutes, two jobs share them (`engine-1` and
`engine-2`), each with a server of its own. `.github/scripts/verify-split.ts`
divides them so that both take about as long, by the times of the last
full run on `main`; a suite that run did not have counts as an average
one. Merging does not run them again; a
daily run covers every suite when `main` has moved, and the workflow
can be started by hand. The `Verify (Skript + engine)` job always
reports the combined result. The Cloudflare suites run against their
local stubs there, so no credentials are needed. When a run fails, the server logs and the
`--json` results are attached to it as a
`verify-logs-<job>` artifact, such as `verify-logs-skript` or
`verify-logs-engine-2`.
A failed daily run opens an issue that names the job of each failed
suite, or comments on the one that is still open; the next run that passes closes it.

The sandbox and every pull request use Paper 1.21.11, the version this
project is written for. `.github/workflows/verify-newer.yml` runs the
engine's suites on a newer Paper as well, daily and by hand on `main`.
That is only an early warning of what a newer version changes, and no
promise that it is supported. It has runs and an issue of its own, so
neither Paper hides how the other did. To run it here, give that server a
directory of its own. It needs Java 25, and ViaVersion and
ViaBackwards, which the script installs, because the bots do not speak
its protocol yet:

```sh
SANDBOX_PAPER=newer SANDBOX_DIR=build/server-newer bash .github/scripts/verify-sandbox.sh
(set -a; . .github/scripts/verify-engine.env; bin/skript-ts.mjs verify --engine \
  --server-dir build/server-newer --java /path/to/jdk25/bin/java)
```

A pre-push hook can do this work before the push. Install it once per
clone:

```sh
git fetch origin main && git show origin/main:.githooks/install.sh | bash
```

It goes into the shared `.git/hooks`, so it covers linked worktrees,
and it runs the scripts of `origin/main`, whatever is checked out. Do
not set `core.hooksPath` to `.githooks` instead, and unset it where it
is set (`git config --unset core.hooksPath`): checking out someone's
branch would then run the hooks that branch brings, with your rights.

With the hook installed,
the same gates and the AI review run on this machine before a branch
is pushed (`.githooks/gate.sh`), and the pass is recorded as the
commit statuses `local/gate` (the checks of `ci.yml`), `local/verify`
and `local/ai-review`, together with the commit of `main` it was tested
on. Each workflow accepts its own when the repository owner set it and
`main` is still that commit, and does not run the same again. Two things
still run on GitHub:

- The jobs of the AI review harness, because the tests of its sandbox
  need Linux. The hook runs the others only as an early warning.
- The AI review, unless nothing is lost without it. The hook sets
  `local/ai-review` only when it found no Crit, Major or Minor, and
  notes a hash of the title and body it judged. GitHub judges again
  when either has changed since, when the change has to wait for a
  human, when `ai-review` already failed on that commit, or when the
  pull request has a label of an earlier review
  (`.github/scripts/local-review-rules.ts`).

When more than ten suites are planned, the hook leaves the server
verification to CI and sets no `local/verify`, because GitHub closes a
connection that waits too long for the push. The ten count both modes
together: five suites in both modes are ten. `git push --no-verify`
skips the hook and leaves the work to GitHub, as do pull requests from
Dependabot and forks.

Several pushes are checked at once, up to four, each in a checkout of
its own. For two things they queue, first come first served: `pnpm
check`, the unit tests and the engine build, which use every core, and
the servers, whose ports and directories exist once. The AI review runs
beside the server verification. Everything runs at a low priority
(`nice`). If the load is above twice the number of cores at the moment
the tests of a push are done, the next push waits with its tests until
the server verification of that push is over, too. This is decided once,
so a load that rises later changes nothing. The hook says how many
pushes are ahead, a push that is killed keeps nobody waiting, and a
commit does not queue at all when its checks, its server verification
and its AI review (without findings) have all passed on this `main`.
When one of them is missing, it queues again and runs only what is
missing. Each run has a folder of its own under
`~/.cache/skript-ts-gate/logs`, kept for a week, and ends with how long
it took and how much of that was waiting.

Should a change to the hook on `main` keep everybody from pushing, push
its revert with `git push --no-verify`: CI then checks it, and every hook
uses the old scripts again once it is merged.

GitHub ends an SSH connection after 6 silent minutes (measured). The
checks can take longer, also because they wait for those of another
push. The hook then says that nothing was pushed; push again, which is
quick because the passes are recorded. To avoid it, let ssh send
something now and then, for example in your `~/.ssh/config`:

```text
Host github.com
  ServerAliveInterval 30
```

### Which suites a change runs

`main` is known good, so a suite none of whose inputs changed would
only repeat a known result. `.github/scripts/verify-plan.ts` compares
a pull request with `main` and picks the suites for each mode, for CI
and the hook alike, and logs the reason for each. The rules are in
`verify-affected.ts` next to it:

| Change                                                                                                                                                                                                | Runs                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| library, samples                                                                                                                                                                                      | both sides are built; a changed `X.sk` runs the suites of sample `X` in Skript mode, a changed `X.ir.json` in engine mode                                                                                                                                                           |
| the example resource pack                                                                                                                                                                             | the suites that look into it                                                                                                                                                                                                                                                        |
| `examples/behavior/X.behavior.ts`                                                                                                                                                                     | suite `X`, and those that import it, in the modes in which they do anything                                                                                                                                                                                                         |
| any other file in `examples/behavior/`                                                                                                                                                                | the same for the suites that import it, also through another helper, and those with an import that cannot be read; every suite when none is known to                                                                                                                                |
| an engine feature class (`XFeature.java`), or a class that only feature classes use                                                                                                                   | engine mode: the suites of the samples whose IR contains one of its node kinds; when only handlers in `register` differ, just the kinds of those. Every suite, if other parts of a class differ that listens to server events or overrides a hook of `Feature` (`programEnds`, ...) |
| `Features.java`, only features added or removed                                                                                                                                                       | engine mode: the suites of the samples that use these features                                                                                                                                                                                                                      |
| another engine class that serves one feature (`Timers`, `Urls`, `Paint`, ...)                                                                                                                         | engine mode: the suites of the samples that use the feature                                                                                                                                                                                                                         |
| anything else in the engine (comments aside), a feature class of an unfamiliar shape or that `Features.java` does more with than list, or another order of the features that listen or override hooks | engine mode: every suite                                                                                                                                                                                                                                                            |
| the part of the CLI that runs `verify`, `verify.yml`, `tsx` or `typescript`                                                                                                                           | five quick suites that each depend on something the CLI sets up, three of which run in Skript mode as well; for the CLI the output is compared as well, as for the library                                                                                                          |
| world migrations: `src/addons/world/`, `src/cli/world.ts`, `src/cli/block-states.ts`, `examples/worldmap.ts`                                                                                          | engine mode: `worldmap` and `worldcrash`, as the build emits nothing for them                                                                                                                                                                                                       |
| the bot library: `src/behavior.ts` and what it imports                                                                                                                                                | engine mode: every suite                                                                                                                                                                                                                                                            |
| mineflayer and its dependencies, the Paper and Skript builds, `src/cli/test-world.ts`                                                                                                                 | everything; for mineflayer only in engine mode                                                                                                                                                                                                                                      |
| documents, unit tests, other workflows, development tools                                                                                                                                             | nothing                                                                                                                                                                                                                                                                             |
| an unknown path, or a comparison that fails                                                                                                                                                           | everything                                                                                                                                                                                                                                                                          |

New features are for the engine alone, and the `.sk` output is kept as it
is. So Skript mode runs only for what can show there: emitted `.sk` files,
suites that changed and run there (one that begins with
`if (t.mode !== "engine") return;` does not), and what sets up its server.
The load check there counts the scripts that Skript loaded, too. What
else could differ in that mode is left to the daily run.

What a suite is there for is read from its own file, so adding one needs
no entry in a list. It belongs to the sample of the same name; when it
drives others, instead or as well, it names them in a line of its own:

```ts
// samples: events3
```

`// samples: none` marks a suite that tests the bot library itself. A suite that has neither a sample of
its name nor such a line runs for a change to any sample, and a unit
test asks for the line. So does one whose line is not understood, such
as `// Samples: a` or a second line.

The code is searched, not parsed. Where that leaves a doubt, the rules
take more suites, never fewer.

These lines and the code of the suites come from the pull request, the
rules from `main`. A pull request cannot keep a suite from running for
itself by editing them, at least in engine mode (a suite that it makes
engine-only no longer runs in Skript mode): a suite whose file changes runs, and so do the
suites that import a changed helper. Later pull requests go by what was
merged, though, so a review has to check a `// samples:` line; the unit
tests only see that it names the sample of every command that the suite
writes out as `"/name"`, and that no other suite than `bottools` says `none`. The daily
run takes every suite in any case.

A sample without a suite runs everything, except those listed in
`LOAD_ONLY`, which only have to load. Samples share
one server, so a change to one can in principle disturb the suite of
another; the daily run is there to catch that.
Pushing a `v*` tag runs `.github/workflows/release.yml`, which
re-runs the fast gates and the dependency audit, builds
`skript-ts.jar`, and publishes a GitHub Release (as a prerelease)
with the jar, a CLI bundle zip, the npm tarball (`skript-ts-<version>.tgz`
from `npm pack`, smoke-verified in an empty folder after the
artifacts are uploaded) and a SHA-256 checksum file attached;
the artifacts and the checksum file carry signed build-provenance
attestations (see [SECURITY.md](../SECURITY.md)).
