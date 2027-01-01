# Agent setup guide

Step-by-step setup for an AI coding agent (or a human driving one)
to get from a fresh clone to a passing `verify` run. Follow the
steps in order; each step lists the exact command and what success
looks like. If a step fails, go to
[Troubleshooting](#troubleshooting) before trying variations.

Japanese version: [agent-setup.ja.md](agent-setup.ja.md)

## 0. Prerequisites

| Tool    | Requirement                                                                                       | Check            |
| ------- | ------------------------------------------------------------------------------------------------- | ---------------- |
| Git     | any recent version                                                                                | `git --version`  |
| Node.js | 22 or newer (`pnpm check` / `pnpm test` run on Vite+, which requires Node ^22.18, ^24.11 or >=26) | `node --version` |
| pnpm    | 12.15.0 (pinned by `packageManager` in `package.json`; Corepack will provide it)                  | `pnpm --version` |
| JDK     | 21 (Temurin or any distribution) — needed by the sandbox server, the engine build, and `verify`   | `java -version`  |

If pnpm is missing, enable Corepack: `corepack enable` (it reads
the pinned version from `package.json`).

## 1. Clone and install

```sh
git clone https://github.com/kurazuuuuuu/skript-ts.git
cd skript-ts
pnpm install
```

Success: `node_modules/` exists and the install exits 0.

## 2. Fast gates (no server needed)

```sh
pnpm typecheck
pnpm test
```

Success: typecheck exits 0; the vitest run reports all tests
passing. These golden tests compare the constructs and sample
programs against the expected output in `tests/fixtures/`: the `.sk`
text, or the IR of engine-only ones.

## 3. Provision the sandbox server

`verify` boots a throwaway Paper server from the `server/`
directory (gitignored). Provision it once:

1. Create the layout:

   ```sh
   mkdir -p server/plugins
   ```

2. Put a **Paper 1.21.11** server jar at `server/paper.jar`
   (download from https://papermc.io/downloads — pick the 1.21.11
   build).

3. Put a **Skript 2.17.1** plugin jar at `server/plugins/Skript.jar`
   (download from https://github.com/SkriptLang/Skript/releases —
   release 2.17.1).

4. Accept the Minecraft EULA in `server/eula.txt`:

   ```sh
   printf 'eula=true\n' > server/eula.txt
   ```

5. Put the server in offline mode (the test bots have no Minecraft
   accounts), have it listen on loopback only, and make its world
   flat and empty (the suites expect the surface at y=-60 and no
   villages; delete
   `server/world*` if a different world is already there):

   ```sh
   cat > server/server.properties <<'PROPS'
   online-mode=false
   server-ip=127.0.0.1
   level-type=minecraft\:flat
   generate-structures=false
   level-seed=1
   view-distance=4
   simulation-distance=3
   PROPS
   ```

   The low view/simulation distances keep the resident chunk area
   small (see the memory note below). Also keep the nether and the
   end unloaded (no suite uses them) and the bundled spark profiler
   off, and exempt the bots from the kick Paper gives players who send
   commands in quick succession — `verify-sandbox.sh` writes these
   files for you; on a hand-provisioned sandbox, create them yourself
   (Paper fills in the defaults for omitted keys on first boot):

   ```sh
   cat > server/bukkit.yml <<'YAML'
   settings:
     allow-end: false
   YAML
   mkdir -p server/config
   cat > server/config/paper-global.yml <<'YAML'
   _version: 31
   chunk-system:
     io-threads: 1
     worker-threads: 1
   misc:
     enable-nether: false
   spark:
     enabled: false
   YAML
   cat > server/spigot.yml <<'YAML'
   commands:
     enable-spam-exclusions: true
     spam-exclusions:
     - /
   YAML
   ```

6. Let the engine reach HTTP stubs on loopback (the HTTP suite needs
   it in engine mode):

   ```sh
   mkdir -p server/plugins/skript-ts
   echo '{ "http": { "allowPrivateAddresses": true } }' > server/plugins/skript-ts/config.json
   ```

With Docker you can skip this step: `verify --container` runs in a
container that brings its own Java and server
([In a container](verification.md#in-a-container)). Use it whenever
another `verify` may be running on the same machine.

`.github/scripts/verify-sandbox.sh`, the script CI uses, does all of
the above, including fetching pinned builds of both jars. The
Cloudflare suites exercise anything only when the stub environment
variables in `.github/scripts/verify-engine.env` are set; without
them they pass without running.

The CLI finds Java in this order: the `--java <path>` flag, the
`SKRIPT_TS_JAVA` environment variable, a JDK bundled at
`~/workspace/tools/jdk-21.0.13+9` when one is present there, then
`java` on your `PATH`.
If your JDK 21 is not the default `java`, pass it explicitly in
step 4 (for example `--java /path/to/jdk21/bin/java`).

The sandbox server is booted with capped JVM memory settings
(`src/cli/server.ts`, shared by `verify` and the probe host):
`-Xmx512m` (the default was `-Xmx1G` until now) with a small
`-Xms`, SerialGC, and explicit caps on metaspace (192m), the code
cache (192m reserved — only touched pages count; sized so it is
not flushed mid-run), direct memory (64m), the young generation
(`MaxNewSize` at 3/16 of the heap — 96m at the 512m default, so
post-startup Full GC pauses stay rare) and
thread stacks (1m —
the Linux x64 JVM default, kept so recursive scripts still have
production-like stack headroom), with C2 compilation off. Together
with the server settings above, the whole server process stays
below 1 GiB (macOS `footprint`), so several sandboxes can run side
by side on a developer machine. A sandbox provisioned before these
server settings existed keeps the old ones — and can exceed 1 GiB
by a little — until they are reapplied (re-run
`verify-sandbox.sh` or apply the files above by hand); the JVM
caps apply immediately either way. Override the heap with
`SKRIPT_TS_SERVER_HEAP` (`SKRIPT_TS_SERVER_HEAP=1G` for a non-flat
world or a server with many plugins, where 512m may not hold) and
append extra JVM arguments with `SKRIPT_TS_SERVER_JVM_ARGS` when a
suite genuinely needs more. (Switching the GC itself takes both
flags, e.g. `-XX:-UseSerialGC -XX:+UseG1GC` — selecting a second
collector without deselecting SerialGC makes the JVM refuse to
start.)

## 4. First verification (Skript mode)

From the repository root:

```sh
bin/skript-ts.mjs verify --json
```

This runs: Type check → Transform the examples → Deploy into the
sandbox → Server start → Load check (initial load plus
`skript reload all`) → Behavior tests (mineflayer) → Stop. With
`--json`, progress goes to stderr and one JSON result is printed to
stdout; the exit code is 0 only when every stage passes.

Success: exit code 0 and the JSON result reports every stage green,
including all behavior suites. Skript parse errors, if any, are
reported mapped back to TypeScript positions via the `.sk.map.json`
source maps (for example `death.sk:2 → examples/death.ts:5:5`) —
fix the TypeScript, not the generated `.sk`.

Useful variations:

- `bin/skript-ts.mjs verify --no-behavior` — load check only
  (faster; does not prove behavior).
- `bin/skript-ts.mjs build --deploy` — transpile and deploy without
  booting the server.

## 5. Engine jar and verification with the engine

Every change is verified with the engine. Step 4 is for changes to what has a
`.sk` form.

```sh
engine/fetch-libs.sh   # download compile-time libs, SHA-512 verified
engine/build.sh        # -> engine/build/skript-ts.jar
bin/skript-ts.mjs verify --engine --json
```

`engine/build.sh` resolves its JDK in order — `$SKRIPT_TS_JDK`,
then `$JAVA_HOME`, then `javac` on `PATH` — and compiles with
`--release 21`, so any JDK 21 or newer (for example JDK 25)
produces a jar with class-file version 21; set
`SKRIPT_TS_JDK=/path/to/jdk` if none of those finds a JDK. `verify --engine`
deploys the IR files plus the jar and renames `Skript.jar` aside,
so the sandbox runs with **no** Skript plugin; a plain `verify`
afterwards restores Skript mode. Never leave both runtimes
installed — every script would run twice.

To install the jar on your own server instead: copy
`engine/build/skript-ts.jar` into that server's `plugins/` folder
and the generated `<name>.ir.json` files into
`plugins/skript-ts/scripts/`.

## 6. Install the skill pack (for agent-driven development)

The skill pack in [`skills/`](../skills/) installs into your
agent's skills directory with the open agent skills CLI:

```sh
npx skills add kurazuuuuuu/skript-ts
```

This works from any directory and needs nothing but Node.js:
the installer discovers the pack in this repository and places
it in the skills directory of the agent you select (for Claude
Code: `~/.claude/skills/skript-ts/`).

From a clone of this repository, the bundled subcommand does
the same job without the extra tool: after `pnpm install`, run
`./bin/skript-ts.mjs skills install` from the repository root.
It copies `skills/skript-ts/` into `~/.claude/skills/` by
default; `--dir <dir>` chooses a different skills directory and
`--json` prints a machine-readable result. Re-running either
route is safe: files that already match are left untouched.
Copying the `skills/skript-ts/` directory into your agent's
skills directory manually works too.

## Template prompt

To hand this entire setup to another AI agent, copy the prompt
below, replace the `<PLACEHOLDER>` values, and paste it into the
agent (Claude Code or similar). The agent is expected to work
through [this document](#agent-setup-guide) on its own and report
back with the result of the first verification.

```text
Set up the skript-ts development environment and run the first
verification, following the repository's own instructions.

Repository: https://github.com/kurazuuuuuu/skript-ts
Start by reading AGENTS.md at the repository root, then follow
docs/agent-setup.md step by step.

My environment:
- Clone the repository into: <CLONE_DIR>
- JDK 21 is at: <JAVA_HOME_OR_PATH_TO_JAVA> (if this is "default",
  just use the java on PATH)
- Sandbox server directory: <SERVER_DIR> (default: server/ inside
  the clone — keep the default unless I say otherwise)
- Paper version: 1.21.11 (fixed for this project; do not upgrade)
- Skript version: 2.17.1 (fixed for this project; do not upgrade)

Rules:
- Follow docs/agent-setup.md exactly. Do not substitute a different
  build or test procedure, and do not point verification at any
  real server — the throwaway sandbox only.
- Work through every step: prerequisites, pnpm install,
  pnpm typecheck, pnpm test, sandbox provisioning (Paper jar,
  Skript jar, EULA), and finally
  `bin/skript-ts.mjs verify --json`.
- If a step fails, diagnose the cause using the Troubleshooting
  section of docs/agent-setup.md before trying variations, and do
  not skip the failing step silently.
- When you are done, report: (1) whether verify exited 0 and all
  behavior suites passed, (2) for any step that failed, the
  failing command, its error output, what you diagnosed as the
  cause, and what you tried, (3) anything in my environment that
  differs from the document's assumptions.
```

## Troubleshooting

| Symptom                                            | Likely cause and fix                                                                                                                                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `java` not found / wrong version during `verify`   | JDK 21 is not the default. Pass `--java /path/to/jdk21/bin/java` or set `SKRIPT_TS_JAVA`.                                                                                                                                                  |
| `javac not found` in `engine/build.sh`             | Set `SKRIPT_TS_JDK=/path/to/jdk21` and re-run.                                                                                                                                                                                             |
| SHA-512 mismatch in `engine/fetch-libs.sh`         | The downloaded jar is corrupt or from a different version. Delete the file in `engine/libs/` and re-run the script.                                                                                                                        |
| Server fails to start / EULA message in the log    | `server/eula.txt` is missing or does not contain `eula=true`. See step 3.                                                                                                                                                                  |
| Address already in use (port 25565)                | Another server (or a leftover sandbox) holds the port. Stop it; if a previous `probe` is still running, `bin/skript-ts.mjs probe stop` shuts it down and verifies no process or `session.lock` remains.                                    |
| Skript reports a parse error for a generated `.sk` | The JSON result maps it back to a TypeScript position. Fix the `.ts` source; never edit generated `.sk` files (they are regenerated). If the construct itself is unsupported, it is outside the subset — see [reference.md](reference.md). |
| A script using engine builtins produces no `.sk`   | Expected: builtin constructs have no `.sk` form. The build writes IR only; run it with `verify --engine`.                                                                                                                                  |
| Both Skript and engine seem to run scripts         | A previous `--engine` run left the sandbox in engine mode (or vice versa). Run a plain `bin/skript-ts.mjs verify` to restore Skript mode, or `verify --engine` for engine mode — each run sets the mode exclusively.                       |
| Behavior tests time out on chat messages           | The sandbox world persists between runs; ambient activity can bury expected messages. Re-run `verify` (it wipes per-player state first) and check the failing suite's expectations before changing code.                                   |
