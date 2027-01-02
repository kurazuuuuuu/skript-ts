# skript-ts

Write server scripts and games for Minecraft (Paper) in **typed TypeScript**.

skript-ts began as a way to write
[Skript](https://github.com/SkriptLang/Skript) in TypeScript, and it still
turns programs into `.sk` files. It now also has an engine of its own, a Paper
plugin that runs the same programs without the Skript plugin and can do more:
NPCs, bosses, areas, particles, world migrations. skript-ts is an independent
project and not part of SkriptLang.

| Your server                                      | What you use                                                                        |
| ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| has the Skript plugin, and you want `.sk` files  | the [`.sk` output](#sk-files-for-skript), which covers a fixed part of the features |
| is yours to set up, for a game or your own rules | the [engine](#the-engine), which has every feature; the Skript plugin is not needed |

Skript's English-like DSL has very little training data available to AI
coding agents, so agents write it poorly. TypeScript is the opposite: agents
know it well, and the type checker acts as a mechanical guardrail — a
malformed program fails `tsc` before it ever reaches a server. skript-ts is
a builder-style API that constructs an AST in TypeScript; the build turns it
into the engine's JSON format and, where possible, into Skript source.

日本語版: [README.ja.md](README.ja.md)

## Status

Current release: `v2026.11.11`. Versioning uses the date format
`vYYYY.MM.DD`.

### The engine

`skript-ts.jar` is a Paper plugin that runs the programs directly. It is a
clean-room implementation: it contains no Skript code. New features are
added to the engine only. See [docs/engine.md](docs/engine.md).

### `.sk` files for Skript

The build also writes a `.sk` file for every script that uses only
constructs with a Skript form. Which constructs those are is
[fixed](docs/reference.md#the-sk-output): they stay, and bugs in them are
fixed in both runtimes, but new features do not get a `.sk` form. A script
that uses an engine-only feature gets no `.sk` file, and `emit()` throws on
it. The reference marks these features as _engine-only_. All
[addons](docs/reference/addons.md) except quests are engine-only, too.

### Tested versions

| What                     | Version                    |
| ------------------------ | -------------------------- |
| Paper                    | 1.21.11 (build 132)        |
| Java                     | 21                         |
| Skript, for `.sk` output | 2.17.1                     |
| Paper API of the engine  | 1.21.11 (compiled against) |

CI and the behavior tests run on these versions and on no others. The
scripts have been seen working on a server with Paper 26.3, but no test
covers Paper 26 yet.

<!-- coverage:start -->

## Skript coverage

Standard Skript 2.17.1 syntax (Paper 1.21.11), counted 2027-01-01 — verified 170, executed 104, emitted 1, partial 17, missing 917, out of 1209. Writable (verified+executed+emitted): 22.7%; verified: 14.1%. New features are added to the engine only; covering every Skript syntax in .sk is not a goal — this table only records what can and cannot be written today. Details: [docs/coverage.md](docs/coverage.md).
<!-- coverage:end -->

## Features

- **Typed builder API** — scripts are ordinary TypeScript; `tsc`
  rejects malformed programs before they ever reach a server.
- **An engine of its own** — programs run on the engine jar, without the
  Skript plugin. Those that use only the constructs Skript has can be
  transpiled to `.sk` as well.
- **Core language** — comparisons, logic and arithmetic, list
  variables, loops / `while` / `wait`, and custom functions, with
  semantics probed against the real Skript 2.17.1 (never guessed).
- **Gameplay surface** — events with literal type filters, items /
  inventories / chest GUIs (including inventory drags, slot
  add/remove and enchantments), world operations, world borders
  and periodical triggers, player state and effects, typed command definitions,
  titles / action bars / boss bars, and timespans as values.
- **Engine builtins** — major addon features reimplemented natively
  inside the engine: a WebSocket client (MundoSK),
  named timers (SharpSK), SQL data sources (skript-db), a sandboxed
  text-file core (skUtilities), PlaceholderAPI bridging (Ersatz),
  plus HTTP requests and `env()` — a skript-ts original extension.
- **Verified against the real thing** — mineflayer behavior tests boot a
  real Paper server with the engine, and with Skript for what has a `.sk`
  form; golden tests fix the emitted `.sk`. Skript parse errors are
  reported mapped back to TypeScript positions via source maps.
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

`emit()` returns the `.sk` text:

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

Sample programs live in [`examples/`](examples/), from a welcome message
(`welcome.ts`) to a small story with an NPC, a quest and a boss
(`adventure.ts`). They double as test fixtures: the suites in
[`examples/behavior/`](examples/behavior/) play them on a real server.

## Documentation

- [Reference (SPEC)](docs/reference.md) — every builder, the
  `.sk` form it emits if it has one, and its verified semantics. Anything
  not listed there is not supported.
- [Extensions](docs/extensions.md) — what belongs in the core, in an addon
  and in a game, and how to add statements, expressions, conditions and
  events of your own with `defineExtension()`.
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

MIT — see [LICENSE](LICENSE). Copyright (c) 2026-2027 kurazuuuuuu.
