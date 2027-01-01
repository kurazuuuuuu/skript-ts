#!/usr/bin/env node
/**
 * skript-ts CLI.
 *
 *   skript-ts build  [--src <dir>] [--out <dir>] [--deploy] [--engine] [--engine-jar <path>]
 *                    [--server-dir <dir>] [--json]
 *   skript-ts verify [--src <dir>] [--out <dir>] [--server-dir <dir>] [--java <path>]
 *                    [--engine] [--engine-jar <path>] [--suites <a,b,...>] [--no-behavior] [--no-fresh]
 *                    [--fast] [--container | --no-container] [--json]
 *   skript-ts probe start  [--server-dir <dir>] [--java <path>] [--json]
 *   skript-ts probe run <probe-dir> [--commands <file>] [--out <file>]
 *                    [--pace-ms <n>] [--settle-ms <n>] [--server-dir <dir>] [--json]
 *   skript-ts probe stop   [--server-dir <dir>] [--json]
 *   skript-ts probe status [--server-dir <dir>] [--json]
 *   skript-ts watch --server-dir <dir> [--src <dir>] [--out <dir>] [--yes] [--debounce-ms <n>]
 *                    [--engine-jar <path>] [--no-engine-jar] [--json]
 *   skript-ts preview <script.ts|dir> [--at x,y,z] [--view <name>] [--html <file>] ...
 *   skript-ts skills install [--dir <dir>] [--json]
 *   skript-ts init [folder] [--json]
 *   skript-ts quantize <png-file> [--colors N] [--size WxH] [--id <resource-id>]
 *   skript-ts world make|up|status|baseline ...  (see cli/world.ts)
 *
 * build:  typecheck -> transpile -> deploy (with --deploy)
 * verify: typecheck -> transpile -> deploy -> server start -> script load
 *         check -> behavior tests -> stop.
 *         Runs against the throwaway sandbox server in --server-dir only.
 *         Default mode loads the emitted .sk files with the real Skript
 *         plugin; --engine instead deploys the IR files plus the
 *         skript-ts.jar engine and disables Skript.jar, so the same
 *         programs run with no Skript plugin present. The load check is
 *         `skript reload all` in Skript mode and `skript-ts reload`
 *         (engine summary line) in engine mode.
 *         --suites runs only the named behavior suites ("" runs none:
 *         a load check); the default is all of them.
 *         --container does all of this in a container of its own
 *         (cli/container.ts), so that runs can overlap.
 * probe:  boots the sandbox once and keeps it running (a detached host
 *         process owns it, state in <server-dir>/.probe). Each
 *         `probe run` swaps the .sk files in the Skript scripts folder
 *         and reloads instead of rebooting, for fast semantics probes.
 *         `probe stop` stops the server and verifies that no process
 *         or session.lock is left behind.
 * watch:  a dev loop for engine mode against an already-running
 *         server — save -> typecheck -> transpile -> deploy IR ->
 *         the engine reloads via marker files. Watch never starts
 *         or stops the server; it only deploys into it.
 * --engine-jar <path>: use this engine jar instead of the default
 *         resolution (project's engine/build/skript-ts.jar, then
 *         the jar inside the skript-ts package itself). Watch's
 *         --no-engine-jar skips jar placement entirely, for servers
 *         whose plugin set is managed outside the CLI.
 * skills: installs the bundled agent skill pack (the skills/skript-ts
 *         directory of this package) into an agent's skills
 *         directory — ~/.claude/skills by default, --dir to choose
 *         another. Changed files are refreshed, identical files are
 *         left alone and unrelated files are never touched, so
 *         re-running install is safe.
 * preview: draws the blocks a script places as a PNG (and an
 *         interactive page) without a server; see docs/preview.md.
 *
 * With --json, progress is written to stderr and a single JSON result
 * object is printed to stdout. Exit code is 0 on success, 1 on failure.
 */
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BehaviorTest } from "./behavior.js";
import { namedBehaviorSuites, selectBehaviorSuites } from "./cli/behavior-select.js";
import { containerByDefault, verifyInContainer } from "./cli/container.js";
import { engineFailures, installEngine, uninstallEngine } from "./cli/engine.js";
import { readProbeState, runProbeRound, startProbeServer, stopProbeServer } from "./cli/probe.js";
import { scaffoldProject } from "./cli/init.js";
import { spawnSync } from "node:child_process";
import { installSkillPack } from "./cli/skills.js";
import { tsxLoaderUrl } from "./cli/toolchain.js";
import { runWatch } from "./cli/watch.js";
import { WORLD_USAGE, runWorldCommand } from "./cli/world.js";
import { createProgress, type ProgressReporter, type StageHandle } from "./cli/progress.js";
import {
  buildProject,
  deployEngineScripts,
  deployPacks,
  deployScripts,
  runTypecheck,
  type BuildResult,
} from "./cli/project.js";
import { formatQuantizedTexture, quantizePng } from "./quantize.js";
import { SandboxServer } from "./cli/server.js";
import { fixWorld, resetWorld } from "./cli/test-world.js";
import { SkriptLogParser, mapError, type MappedError } from "./cli/skript-log.js";

interface CliOptions {
  command: "build" | "verify" | "probe" | "watch" | "skills" | "quantize" | "init";
  srcDir: string;
  outDir: string;
  serverDir: string;
  // True only when --server-dir was passed explicitly (watch
  // requires it: it deploys into a live server).
  serverDirExplicit: boolean;
  java: string | null;
  json: boolean;
  deploy: boolean;
  engine: boolean;
  /** Explicit engine jar path (--engine-jar); null = default resolution. */
  engineJar: string | null;
  behavior: boolean;
  fresh: boolean;
  fast: boolean;
  /** Behavior suites to run (--suites): "all", or names separated by commas. */
  suites: string;
  /** Verify in a container; null = not said, SKRIPT_TS_CONTAINER decides. */
  container: boolean | null;
  // watch only
  yes: boolean;
  debounceMs: number;
  /** Watch only: do not place the engine jar at all (--no-engine-jar). */
  noEngineJar: boolean;
  probeAction: "start" | "run" | "stop" | "status";
  probeDir: string | null;
  commandsFile: string | null;
  probeOutFile: string | null;
  paceMs: number;
  settleMs: number;
  // skills only
  skillsAction: "install";
  skillsDir: string;
  // init only
  initDir: string | null;
  // quantize only
  quantizeFile: string | null;
  quantizeColors: number;
  quantizeSize: readonly [number, number] | null;
  quantizeId: string | null;
}

interface StageResult {
  name: string;
  status: "passed" | "failed" | "skipped";
  durationMs: number;
  note?: string;
  errors?: string[];
}

interface BehaviorResult {
  name: string;
  status: "passed" | "failed";
  durationMs: number;
  error?: string;
}

interface RunResult {
  command: string;
  mode: "skript" | "engine";
  ok: boolean;
  durationMs: number;
  stages: StageResult[];
  skriptErrors: MappedError[];
  behavior: BehaviorResult[];
  /** Build warnings (unknown item/block names); never affect `ok`. */
  warnings: string[];
}

const USAGE = `usage:
  skript-ts build  [--src <dir>] [--out <dir>] [--deploy] [--engine] [--engine-jar <path>]
                   [--server-dir <dir>] [--json]
  skript-ts verify [--src <dir>] [--out <dir>] [--server-dir <dir>] [--java <path>]
                   [--engine] [--engine-jar <path>] [--suites <a,b,...>] [--no-behavior] [--no-fresh]
                   [--fast] [--container | --no-container] [--json]
  skript-ts probe start  [--server-dir <dir>] [--java <path>] [--json]
  skript-ts probe run <probe-dir> [--commands <file>] [--out <file>] [--pace-ms <n>] [--settle-ms <n>]
                   [--server-dir <dir>] [--json]
  skript-ts probe stop   [--server-dir <dir>] [--json]
  skript-ts probe status [--server-dir <dir>] [--json]
  skript-ts watch --server-dir <dir> [--src <dir>] [--out <dir>] [--yes] [--debounce-ms <n>]
                   [--engine-jar <path>] [--no-engine-jar] [--json]
  skript-ts preview <script.ts|dir> [options]   (preview --help lists them)
  skript-ts skills install [--dir <dir>] [--json]
  skript-ts init [folder] [--json]
  skript-ts quantize <png-file> [--colors N] [--size WxH] [--id <resource-id>]
${WORLD_USAGE}`;

function parseNonNegativeNumber(flag: string, raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`invalid number for ${flag}: ${raw}`);
  return n;
}

function parseProbeArgs(rest: string[], opts: CliOptions): void {
  const [action, ...args] = rest;
  if (action !== "start" && action !== "run" && action !== "stop" && action !== "status") {
    throw new Error(`unknown probe action: ${action ?? "(none)"}\n${USAGE}`);
  }
  opts.probeAction = action;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    const value = (): string => {
      const v = args[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${USAGE}`);
      return v;
    };
    switch (arg) {
      case "--server-dir":
        opts.serverDir = value();
        break;
      case "--java":
        opts.java = value();
        break;
      case "--commands":
        opts.commandsFile = value();
        break;
      case "--out":
        opts.probeOutFile = value();
        break;
      case "--pace-ms":
        opts.paceMs = parseNonNegativeNumber(arg, value());
        break;
      case "--settle-ms":
        opts.settleMs = parseNonNegativeNumber(arg, value());
        break;
      case "--json":
        opts.json = true;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        if (!arg.startsWith("--") && opts.probeAction === "run" && opts.probeDir === null) {
          opts.probeDir = arg;
          break;
        }
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
  if (opts.probeAction === "run" && opts.probeDir === null) {
    throw new Error(`probe run requires a probe directory\n${USAGE}`);
  }
}

function parseWatchArgs(rest: string[], opts: CliOptions): void {
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    const value = (): string => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${USAGE}`);
      return v;
    };
    switch (arg) {
      case "--src":
        opts.srcDir = value();
        break;
      case "--out":
        opts.outDir = value();
        break;
      case "--server-dir":
        opts.serverDir = value();
        opts.serverDirExplicit = true;
        break;
      case "--engine-jar":
        opts.engineJar = value();
        break;
      case "--no-engine-jar":
        opts.noEngineJar = true;
        break;
      case "--json":
        opts.json = true;
        break;
      case "--yes":
        opts.yes = true;
        break;
      case "--debounce-ms":
        opts.debounceMs = parseNonNegativeNumber(arg, value());
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
}

function parseSkillsArgs(rest: string[], opts: CliOptions): void {
  const [action, ...args] = rest;
  if (action !== "install") {
    throw new Error(`unknown skills action: ${action ?? "(none)"}\n${USAGE}`);
  }
  opts.skillsAction = action;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    const value = (): string => {
      const v = args[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${USAGE}`);
      return v;
    };
    switch (arg) {
      case "--dir":
        opts.skillsDir = value();
        break;
      case "--json":
        opts.json = true;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
}

function parseInitArgs(rest: string[], opts: CliOptions): void {
  for (const arg of rest) {
    switch (arg) {
      case "--json":
        opts.json = true;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        if (!arg.startsWith("--") && opts.initDir === null) {
          opts.initDir = arg;
          break;
        }
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
}

function parseQuantizeSize(raw: string): readonly [number, number] {
  const m = /^(\d+)x(\d+)$/.exec(raw);
  if (m === null)
    throw new Error(`invalid --size value: ${raw} (expected WxH, e.g. 16x16)\n${USAGE}`);
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (w < 1 || w > 256 || h < 1 || h > 256) {
    throw new Error(
      `invalid --size value: ${raw} (each side must be 1..256, the texture size limit)`,
    );
  }
  return [w, h];
}

function parseQuantizeArgs(rest: string[], opts: CliOptions): void {
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    const value = (): string => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${USAGE}`);
      return v;
    };
    switch (arg) {
      case "--colors": {
        const raw = value();
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 1) throw new Error(`invalid number for --colors: ${raw}`);
        opts.quantizeColors = n;
        break;
      }
      case "--size":
        opts.quantizeSize = parseQuantizeSize(value());
        break;
      case "--id":
        opts.quantizeId = value();
        break;
      case "--json":
        opts.json = true;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        if (!arg.startsWith("--") && opts.quantizeFile === null) {
          opts.quantizeFile = arg;
          break;
        }
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
  if (opts.quantizeFile === null) {
    throw new Error(`quantize requires a PNG file\n${USAGE}`);
  }
}

function parseArgs(argv: string[]): CliOptions {
  const [command, ...rest] = argv;
  if (
    command !== "build" &&
    command !== "verify" &&
    command !== "probe" &&
    command !== "watch" &&
    command !== "skills" &&
    command !== "quantize" &&
    command !== "init"
  ) {
    throw new Error(`unknown command: ${command ?? "(none)"}\n${USAGE}`);
  }
  const opts: CliOptions = {
    command,
    srcDir: "examples",
    outDir: "build",
    serverDir: "server",
    serverDirExplicit: false,
    java: null,
    json: false,
    deploy: false,
    engine: false,
    engineJar: null,
    behavior: true,
    fresh: true,
    fast: false,
    suites: "all",
    container: null,
    yes: false,
    debounceMs: 400,
    noEngineJar: false,
    probeAction: "status",
    probeDir: null,
    commandsFile: null,
    probeOutFile: null,
    paceMs: 1000,
    settleMs: 3000,
    skillsAction: "install",
    skillsDir: join(homedir(), ".claude", "skills"),
    initDir: null,
    quantizeFile: null,
    quantizeColors: 16,
    quantizeSize: null,
    quantizeId: null,
  };
  if (command === "quantize") {
    parseQuantizeArgs(rest, opts);
    return opts;
  }
  if (command === "probe") {
    parseProbeArgs(rest, opts);
    return opts;
  }
  if (command === "watch") {
    parseWatchArgs(rest, opts);
    return opts;
  }
  if (command === "skills") {
    parseSkillsArgs(rest, opts);
    return opts;
  }
  if (command === "init") {
    parseInitArgs(rest, opts);
    return opts;
  }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    const value = (): string => {
      const v = rest[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}\n${USAGE}`);
      return v;
    };
    switch (arg) {
      case "--src":
        opts.srcDir = value();
        break;
      case "--out":
        opts.outDir = value();
        break;
      case "--server-dir":
        opts.serverDir = value();
        opts.serverDirExplicit = true;
        break;
      case "--java":
        opts.java = value();
        break;
      case "--json":
        opts.json = true;
        break;
      case "--deploy":
        opts.deploy = true;
        break;
      case "--engine":
        opts.engine = true;
        break;
      case "--engine-jar":
        opts.engineJar = value();
        break;
      case "--no-behavior":
        opts.behavior = false;
        break;
      case "--no-fresh":
        opts.fresh = false;
        break;
      case "--fast":
        opts.fast = true;
        break;
      case "--suites":
        opts.suites = value();
        break;
      case "--container":
        opts.container = true;
        break;
      case "--no-container":
        opts.container = false;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        throw new Error(`unknown option: ${arg}\n${USAGE}`);
    }
  }
  return opts;
}

function resolveJava(opts: CliOptions): string {
  if (opts.java !== null) return opts.java;
  const env = process.env["SKRIPT_TS_JAVA"];
  if (env !== undefined && env !== "") return env;
  const bundled = join(homedir(), "workspace", "tools", "jdk-21.0.13+9", "bin", "java");
  return existsSync(bundled) ? bundled : "java";
}

function readServerPort(serverDir: string): number {
  try {
    const text = readFileSync(join(serverDir, "server.properties"), "utf8");
    const m = /^server-port=(\d+)$/m.exec(text);
    if (m !== null) return Number(m[1]);
  } catch {
    // fall through to default
  }
  return 25565;
}

function readMcVersion(serverDir: string): string {
  try {
    const text = readFileSync(join(serverDir, "version_history.json"), "utf8");
    const m = /"currentVersion":\s*"(\d+\.\d+(?:\.\d+)?)/.exec(text);
    if (m !== null) return m[1] as string;
  } catch {
    // fall through to default
  }
  return "1.21.11";
}

/** Remove per-player state from the sandbox so behavior tests start from a clean slate. */
function wipeSandboxState(serverDir: string): void {
  // Newer versions of Minecraft keep it in players/data.
  for (const dir of ["playerdata", join("players", "data")]) {
    const playerdata = join(serverDir, "world", dir);
    if (!existsSync(playerdata)) continue;
    for (const f of readdirSync(playerdata)) {
      if (f.endsWith(".dat") || f.endsWith(".dat_old")) rmSync(join(playerdata, f));
    }
  }
  const variables = join(serverDir, "plugins", "Skript", "variables.csv");
  if (existsSync(variables)) rmSync(variables);
  // Engine-mode variables live in the engine plugin's own store file.
  const engineVariables = join(serverDir, "plugins", "skript-ts", "variables.json");
  if (existsSync(engineVariables)) rmSync(engineVariables);
  // Op status persists across runs and would change behavior-test
  // preconditions (e.g. a bot opped by an earlier run stays op).
  const ops = join(serverDir, "ops.json");
  if (existsSync(ops)) rmSync(ops);
}

/**
 * Turn spawn protection off. While any operator exists, also an offline one
 * of an earlier suite, it ignores every right click near the spawn by a bot
 * that is none, and no event tells of it. Paper reads the file as it starts.
 */
function disableSpawnProtection(serverDir: string): void {
  const file = join(serverDir, "server.properties");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const others = text.split(/\r?\n/).filter((line) => !/^\s*spawn-protection\s*[=:]/.test(line));
  while (others.at(-1) === "") others.pop();
  writeFileSync(file, [...others, "spawn-protection=0", ""].join("\n"));
}

function firstLine(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).split("\n")[0] ?? "";
}

async function runProbeCommand(
  opts: CliOptions,
  ctx: { rootDir: string; serverDir: string; progress: ProgressReporter; startedAt: number },
): Promise<number> {
  const action = opts.probeAction;
  const fail = (err: unknown): number => {
    const message = err instanceof Error ? err.message : String(err);
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "probe",
            action,
            ok: false,
            durationMs: Date.now() - ctx.startedAt,
            error: message,
          },
          null,
          2,
        ),
      );
    } else {
      console.error(message);
    }
    return 1;
  };

  if (action === "status") {
    const state = readProbeState(ctx.serverDir);
    if (opts.json) {
      console.log(
        JSON.stringify(
          { command: "probe", action, ok: true, durationMs: Date.now() - ctx.startedAt, ...state },
          null,
          2,
        ),
      );
    } else {
      console.log(`Status: ${state.running ? "running" : "stopped"}`);
      console.log(`host pid: ${state.hostPid ?? "-"}`);
      console.log(`server pid: ${state.serverPid ?? "-"}`);
      console.log(`ready: ${state.ready ? "yes" : "no"}`);
    }
    return 0;
  }

  if (action === "start") {
    const handle = ctx.progress.begin("Probe server start");
    try {
      const res = await startProbeServer({
        rootDir: ctx.rootDir,
        serverDir: ctx.serverDir,
        javaPath: resolveJava(opts),
      });
      handle.finish(
        "passed",
        `started in ${(res.bootMs / 1000).toFixed(1)}s, host pid ${res.hostPid}`,
      );
      if (opts.json) {
        console.log(
          JSON.stringify(
            {
              command: "probe",
              action,
              ok: true,
              durationMs: Date.now() - ctx.startedAt,
              bootMs: res.bootMs,
              hostPid: res.hostPid,
              serverPid: res.serverPid,
              reclaimed: res.reclaimed,
            },
            null,
            2,
          ),
        );
      } else {
        for (const note of res.reclaimed) console.log(`  ${note}`);
      }
      return 0;
    } catch (err) {
      handle.finish("failed", firstLine(err));
      return fail(err);
    }
  }

  if (action === "run") {
    const handle = ctx.progress.begin("Probe round");
    try {
      const res = await runProbeRound({
        serverDir: ctx.serverDir,
        probeDir: resolve(ctx.rootDir, opts.probeDir as string),
        ...(opts.commandsFile !== null
          ? { commandsFile: resolve(ctx.rootDir, opts.commandsFile) }
          : {}),
        ...(opts.probeOutFile !== null ? { outFile: resolve(ctx.rootDir, opts.probeOutFile) } : {}),
        paceMs: opts.paceMs,
        settleMs: opts.settleMs,
        onUpdate: (d) => handle.update(d),
      });
      handle.finish(
        "passed",
        `reloaded in ${(res.reloadMs / 1000).toFixed(1)}s, ${res.errors.length} error${res.errors.length === 1 ? "" : "s"}`,
      );
      if (opts.json) {
        console.log(
          JSON.stringify(
            {
              command: "probe",
              action,
              ok: true,
              durationMs: Date.now() - ctx.startedAt,
              reloadMs: res.reloadMs,
              roundDurationMs: res.durationMs,
              errors: res.errors,
              outFile: res.outFile,
              commandCount: res.commandCount,
              lineCount: res.lines.length,
            },
            null,
            2,
          ),
        );
      } else {
        for (const e of res.errors) {
          console.log(`  ${e.file}:${e.skLine}`);
          console.log(`    ${e.message}`);
          if (e.sourceLine !== undefined) console.log(`    Line: ${e.sourceLine}`);
        }
        console.log(`  Output: ${res.outFile}`);
      }
      return 0;
    } catch (err) {
      handle.finish("failed", firstLine(err));
      return fail(err);
    }
  }

  // action === "stop"
  const handle = ctx.progress.begin("Probe server stop");
  try {
    const res = await stopProbeServer({ serverDir: ctx.serverDir });
    handle.finish("passed", res.wasRunning ? "stop confirmed" : "not running");
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "probe",
            action,
            ok: true,
            durationMs: Date.now() - ctx.startedAt,
            wasRunning: res.wasRunning,
            notes: res.notes,
          },
          null,
          2,
        ),
      );
    } else {
      for (const note of res.notes) console.log(`  ${note}`);
    }
    return 0;
  } catch (err) {
    handle.finish("failed", firstLine(err));
    return fail(err);
  }
}

function runQuantizeCommand(opts: CliOptions, ctx: { rootDir: string }): number {
  try {
    const file = resolve(ctx.rootDir, opts.quantizeFile as string);
    const png = readFileSync(file);
    const quantized = quantizePng(png, {
      maxColors: opts.quantizeColors,
      ...(opts.quantizeSize !== null ? { size: opts.quantizeSize } : {}),
    });
    // Default id: the file's base name as a bare item path, when it
    // is a valid resource path; otherwise a fixed fallback.
    const base = basename(file)
      .replace(/\.png$/i, "")
      .toLowerCase();
    const id =
      opts.quantizeId ??
      (/^[a-z0-9_./-]+$/.test(base) && base.length > 0 ? `item/${base}` : "item/quantized");
    const source = formatQuantizedTexture(quantized, id);
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "quantize",
            ok: true,
            file: opts.quantizeFile,
            id,
            width: quantized.width,
            height: quantized.height,
            colors: Object.keys(quantized.palette).length,
            palette: quantized.palette,
            source,
          },
          null,
          2,
        ),
      );
    } else {
      process.stdout.write(source);
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (opts.json) {
      console.log(JSON.stringify({ command: "quantize", ok: false, error: message }, null, 2));
    } else {
      console.error(`quantize: ${message}`);
    }
    return 1;
  }
}

async function runInitCommand(
  opts: CliOptions,
  ctx: { rootDir: string; progress: ProgressReporter; startedAt: number },
): Promise<number> {
  const handle = ctx.progress.begin("Scaffold project");
  try {
    const dir = resolve(ctx.rootDir, opts.initDir ?? ".");
    const res = scaffoldProject(dir);
    handle.finish("passed", `${res.created.length} created, ${res.skipped.length} left unchanged`);
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "init",
            ok: true,
            durationMs: Date.now() - ctx.startedAt,
            dir: res.dir,
            created: res.created,
            skipped: res.skipped,
            missing: res.missing,
          },
          null,
          2,
        ),
      );
    } else {
      for (const f of res.created) console.log(`  created ${f}`);
      for (const f of res.skipped) console.log(`  skipped (already exists) ${f}`);
      if (res.missing.length > 0) {
        console.log("  Your existing package.json is missing:");
        for (const m of res.missing) console.log(`    ${m}`);
      }
      console.log(`  Project: ${res.dir}`);
      if (res.missing.length > 0) {
        console.log(
          "  Next: add the missing entries above to package.json (or delete it and re-run init), clone skript-ts beside this project if needed (file:../skript-ts; build it once there with `pnpm install && pnpm build`), then `pnpm install && pnpm run build` here.",
        );
      } else {
        console.log(
          "  Next: clone skript-ts beside this project if needed (the dependency is file:../skript-ts; build it once there with `pnpm install && pnpm build`), then `pnpm install && pnpm run build` here.",
        );
      }
      console.log(
        "  Note: `pnpm run watch` needs an already-running server in ./server with the engine jar deployed (see docs/verification.md in the skript-ts checkout); `build` needs no server.",
      );
      console.log(
        "  Note: behavior tests (`skript-ts verify`) additionally need mineflayer (optional, not installed by default): pnpm add -D mineflayer",
      );
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    handle.finish("failed", firstLine(err));
    if (opts.json) {
      console.log(
        JSON.stringify(
          { command: "init", ok: false, durationMs: Date.now() - ctx.startedAt, error: message },
          null,
          2,
        ),
      );
    } else {
      console.error(message);
    }
    return 1;
  }
}

async function runSkillsCommand(
  opts: CliOptions,
  ctx: { rootDir: string; progress: ProgressReporter; startedAt: number },
): Promise<number> {
  const action = opts.skillsAction;
  const fail = (err: unknown): number => {
    const message = err instanceof Error ? err.message : String(err);
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "skills",
            action,
            ok: false,
            durationMs: Date.now() - ctx.startedAt,
            error: message,
          },
          null,
          2,
        ),
      );
    } else {
      console.error(message);
    }
    return 1;
  };

  // The pack ships inside this package, so resolve it from the
  // module location — never from the working directory, which is
  // arbitrary when the CLI runs through `npx github:...`.
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const packDir = join(packageRoot, "skills", "skript-ts");
  const skillsDir = resolve(ctx.rootDir, opts.skillsDir);

  const handle = ctx.progress.begin("Install skill pack");
  try {
    const res = installSkillPack({ packDir, skillsDir });
    const counts = { installed: 0, updated: 0, unchanged: 0 };
    for (const f of res.files) counts[f.status]++;
    handle.finish(
      "passed",
      `${res.files.length} file${res.files.length === 1 ? "" : "s"} (new ${counts.installed}, updated ${counts.updated}, unchanged ${counts.unchanged})`,
    );
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            command: "skills",
            action,
            ok: true,
            durationMs: Date.now() - ctx.startedAt,
            pack: res.pack,
            sourceDir: res.sourceDir,
            targetDir: res.targetDir,
            files: res.files,
          },
          null,
          2,
        ),
      );
    } else {
      for (const f of res.files) console.log(`  ${f.status} ${f.file}`);
      console.log(`  Installed to: ${res.targetDir}`);
    }
    return 0;
  } catch (err) {
    handle.finish("failed", firstLine(err));
    return fail(err);
  }
}

async function main(): Promise<number> {
  if (process.argv[2] === "preview") {
    const { runPreviewCommand } = await import("./preview/cli.js");
    return runPreviewCommand(process.argv.slice(3));
  }
  const startedAt = Date.now();
  if (process.argv[2] === "world") {
    // A world definition is user TypeScript imported in-process;
    // that needs the tsx loader active. Source mode (bin ->
    // src/cli.ts) already runs under it; dist mode (plain node)
    // does not, and tsx refuses programmatic registration other
    // than its CJS path (which hides the definition's default
    // export). Re-exec self once with the loader — the same
    // shape probe/project child processes use. (This is why
    // `world make` failed whenever a dist build was present.)
    const loaderActive =
      process.env["SKRIPT_TS_WORLD_LOADER"] === "1" ||
      process.execArgv.some((arg) => arg.includes("tsx"));
    if (!loaderActive) {
      const res = spawnSync(
        process.execPath,
        ["--import", tsxLoaderUrl(), fileURLToPath(import.meta.url), ...process.argv.slice(2)],
        {
          stdio: "inherit",
          env: { ...process.env, SKRIPT_TS_WORLD_LOADER: "1" },
        },
      );
      if (res.error !== undefined) {
        console.error(`world: failed to relaunch with the tsx loader: ${res.error.message}`);
        return 1;
      }
      if (res.signal !== null) {
        console.error(`world: terminated by ${res.signal}`);
        return 1;
      }
      return res.status ?? 1;
    }
    return runWorldCommand(process.argv.slice(3), process.cwd());
  }
  if (process.argv[2] === "--help" || process.argv[2] === "-h" || process.argv[2] === "help") {
    console.log(USAGE);
    return 0;
  }
  const opts = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const srcDir = resolve(rootDir, opts.srcDir);
  const outDir = resolve(rootDir, opts.outDir);
  const serverDir = resolve(rootDir, opts.serverDir);

  const progressStream = opts.json ? process.stderr : process.stdout;
  // In a container the output is a pipe to the terminal (cli/container.ts).
  const tty = progressStream.isTTY === true || process.env["SKRIPT_TS_TTY"] === "1";
  const progress = createProgress({ stream: progressStream, tty });

  if (opts.command === "quantize") {
    return runQuantizeCommand(opts, { rootDir });
  }

  if (opts.command === "init") {
    return runInitCommand(opts, { rootDir, progress, startedAt });
  }

  if (opts.command === "skills") {
    return runSkillsCommand(opts, { rootDir, progress, startedAt });
  }

  if (opts.command === "probe") {
    return runProbeCommand(opts, { rootDir, serverDir, progress, startedAt });
  }

  if (opts.command === "watch") {
    // Watch deploys into a live server: the target directory must
    // be named explicitly, never defaulted into.
    if (!opts.serverDirExplicit) {
      throw new Error("watch requires an explicit --server-dir (it deploys into a live server)");
    }
    return runWatch({
      rootDir,
      srcDir,
      outDir,
      serverDir,
      json: opts.json,
      yes: opts.yes,
      debounceMs: opts.debounceMs,
      engineJar: opts.engineJar !== null ? resolve(rootDir, opts.engineJar) : null,
      noEngineJar: opts.noEngineJar,
    });
  }

  const behaviorDir = join(srcDir, "behavior");
  const behaviorFiles = existsSync(behaviorDir)
    ? readdirSync(behaviorDir)
        .filter((f) => f.endsWith(".behavior.ts"))
        .sort()
    : [];
  // Before anything starts, so that a misspelled name fails at once.
  const namedSuites = namedBehaviorSuites(behaviorFiles, opts.suites);

  const verifyArgs = process.argv.slice(3);
  if (
    opts.command === "verify" &&
    (opts.container ?? containerByDefault(process.env, verifyArgs, { rootDir, srcDir }))
  ) {
    try {
      return await verifyInContainer({
        rootDir,
        srcDir,
        args: verifyArgs,
        engine: opts.engine,
        engineJar: opts.engineJar,
        progress,
        tty,
        json: opts.json,
      });
    } catch (err) {
      if (opts.json) {
        const errors = [err instanceof Error ? err.message : String(err)];
        const durationMs = Date.now() - startedAt;
        const result: RunResult = {
          command: opts.command,
          mode: opts.engine ? "engine" : "skript",
          ok: false,
          durationMs,
          stages: [{ name: "Container", status: "failed", durationMs, errors }],
          skriptErrors: [],
          behavior: [],
          warnings: [],
        };
        console.log(JSON.stringify(result, null, 2));
      }
      throw err;
    }
  }

  // Behavior tests need mineflayer (an optional peer dependency).
  // For `verify`, resolve it once, before any stage runs, so a
  // missing install stops here with the install command instead
  // of booting the server and then failing every suite with the
  // same error. Only when suites will actually run: --no-behavior,
  // an empty --suites selection and a --fast sample of none never
  // connect a bot, and `build` never does either (it shares this
  // path to the stages below). (The container path above re-runs
  // this CLI inside the container, where the same check applies.)
  if (
    opts.command === "verify" &&
    opts.behavior &&
    selectBehaviorSuites(namedSuites, opts.fast).length > 0
  ) {
    const { assertMineflayerAvailable } = await import("./behavior.js");
    try {
      await assertMineflayerAvailable();
    } catch (err) {
      // As on the container path above, --json still gets its one
      // result document instead of a bare stderr line.
      if (opts.json) {
        const message = err instanceof Error ? err.message : String(err);
        const result: RunResult = {
          command: opts.command,
          mode: opts.engine ? "engine" : "skript",
          ok: false,
          durationMs: Date.now() - startedAt,
          stages: [{ name: "Behavior tests", status: "failed", durationMs: 0, errors: [message] }],
          skriptErrors: [],
          behavior: [],
          warnings: [],
        };
        console.log(JSON.stringify(result, null, 2));
      }
      throw err;
    }
  }

  // Under --json, stdout must carry exactly one JSON document.
  // Libraries that log through console.log would land in front of
  // it and break parsing — mineflayer prints bot errors that way
  // (Verify run 48217847519: a keepalive timeout's stack trace
  // ahead of the JSON made jq fail). Route them to stderr, next to
  // the progress lines, and keep the real stdout for the result.
  const writeResult = console.log.bind(console);
  if (opts.json) {
    console.log = console.error;
    console.info = console.error;
  }

  const stages: StageResult[] = [];
  const behaviorResults: BehaviorResult[] = [];
  let skriptErrors: MappedError[] = [];
  let aborted = false;

  const runStage = async (
    name: string,
    fn: (h: StageHandle) => Promise<{ note?: string } | void>,
  ): Promise<boolean> => {
    if (aborted) {
      stages.push({ name, status: "skipped", durationMs: 0 });
      return false;
    }
    const handle = progress.begin(name);
    const t0 = Date.now();
    try {
      const out = await fn(handle);
      const note = out?.note;
      handle.finish("passed", note);
      stages.push({
        name,
        status: "passed",
        durationMs: Date.now() - t0,
        ...(note !== undefined ? { note } : {}),
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      handle.finish("failed", message.split("\n")[0]);
      stages.push({ name, status: "failed", durationMs: Date.now() - t0, errors: [message] });
      aborted = true;
      return false;
    }
  };
  const skipStage = (name: string, note?: string): void => {
    stages.push({
      name,
      status: "skipped",
      durationMs: 0,
      ...(note !== undefined ? { note } : {}),
    });
  };

  // 1. Typecheck
  await runStage("Type check", async () => {
    const res = runTypecheck(rootDir);
    if (!res.ok) throw new Error(`tsc failed:\n${res.output}`);
    return { note: "tsc --noEmit" };
  });

  // 2. Transpile
  let build: BuildResult | null = null;
  let buildWarnings: string[] = [];
  await runStage("Transform", async (h) => {
    build = await buildProject({
      rootDir,
      srcDir,
      outDir,
      ignore: ["to-sk-files.ts"],
      onFile: (rel) => h.update(rel),
    });
    buildWarnings = build.warnings;
    for (const warning of build.warnings) console.error(warning);
    const n = build.scripts.length;
    const skippedNote = build.skipped.length > 0 ? `, ${build.skipped.length} skipped` : "";
    const packNote =
      build.packs.length > 0
        ? `, ${build.packs.length} pack${build.packs.length === 1 ? "" : "s"}`
        : "";
    const warningNote =
      build.warnings.length > 0
        ? `, ${build.warnings.length} warning${build.warnings.length === 1 ? "" : "s"}`
        : "";
    return { note: `${n} file${n === 1 ? "" : "s"}${skippedNote}${packNote}${warningNote}` };
  });

  // 3. Deploy
  const wantDeploy = opts.command === "verify" || opts.deploy;
  if (!wantDeploy) {
    skipStage("Deploy", "--deploy not specified");
  } else if (opts.engine) {
    await runStage("Deploy", async () => {
      if (build === null) throw new Error("build result missing");
      const res = deployEngineScripts({
        scripts: build.scripts,
        engineScriptsDir: join(serverDir, "plugins", "skript-ts", "scripts"),
      });
      const packRes = deployPacks({
        packs: build.packs,
        enginePacksDir: join(serverDir, "plugins", "skript-ts", "packs"),
      });
      const set = installEngine(rootDir, serverDir, {
        ...(opts.engineJar !== null ? { jarPath: resolve(rootDir, opts.engineJar) } : {}),
        testPlugins: opts.command === "verify",
      });
      const removedNote = res.removed.length > 0 ? `, ${res.removed.length} removed` : "";
      const packNote =
        packRes.deployed.length > 0
          ? `, ${packRes.deployed.length} pack file${packRes.deployed.length === 1 ? "" : "s"}`
          : "";
      return {
        note: `IR ${res.deployed.length} file${res.deployed.length === 1 ? "" : "s"}${removedNote}${packNote}, ${set.note}`,
      };
    });
  } else {
    await runStage("Deploy", async () => {
      if (build === null) throw new Error("build result missing");
      // Deterministic plugin set: a previous engine run must not leak
      // skript-ts.jar (or a disabled Skript.jar) into Skript mode.
      const pluginSet = uninstallEngine(rootDir, serverDir);
      const res = deployScripts({
        scripts: build.scripts,
        serverScriptsDir: join(serverDir, "plugins", "Skript", "scripts"),
      });
      const removedNote = res.removed.length > 0 ? `, ${res.removed.length} removed` : "";
      const pluginNote = pluginSet.note === "" ? "" : `, ${pluginSet.note}`;
      return {
        note: `${res.deployed.length} file${res.deployed.length === 1 ? "" : "s"}${removedNote}${pluginNote}`,
      };
    });
  }

  if (opts.command === "verify") {
    const parser = new SkriptLogParser();
    const server = new SandboxServer({
      serverDir,
      javaPath: resolveJava(opts),
      onLine: (line) => parser.feed(line),
    });
    let serverStarted = false;
    let judged = 0;
    /** The engine's failures since the last call. Skript mode has none. */
    const newEngineFailures = (): string[] => {
      const lines = server.logLines.slice(judged);
      judged += lines.length;
      return engineFailures(lines);
    };

    // 4. Server start
    await runStage("Server start", async (h) => {
      if (build === null) throw new Error("build result missing");
      if (opts.fresh) wipeSandboxState(serverDir);
      disableSpawnProtection(serverDir);
      server.start();
      serverStarted = true;
      h.update("Waiting for Paper to start");
      await server.waitForLine(/Done \([0-9.]+s\)!/, 240_000);
      if (opts.engine) return { note: "started with the skript-ts engine" };
      return {
        note: `${parser.loadedScriptCount ?? "?"} script${parser.loadedScriptCount === 1 ? "" : "s"} loaded`,
      };
    });

    // 5. Script load check (initial load + explicit reload)
    await runStage("Load check", async (h) => {
      if (build === null) throw new Error("build result missing");
      // On a wait timeout, attach the log received since the command
      // was sent: it separates "the reload never ran / the server is
      // stuck" (no reload output at all) from "the reload ran but
      // its completion line never appeared" (reload output present).
      const waitForLineDiagnosed = async (
        re: RegExp,
        timeoutMs: number,
        from: number,
      ): Promise<RegExpMatchArray> => {
        try {
          return await server.waitForLine(re, timeoutMs, from);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          // An exit failure already carries the server's last output
          // lines (see SandboxServer); appending ours would print
          // the same tail twice. Timeouts have no such block.
          if (message.includes("--- last server output ---")) throw err;
          const tail = server.logLines.slice(from).slice(-20).join("\n");
          throw new Error(
            `${message}\n--- Server log after sending the command (last 20 lines) ---\n${tail}`,
          );
        }
      };
      if (opts.engine) {
        h.update("Running skript-ts reload");
        const mark = server.mark();
        server.sendCommand("skript-ts reload");
        const m = await waitForLineDiagnosed(
          /\[skript-ts\] Loaded (\d+) script\(s\), (\d+) top-level structure\(s\)/,
          120_000,
          mark,
        );
        const loadedCount = Number(m[1]);
        const expected = build.scripts.length;
        const failures = newEngineFailures();
        if (failures.length > 0) throw new Error(`Engine load error: ${failures.join("; ")}`);
        if (loadedCount !== expected) {
          throw new Error(
            `Engine loaded ${loadedCount} script${loadedCount === 1 ? "" : "s"} (expected ${expected})`,
          );
        }
        return {
          note: `Engine: ${loadedCount} script${loadedCount === 1 ? "" : "s"}, 0 errors`,
        };
      }
      h.update("Running skript reload all");
      const mark = server.mark();
      server.sendCommand("skript reload all");
      await waitForLineDiagnosed(
        /Successfully reloaded the config|Encountered \d+ errors? while reloading/,
        180_000,
        mark,
      );
      skriptErrors = parser.errors.map((e) => mapError(e, (build as BuildResult).maps));
      if (skriptErrors.length > 0) {
        throw new Error(
          `${skriptErrors.length} Skript error${skriptErrors.length === 1 ? "" : "s"} (see the result for details)`,
        );
      }
      if (!parser.allLoadedOk)
        throw new Error("Missing 'All scripts loaded without errors' at startup");
      if (!parser.reloadOk) throw new Error("Could not confirm a successful reload");
      // Only the start says how many; it reads the same files as the reload.
      const loadedCount = parser.loadedScriptCount ?? 0;
      // It takes no file or folder whose name starts with "-" (probed).
      const expected = build.scripts.filter(
        (s) => !s.engineOnly && !/(?:^|[\\/])-/.test(s.rel),
      ).length;
      if (loadedCount !== expected) {
        throw new Error(
          `Skript loaded ${loadedCount} script${loadedCount === 1 ? "" : "s"} (expected ${expected}; ` +
            "any other .sk file in plugins/Skript/scripts counts as well)",
        );
      }
      return { note: `Skript: ${loadedCount} script${loadedCount === 1 ? "" : "s"}, 0 errors` };
    });

    // 6. Behavior tests
    if (!opts.behavior) {
      skipStage("Behavior tests", "--no-behavior");
    } else if (opts.suites !== "all" && namedSuites.length === 0) {
      skipStage("Behavior tests", "--suites names none");
    } else {
      await runStage("Behavior tests", async (h) => {
        if (build === null) throw new Error("build result missing");
        if (behaviorFiles.length === 0) return { note: "no tests (treated as skipped)" };
        // Loaded only for this stage: mineflayer itself stays a
        // lazy import at connect (loadMineflayer), and no other
        // command should pay for either (feedback A2).
        const { createBehaviorContext } = await import("./behavior.js");
        const ctx = createBehaviorContext({
          host: "127.0.0.1",
          port: readServerPort(serverDir),
          version: readMcVersion(serverDir),
          console: (cmd) => server.sendCommand(cmd),
          logLines: () => server.logLines,
          mode: opts.engine ? "engine" : "skript",
          serverDir,
          javaPath: resolveJava(opts),
        });
        // --fast runs a deterministic subsample (see behavior-select.ts);
        // the full set remains the gate. Per-suite durations are recorded
        // either way so slow suites are visible in the JSON result.
        const selected = selectBehaviorSuites(namedSuites, opts.fast);
        let failures = 0;
        await fixWorld(server);
        for (const file of selected) {
          const name = basename(file, ".behavior.ts");
          h.update(name);
          const suiteStartedAt = Date.now();
          try {
            const mod = (await import(pathToFileURL(join(behaviorDir, file)).href)) as Record<
              string,
              unknown
            >;
            const fn = (mod["default"] ?? mod["behavior"]) as BehaviorTest | undefined;
            if (typeof fn !== "function") throw new Error("default export is not a function");
            await resetWorld(server);
            await Promise.race([
              fn(ctx),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error("overall test timeout (120s)")), 120_000).unref(),
              ),
            ]);
            await ctx.release();
            const logged = newEngineFailures();
            if (logged.length > 0) throw new Error(`Engine error: ${logged.join("; ")}`);
            behaviorResults.push({
              name,
              status: "passed",
              durationMs: Date.now() - suiteStartedAt,
            });
          } catch (err) {
            failures++;
            const message = err instanceof Error ? err.message : String(err);
            await ctx.release().catch(() => {}); // this suite has failed already
            // Read here, too: they belong to this suite, not to the next.
            const error = [message, ...newEngineFailures()].join("; engine error: ");
            behaviorResults.push({
              name,
              status: "failed",
              durationMs: Date.now() - suiteStartedAt,
              error,
            });
            // Name the failure on the progress stream too (stderr
            // under --json): a CI log then shows which suite failed
            // and why even when the JSON result is never read.
            h.update(`✗ ${name}: ${error.replace(/\s*\n\s*/g, " ")}`);
          }
        }
        if (failures > 0) {
          const failed = behaviorResults.filter((r) => r.status === "failed").map((r) => r.name);
          throw new Error(
            `Behavior tests: ${failures} of ${selected.length} failed: ${failed.join(", ")}`,
          );
        }
        const slowest = behaviorResults.reduce<BehaviorResult | null>(
          (acc, r) => (acc === null || r.durationMs > acc.durationMs ? r : acc),
          null,
        );
        const slowestNote =
          slowest !== null
            ? `, slowest ${slowest.name} ${(slowest.durationMs / 1000).toFixed(1)}s`
            : "";
        if (opts.fast) {
          return {
            note: `${selected.length}/${behaviorFiles.length} passed (--fast deterministic subsample${slowestNote})`,
          };
        }
        const total = opts.suites === "all" ? "" : ` of ${behaviorFiles.length}`;
        return {
          note: `${selected.length}${total} test${selected.length === 1 && total === "" ? "" : "s"} passed${slowestNote}`,
        };
      });
    }

    // 7. Stop (always attempted when the server was started)
    if (serverStarted) {
      const handle = progress.begin("Stop");
      const t0 = Date.now();
      try {
        await server.stop();
        const failures = newEngineFailures();
        if (failures.length > 0) throw new Error(`Engine error: ${failures.join("; ")}`);
        handle.finish("passed");
        stages.push({ name: "Stop", status: "passed", durationMs: Date.now() - t0 });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        handle.finish("failed", message);
        stages.push({
          name: "Stop",
          status: "failed",
          durationMs: Date.now() - t0,
          errors: [message],
        });
      }
    } else {
      skipStage("Stop", "server not started");
    }
  }

  const ok = stages.every((s) => s.status !== "failed");
  const result: RunResult = {
    command: opts.command,
    mode: opts.engine ? "engine" : "skript",
    ok,
    durationMs: Date.now() - startedAt,
    stages,
    skriptErrors,
    behavior: behaviorResults,
    warnings: buildWarnings,
  };

  if (opts.json) {
    writeResult(JSON.stringify(result, null, 2));
  } else {
    if (skriptErrors.length > 0) {
      console.log("\nSkript errors (with TS positions):");
      for (const e of skriptErrors) {
        const loc =
          e.ts !== undefined
            ? ` → ${e.ts.file}:${e.ts.line}:${e.ts.column}${e.node !== undefined ? ` (${e.node})` : ""}`
            : "";
        console.log(`  ${e.file}:${e.skLine}${loc}`);
        console.log(`    ${e.message}`);
        if (e.sourceLine !== undefined) console.log(`    Line: ${e.sourceLine}`);
      }
    }
    for (const b of behaviorResults) {
      if (b.status === "failed")
        console.log(
          `Behavior test failed: ${b.name} (${(b.durationMs / 1000).toFixed(1)}s): ${b.error ?? ""}`,
        );
    }
    // The stage line shows only the first line of its error; print
    // each failed stage's full errors here so the reason (often
    // several lines, e.g. the JVM refusing its flags) is not lost
    // outside --json output.
    for (const s of stages) {
      if (s.status !== "failed") continue;
      for (const e of s.errors ?? []) console.log(`\n${s.name} failed:\n${e}`);
    }
    console.log(ok ? "\nResult: passed" : "\nResult: failed");
  }
  return ok ? 0 : 1;
}

// Holds unless a result says otherwise: running out of work without
// one must not look like a pass.
process.exitCode = 1;
main().then(
  (code) => {
    process.exitCode = code;
    // The connections of the behavior tests' bots keep the process alive
    // for another 30 seconds after they are closed. Leave once the
    // result is written out.
    if (process.argv[2] === "verify") process.stdout.write("", () => process.exit());
  },
  (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 2;
  },
);
