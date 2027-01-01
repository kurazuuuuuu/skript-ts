# skript-ts

Write [Skript](https://github.com/SkriptLang/Skript) scripts for Minecraft
(Paper) servers in **typed TypeScript**, and transpile them to `.sk` files.

Skript's English-like DSL has very little training data available to AI
coding agents, so agents write it poorly. TypeScript is the opposite: agents
know it well, and the type checker acts as a mechanical guardrail — a
malformed program fails `tsc` before it ever reaches a server. skript-ts is
a builder-style API that constructs an AST in TypeScript and emits Skript
source from it.

日本語版: [README.ja.md](README.ja.md)

## Status

Current release: `v2026.11.11`. Versioning uses the date format
`vYYYY.MM.DD`.

skript-ts has two runtimes for the same TypeScript programs: a
transpiler that emits `.sk` files for Skript 2.17.1 on Paper 1.21.11,
and a clean-room **engine jar** that executes the same subset directly
on Paper with no Skript plugin involved (see
[docs/engine.md](docs/engine.md)). Both runtimes are held to the same
behavior tests.

**Supported versions (feedback A5):** development and the full
behavior suite target **Paper 1.21.11** with **Skript 2.17.1** —
that pair is the verified, guaranteed combination. The engine
compiles against the Paper 1.21 API line. A user's server has
been observed running these scripts on a much newer Paper API
build (26.3.build.249) without issues, but that is an
observation, not a guarantee: other Paper/Skript versions are
unverified.

## Features

- **Typed builder API** — scripts are ordinary TypeScript; `tsc`
  rejects malformed programs before they ever reach a server.
- **Two runtimes, one program** — transpile to `.sk` for the original
  Skript plugin, or run the same program on the standalone engine jar.
- **Core language** — comparisons, logic and arithmetic, list
  variables, loops / `while` / `wait`, and custom functions, with
  semantics probed against the real Skript 2.17.1 (never guessed).
- **Gameplay surface** — events with literal type filters, items /
  inventories / chest GUIs (including inventory drags, slot
  add/remove and enchantments), world operations and periodical
  triggers, player state and effects, typed command definitions,
  titles / action bars / boss bars, and timespans as values.
- **Engine builtins** — major addon features reimplemented natively
  inside the engine: a WebSocket client and world borders (MundoSK),
  named timers (SharpSK), SQL data sources (skript-db), a sandboxed
  text-file core (skUtilities), PlaceholderAPI bridging (Ersatz),
  plus HTTP requests and `env()` — a skript-ts original extension.
- **Verified against the real thing** — golden tests for the emitted
  `.sk`, and mineflayer behavior tests that boot a real Paper server
  in both modes. Skript parse errors are reported mapped back to
  TypeScript positions via source maps.
- **Hot reload for engine mode** — `watch` redeploys on every save
  and the engine reloads the program without a server restart.

## Quick start

```ts
import {
  script,
  onJoin,
  onFirstJoin,
  broadcast,
  send,
  give,
  set,
  player,
  fmt,
  variable,
  bool,
  emit,
} from "skript-ts";

const prog = script(
  onFirstJoin([
    broadcast(fmt("Welcome, ", player(), "!")),
    give(player(), "wooden sword", 1),
    set(variable("welcomed", player()), bool(true)),
  ]),
  onJoin([send(player(), fmt("Welcome back, ", player()))]),
);

console.log(emit(prog));
```

Output:

```skript
on first join:
    broadcast "Welcome, %player%!"
    give 1 wooden sword to player
    set {welcomed::%player%} to true

on join:
    send "Welcome back, %player%" to player
```

### Starting your own project

```sh
git clone https://github.com/kurazuuuuuu/skript-ts        # if skript-ts is not beside the new project yet
pnpm --dir skript-ts install && pnpm --dir skript-ts build
node skript-ts/bin/skript-ts.mjs init my-server-scripts
cd my-server-scripts
pnpm install                            # or: npm install
pnpm run build                          # emits build/hello.sk
```

`init` scaffolds a minimal project (`package.json` with build/watch
scripts, `tsconfig.json`, one short sample script, `.gitignore`)
without asking any questions and without overwriting files that
already exist. The package is not on npm yet, so the scaffold depends
on a sibling checkout of this repository (`file:../skript-ts`; clone it
beside the project and build it once — see the init output). Its
`watch` script deploys into a server that is already running in
`./server` with the engine jar placed (provision one there first);
`build` needs no server. Behavior tests (`verify`) additionally need
the optional `mineflayer` peer dependency (`pnpm add -D mineflayer`);
production installs skip it. With pnpm 11 or newer, installing
skript-ts into a project stops with `ERR_PNPM_IGNORED_BUILDS` until
dependency build scripts are approved — run `pnpm approve-builds`
and approve `esbuild` (which tsx uses), or allow it beforehand in
the project's `pnpm-workspace.yaml` (`allowBuilds: { esbuild: true }`).

Sample programs live in [`examples/`](examples/): 28 programs covering
the welcome flow, kit / spawn / custom commands, a chat-log relay, a
death counter, the core language (`logic.ts`, `lists.ts`,
`functions.ts`), gameplay events and filters (`gameplay.ts`,
`events2.ts`, `events3.ts`), text operations (`text.ts`), items and
GUIs (`gui.ts`, `gui2.ts`, plus the engine-only cursor sample
`gui2cursor.ts`), world operations (`world.ts`), player state
(`state.ts`), display effects and boss bars (`display.ts`,
`bossbar.ts`), timespans (`timespan.ts`), HTTP requests and `env()`
(`http.ts`, `env.ts`), and one sample per engine builtin
(`mundosk.ts`, `sharpsk.ts`, `skriptdb.ts`, `skutil.ts`, `ersatz.ts`).
They double as golden-test fixtures, and the 29 behavior suites in
[`examples/behavior/`](examples/behavior/) run them against a real
server in both modes.

## Documentation

- [Supported subset (SPEC)](docs/reference.md) — every builder, the
  `.sk` form it emits, and its verified semantics. Anything not listed
  there is outside the supported subset.
- [Extensions](docs/extensions.md) — add statements, expressions,
  conditions and events from outside the library with
  `defineExtension()`.
- [Using npm libraries at build time](docs/libraries.md) — recipes that
  use npm libraries while building (data files, structures, generated
  shapes, music), and which packages to avoid.
- [Capability manifest](docs/capabilities.md) — the
  `skript-ts.capabilities.json` that `build` writes: commands,
  permissions, outbound URLs, env, databases and extensions per
  script.
- [World migrations](docs/reference/world-migrations.md)
  — describe a world in TypeScript and apply only what changed, with
  `skript-ts world make` / `up` / `status`.
- [Engine jar and engine builtins](docs/engine.md) — the clean-room
  engine, how to build and verify it, and the addon features
  reimplemented inside it.
- [Verification and the build / verify CLI](docs/verification.md) —
  the two verification stages, the `build` / `verify` / `probe` /
  `watch` commands, and the behavior tests.
- [Preview](docs/preview.md) — `skript-ts preview` draws the blocks a
  script places as an image or an interactive page, without a server.
- [Agent setup guide](docs/agent-setup.md) — step-by-step setup
  for AI coding agents, including a copy-paste prompt template
  that hands the whole setup to an agent. Agents should also
  read [AGENTS.md](AGENTS.md) first.
- [Skill pack](skills/) — a SKILL.md-based pack that teaches an
  agent how to write skript-ts (writing guide, semantics summary,
  verification procedure).
- [Addon inventory](docs/addon-inventory.md) (Japanese) — the
  pre-port license check and behavior notes for each addon considered
  for the engine.
- [Security policy](SECURITY.md) — how to report a vulnerability
  privately, and how to verify a release's build provenance
  attestation.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
```

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 kurazuuuuuu.
