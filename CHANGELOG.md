# Changelog

## Unreleased

### Added: world migrations (engine-only)

Describe a world in TypeScript with `defineWorld`, and let `skript-ts world make` / `up` / `status` apply only what changed since the last Ver. See [the reference](docs/reference.md#world-migrations-a-world-as-code-engine-only).

### Added: sound options, instruments and songs

`playSound` takes a volume, a pitch, a category and the players who hear it; `stopSound` and `stopAllSounds` are new. `noteBlock` and `sampler` play notes by name, and `defineSong` plays whole songs written in Tone.js-style notation. See "Sound and music" in [docs/reference.md](docs/reference.md#sound-and-music). `playSound(name, at)` emits the same `.sk` and IR as before.

The engine jar changed to match what Skript does with `playSound(name, at)`: a sound at an entity or player now follows it instead of staying where it started, and a name outside the sound registry is sent to the client (for resource packs) instead of being dropped.

### Changed: sandbox server memory limits

`verify` and the probe host now boot the sandbox server with capped JVM memory settings: the default max heap is 512m (was `-Xmx1G`), with SerialGC and explicit caps on metaspace, the code cache, direct memory, the young generation and thread stacks. Together with the low-memory server settings `verify-sandbox.sh` provisions (view/simulation distance 4/3, no nether/end worlds, no bundled spark profiler), the whole server process stays below 1 GiB, so several development sandboxes can run side by side.

Set `SKRIPT_TS_SERVER_HEAP=1G` (and append anything else with `SKRIPT_TS_SERVER_JVM_ARGS`) for a non-flat world or a server with many plugins, where 512m may not hold. A sandbox provisioned before these server settings existed keeps the old settings — and can exceed 1 GiB by a little — until they are reapplied by re-running `.github/scripts/verify-sandbox.sh` or following the setup guide; the JVM caps apply either way.

### Changed: TypeScript 7

skript-ts now bundles TypeScript 7.0.2 (previously 5.9.3). The CLI checks your project with its bundled copy and your own `tsconfig.json`, so a project that passed before can now fail its typecheck.

#### What to change in your `tsconfig.json`

All options below go under `compilerOptions`.

| If you have                                                           | You get                                                                       | Do this                                                                                     |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `"moduleResolution": "node"` or `"node10"`                            | TS5108                                                                        | Use `"module": "esnext"` with `"moduleResolution": "bundler"`, or set both to `"nodenext"`. |
| `"baseUrl"`                                                           | TS5102                                                                        | Remove it. See the note on `paths` below.                                                   |
| `"target": "es5"`                                                     | TS5108                                                                        | Use `"target": "es2022"`.                                                                   |
| `"esModuleInterop": false` or `"allowSyntheticDefaultImports": false` | TS5108                                                                        | Remove the option.                                                                          |
| `"alwaysStrict": false`                                               | TS5108                                                                        | Remove the option.                                                                          |
| `"downlevelIteration"`                                                | TS5102                                                                        | Remove the option.                                                                          |
| No `"strict"`                                                         | Errors such as TS7006 (implicit `any`), because `strict` is now on by default | Fix the errors, or set `"strict": false` to keep the old behavior.                          |
| No `"types"`, and code that uses Node.js globals or `node:` imports   | TS2591 (for example, `Cannot find name 'process'`)                            | Set `"types": ["node"]`, with `@types/node` installed.                                      |

#### Replacing `baseUrl`

- If you import from the project root (for example, `import { x } from "lib/x"`), add `"paths": { "*": ["./*"] }`.
- If you already use `paths`, rewrite each target relative to `tsconfig.json`, starting with `./`. With `"baseUrl": "."`, `"@/*": ["lib/*"]` becomes `"@/*": ["./lib/*"]`.

### Added: `skript-ts preview`

`skript-ts preview <script.ts|dir>` draws the blocks a script places as a PNG, and with `--html` as an interactive page, without starting a server. See [docs/preview.md](docs/preview.md).
