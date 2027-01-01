# AGENTS.md

Guidance for AI coding agents working in this repository. Read this
file first; it is the entry point. Human readers should start with
[README.md](README.md).

## What this project is

skript-ts lets you write Minecraft (Paper) server scripts and games
in typed TypeScript. It began as Skript in TypeScript instead of
Skript's English-like DSL. A builder API in `src/api.ts` constructs an
AST, and a clean-room engine jar (`engine/`) executes it directly on
Paper, with no Skript plugin. For programs that use only constructs
Skript has, the emitter also produces `.sk` files for Skript 2.17.1.
Whatever has a `.sk` form must pass the same behavior tests in both
runtimes; everything else exists in the engine only.

## Set up before you change anything

Follow [docs/agent-setup.md](docs/agent-setup.md) step by step: it
covers prerequisites (Node + pnpm, JDK 21), the sandbox server the
verification harness boots, the first `verify` run, and
troubleshooting. Do not improvise a different setup — the harness
expects the layout described there.

There is also a copy-paste prompt template in that document
("Template prompt") for handing the whole setup to another agent.

## Working rules

- **Stay inside the supported subset.** The canonical list of
  builders and their semantics is [docs/reference.md](docs/reference.md),
  the index of `docs/reference/`.
  Anything not listed there is unsupported. Adding support for a new
  construct is a library change (API + engine + tests), never a
  script-level shortcut. It gets files of its own in `docs/reference/`
  and `docs/changelog/`.
- **First decide where a feature goes.** What is not a standard feature
  of Skript and not meant to be converted to `.sk` is an addon: kept in
  this repository, but never something the core depends on. Basic
  building blocks stay in the core, and the content of one game in its
  project. See the table in
  [docs/extensions.md](docs/extensions.md#where-a-feature-goes).
- **New features are engine-only.** See
  [below](#new-features-are-engine-only).
- **One TypeScript file per emitted `.sk` file**, same relative path
  and name, so source maps stay meaningful.
- **Statement bodies are arrays.** Event builders, command bodies,
  loop bodies and `if` branches all take arrays of statements.
  Passing a bare statement is the most common generator mistake.
- **Compose message text with `fmt()`** and expression parts; let the
  emitter handle Skript string escaping (quotes and percent signs
  are doubled for you).
- **Use `victim()` in death events**, not `player()` — Skript has no
  player in an `on death` event and rejects it at load time.
- **Variables are dynamic by design** (Skript compatibility). The
  writing side is typed; values read back from the variable store
  are intentionally loose-typed. Do not "fix" this.
- **Never point verification at a real server.** The CLI boots the
  throwaway sandbox in `server/` only.
- A skill pack for developing with skript-ts lives in
  [`skills/`](skills/) (writing guide, semantics summary,
  verification procedure).

## New features are engine-only

The owner decided on 2027-01-01 to keep the `.sk` output as it is and to
build new features for the engine only.

- **Mark it.** A new node kind is `"engine-only"` in its `emit.ts`; a
  builtin has no `sk` function. An engine-only option of an existing
  construct gets a node kind of its own, like `surfaceYNoLeaves`; one that
  filters an event is listed in `ENGINE_ONLY_FILTER_SLOTS`. Then the build
  writes no `.sk` for the script, and `emit()` throws. The reference and
  the doc comment say "engine-only".
- **Test it on the engine.** It needs a golden test of its IR and a
  behavior suite under `verify --engine`, but no `.sk` fixture and no run
  under Skript. Only a builder that is made entirely of constructs with a
  `.sk` form has that form itself: test it in both runtimes.
- **The `.sk` output is fixed.** `tests/fixtures/sk-output.json` lists the
  constructs that have a `.sk` form, and a test fails when one is added or
  lost. Change the list only when the owner has agreed to it. The test does
  not see a new option or event filter of a construct on the list: those are
  yours to mark.
- **Bugs are still fixed in both runtimes** for everything on that list.

## Contributing

### Development flow and gates

Every change must pass, in order:

1. `pnpm check` — format + lint + types (Vite+ `vp check`). This is
   the exact command CI's Check job runs; a tree that fails it
   is red on GitHub no matter how green the local gates below look.
2. `pnpm typecheck` — the type checker is the first guardrail.
3. `pnpm test` — golden tests compare the constructs and sample
   programs against the expected output in `tests/fixtures/`: the
   `.sk` text, or the IR of engine-only ones.
4. `bin/skript-ts.mjs verify --engine` — boots a real Paper server
   with the engine and runs the mineflayer behavior suites in
   `examples/behavior/`. A change to what has a `.sk` form also needs
   `bin/skript-ts.mjs verify`, which checks that the emitted scripts
   load under Skript 2.17.1 with no errors and runs the suites there.
   `main` is known good, so the suites your change can affect are
   enough: `--suites kit,gui` runs only those, and the hook below
   picks them for you.

Load checks only prove a script parses; behavior tests are what
catch semantic bugs. A change that is green on 1–3 but untested on
a real server is not done.

### The pre-push hook

Install it once per clone; it covers the linked worktrees, too:

```sh
git fetch origin main && git show origin/main:.githooks/install.sh | bash
```

Never set `core.hooksPath` to `.githooks`, and unset it where it is
set (`git config --unset core.hooksPath`): with it, checking out
someone's branch runs the hooks that branch brings. The installed hook
always runs the scripts of `origin/main`.

Pushing a branch then runs these gates and the AI review here, on the
commit merged into `main`, and records the pass on GitHub; CI and the
AI review accept that record and do not run again, unless `main` has
moved in between. Only the repository owner's records count. The tests
of `tools/ai-review` run on GitHub in any case. Notes for agents:

- `verify` runs only the suites the change can affect, chosen by
  `.github/scripts/verify-plan.ts`, which logs why. The hook runs up
  to ten of them itself, counting both modes together (five suites in
  both modes are ten); a longer plan it leaves to CI, and says so.
  Run the push in the background.
- A suite belongs to the sample of its name. When it drives others, also
  besides that one, it names them in a line `// samples: a, b` (`none`
  for a suite without a sample). A unit test asks for the line only when
  there is no sample of its name, so check this yourself.
- Two things need an entry in `.github/scripts/verify-affected.ts`, and a
  unit test says so: a sample that no suite drives, and a file outside
  `examples/behavior/` that a suite imports and no rule there covers.
- Write the pull request body to a file first and push with
  `PR_BODY_FILE=<file> git push`; without a body the AI review is
  left to GitHub. Later pushes read the open pull request. For a new
  one, give its title as `PR_TITLE` unless it is the subject of the
  last commit: GitHub judges again when the title or the body differs
  from what was judged here, or when there was a Major or Minor.
- `git push --no-verify` skips the hook, for work in progress. CI
  then runs everything as usual. Never set the `local/*` statuses by
  hand.

### Pull requests and AI review

Pull requests auto-merge once the gates and the AI review
(`tools/ai-review`) pass; only changes to CI, the hook, the review
harness, `AGENTS.md` and `CLAUDE.md` wait for a human.

The title is `type(scope): 日本語の説明` and becomes the subject of the
squash commit on `main`. `type` is one of feat, fix, docs, test,
refactor, ci, build, chore; `scope` is a short lowercase area such as
cli, engine, items or verify.

The review cannot read your conversation, so the PR body has exactly
these sections: `## 概要` (remarks go here too), `## 合意したこと`
(quote the owner or link the thread for each item) and
`## 確認したこと` (commands you ran and their results, including
`verify` for emitter or engine changes). Run the same review locally
before opening the PR — see
[tools/ai-review/README.md](tools/ai-review/README.md).

### Clean-room principle

Skript and several addons are GPL. This project reimplements
behavior **from specifications and observed behavior only** — never
copy code from Skript or from an addon. Before porting any addon
feature, check its license in
[docs/addon-inventory.md](docs/addon-inventory.md); addons without a
license file are never ported. The engine jar contains no Skript
code, only the behavior contract that the behavior tests pin down.

### Semantics are probed, never guessed

Skript semantics are full of surprises (case-insensitive text
equality, an unset variable not equalling anything — not even
another unset variable, `mod()` being a function rather than an
operator, and so on). When you need a semantic fact that
[docs/reference.md](docs/reference.md) does not state, determine it
empirically: write a small probe script, run it against the real
Skript on the sandbox server (the resident `probe` commands exist
for exactly this), and record the result in the reference. Do not
encode a guessed behavior into the API, the emitter, or the engine.
For an engine-only feature there is no Skript to ask: measure what
Paper does on the sandbox server instead.

### Versioning and license

- Versions use the date format `vYYYY.MM.DD` (for example
  `v2026.11.11`); the same value goes into `package.json`'s
  `version` field without the leading `v`.
- The project is MIT licensed — see [LICENSE](LICENSE).
  Contributions are accepted under the same license.
