// `skript-ts watch` — dev loop for ENGINE mode.
// typecheck -> transpile to IR -> deploy into a running server -> ask the plugin to reload.

import { createHash } from "node:crypto";
import { readFileSync, watch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import { registerHooks } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

import { installEngine } from "./engine.js";
import { createProgress, type ProgressReporter } from "./progress.js";
import {
  buildProject,
  deployEngineScripts,
  deployPacks,
  runTypecheck,
  type BuildResult,
  type BuiltScript,
} from "./project.js";

export interface WatchOptions {
  rootDir: string;
  srcDir: string;
  outDir: string;
  serverDir: string;
  json: boolean;
  yes: boolean;
  debounceMs: number;
  /** Explicit engine jar path (--engine-jar), already absolute; null = default resolution. */
  engineJar: string | null;
  /** --no-engine-jar: never place the engine jar; the server's plugin set is managed elsewhere. */
  noEngineJar: boolean;
}

// ---------------------------------------------------------------------------
// constants
// ---------------------------------------------------------------------------

const RELOAD_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 100;
const IGNORED_SOURCES: readonly string[] = ["to-sk-files.ts"];

const SEMANTICS_WARNING =
  "Note: reloading resets named timers and re-anchors periodical triggers " +
  "(first firing one period after the reload). Global variables are preserved. " +
  "This matches upstream Skript's /skript reload behavior.";

type StageStatus = "passed" | "failed";

interface StageRecord {
  name: string;
  status: StageStatus;
  durationMs: number;
  note?: string;
}

interface StageHandleWithLog {
  update(detail: string): void;
  finish(status: StageStatus, note?: string): void;
}

interface StageLog {
  readonly records: StageRecord[];
  begin(name: string): StageHandleWithLog;
}

interface WatchLock {
  pid: number;
  startedAt: number;
}

interface ReloadStatus {
  buildId: string;
  ok: boolean;
  failed: string[];
  failedHooks: string[];
}

// ---------------------------------------------------------------------------
// pure helper (exported for tests)
// ---------------------------------------------------------------------------

export function irHashesEqual(
  a: ReadonlyMap<string, string>,
  b: ReadonlyMap<string, string>,
): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    const other = b.get(key);
    if (other === undefined || other !== value) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// main entry point
// ---------------------------------------------------------------------------

export async function runWatch(opts: WatchOptions): Promise<number> {
  // Human-facing output goes to stderr in JSON mode so stdout stays machine-only.
  const humanStream: NodeJS.WriteStream = opts.json ? process.stderr : process.stdout;
  const reporter: ProgressReporter = createProgress({
    stream: humanStream,
    tty: humanStream.isTTY === true,
  });

  const rootDir = path.resolve(opts.rootDir);
  const srcDir = path.resolve(opts.srcDir);
  const outDir = path.resolve(opts.outDir);
  const serverDir = path.resolve(opts.serverDir);

  const pluginDir = path.join(serverDir, "plugins", "skript-ts");
  const scriptsDir = path.join(pluginDir, "scripts");
  const lockPath = path.join(pluginDir, ".watch-lock.json");
  const requestPath = path.join(pluginDir, "reload.request");
  const statusPath = path.join(pluginDir, "reload.status");
  const tokenFile = path.join(os.tmpdir(), `skript-ts-watch-${process.pid}.token`);

  // --- preflight: describe the target -------------------------------------
  // The server must already exist (and be running) in this directory;
  // a missing server.properties means the directory is wrong — fail
  // before anything is written into it.
  const propertiesPath = path.join(serverDir, "server.properties");
  try {
    await fs.access(propertiesPath);
  } catch {
    throw new Error(
      `server.properties not found: ${propertiesPath} (check the --server-dir value)`,
    );
  }
  const props = await readServerProperties(propertiesPath);
  const worldName = props.get("level-name") ?? "(unknown)";
  const motd = props.get("motd") ?? "(none)";

  humanStream.write(`Server directory: ${serverDir}\n`);
  humanStream.write(`World: ${worldName}\n`);
  humanStream.write(`MOTD: ${motd}\n`);
  humanStream.write(`Deploy target: ${scriptsDir}\n`);

  if (!opts.yes) {
    if (process.stdout.isTTY !== true) {
      throw new Error("--yes is required to run watch in a non-interactive environment");
    }
    const answer = await prompt(humanStream, "Continue? [y/N] ");
    if (!/^y(es)?$/i.test(answer.trim())) {
      humanStream.write("Aborted\n");
      return 1;
    }
  }

  await fs.mkdir(pluginDir, { recursive: true });
  // buildProject creates outDir itself since phase 27 (a fresh
  // clone's build/verify run used to fail with ENOENT); the
  // pre-creation here is kept as a no-cost guard.
  await fs.mkdir(outDir, { recursive: true });

  // --- lock file ----------------------------------------------------------
  const existing = await readLock(lockPath);
  if (existing !== null) {
    if (isProcessAlive(existing.pid)) {
      throw new Error(
        `Another watch is already running against the same server (pid ${existing.pid}). Stop it and run this again.`,
      );
    }
    humanStream.write(`Taking over a stale lock (pid ${existing.pid} is no longer running)\n`);
  }
  await fs.writeFile(lockPath, JSON.stringify({ pid: process.pid, startedAt: Date.now() }), "utf8");

  // --- mutable loop state -------------------------------------------------
  let stopped = false;
  let finishing = false;
  let roundActive: Promise<void> | null = null;
  let debounceTimer: NodeJS.Timeout | null = null;
  const pending = new Set<string>();
  let firstRound = true;
  let roundNumber = 0;
  let lastSuccessRound = 0;
  let consecutiveFailures = 0;
  let lastHashes: Map<string, string> | null = null;
  let tokenValue = 0;
  let watcher: FSWatcher | null = null;

  let resolveDone!: (code: number) => void;
  const done = new Promise<number>((resolve) => {
    resolveDone = resolve;
  });

  const cleanupFiles = async (): Promise<void> => {
    await removeIfExists(lockPath);
    await removeIfExists(tokenFile);
  };

  const onSignal = (): void => {
    void finish(0);
  };

  const finish = async (code: number): Promise<void> => {
    if (finishing) return;
    finishing = true;
    stopped = true;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (watcher !== null) {
      try {
        watcher.close();
      } catch {
        /* ignore */
      }
      watcher = null;
    }
    // Wait for any in-flight round, then tear down. The server is left running.
    const active = roundActive;
    if (active !== null) {
      try {
        await active;
      } catch {
        /* ignore */
      }
    }
    humanStream.write(
      `\nLast successful round: #${lastSuccessRound} / Consecutive failures: ${consecutiveFailures}\n`,
    );
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await cleanupFiles();
    resolveDone(code);
  };

  // --- one round ----------------------------------------------------------
  const runRound = async (): Promise<void> => {
    roundNumber += 1;
    const n = roundNumber;
    const isFirst = firstRound;
    firstRound = false;
    const changed = [...pending].sort();
    pending.clear();

    const startedAt = Date.now();
    const stageLog = createStageLog(reporter);

    // Bump the cache-busting token BEFORE buildProject imports user modules.
    tokenValue += 1;
    await fs.writeFile(tokenFile, String(tokenValue), "utf8");

    if (!opts.json) {
      const label = isFirst ? "initial" : changed.length > 0 ? changed.join(", ") : "none";
      humanStream.write(`#${n} ${formatClock(startedAt)} Changes: ${label}\n`);
      if (isFirst) humanStream.write(`${SEMANTICS_WARNING}\n`);
    }

    const executeStages = async (): Promise<boolean> => {
      // --- Type check -----------------------------------------------------
      const typeStage = stageLog.begin("Type check");
      let typeOk = false;
      try {
        const tc = runTypecheck(rootDir);
        typeOk = tc.ok;
        if (typeOk) typeStage.finish("passed");
        else typeStage.finish("failed", firstLine(tc.output) || "type check failed");
      } catch (err) {
        typeStage.finish("failed", errMessage(err));
      }
      if (!typeOk) return false; // deploy is skipped on type errors

      // --- Transform ------------------------------------------------------
      const transformStage = stageLog.begin("Transform");
      let build: BuildResult | null = null;
      try {
        build = await buildProject({
          rootDir,
          srcDir,
          outDir,
          ignore: IGNORED_SOURCES,
          onFile: (rel) => transformStage.update(rel),
        });
        transformStage.finish("passed");
      } catch (err) {
        transformStage.finish("failed", errMessage(err));
      }
      if (build === null) return false;
      for (const warning of build.warnings) humanStream.write(`${warning}\n`);

      // --- Deploy (with no-change detection) ------------------------------
      const deployStage = stageLog.begin("Deploy");
      const hashOutcome = await hashIrFiles(build.scripts).then(
        (map) => ({ ok: true as const, map }),
        (err: unknown) => ({ ok: false as const, err }),
      );
      if (!hashOutcome.ok) {
        deployStage.finish("failed", errMessage(hashOutcome.err));
        return false;
      }
      const hashes = hashOutcome.map;

      if (lastHashes !== null && irHashesEqual(lastHashes, hashes)) {
        // IR is byte-identical to what we last deployed: nothing to do.
        deployStage.finish("passed", "no changes");
        const skipStage = stageLog.begin("Load check");
        skipStage.finish("passed", "no changes");
        return true;
      }

      try {
        const deployed = deployEngineScripts({
          scripts: build.scripts,
          engineScriptsDir: scriptsDir,
        });
        deployPacks({ packs: build.packs, enginePacksDir: path.join(pluginDir, "packs") });
        deployStage.finish(
          "passed",
          deployed.deployed.length > 0
            ? `${deployed.deployed.length} file${deployed.deployed.length === 1 ? "" : "s"} deployed`
            : undefined,
        );
        // Only remember what was deployed; failed deploys must be retried.
        lastHashes = hashes;
      } catch (err) {
        deployStage.finish("failed", errMessage(err));
        return false;
      }

      // --- Load check -----------------------------------------------------
      const loadStage = stageLog.begin("Load check");
      try {
        const result = await confirmReload(
          requestPath,
          statusPath,
          `watch-${process.pid}-${n}`,
          (detail) => loadStage.update(detail),
          () => stopped,
        );
        if (result.ok) {
          loadStage.finish("passed");
          return true;
        }
        loadStage.finish("failed", result.note);
        return false;
      } catch (err) {
        loadStage.finish("failed", errMessage(err));
        return false;
      }
    };

    let ok = false;
    try {
      ok = await executeStages();
    } catch (err) {
      humanStream.write(`Round #${n} failed: ${errMessage(err)}\n`);
      ok = false;
    }

    if (ok) {
      lastSuccessRound = n;
      consecutiveFailures = 0;
    } else {
      consecutiveFailures += 1;
    }

    if (opts.json) {
      process.stdout.write(
        `${JSON.stringify({
          round: n,
          startedAt,
          changedFiles: changed,
          ok,
          stages: stageLog.records,
        })}\n`,
      );
    }
  };

  // --- scheduling ---------------------------------------------------------
  const launchRound = (): void => {
    if (stopped || roundActive !== null) return;
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const task = runRound();
    roundActive = task.then(
      () => undefined,
      (err: unknown) => {
        humanStream.write(`Round failed: ${errMessage(err)}\n`);
      },
    );
    void roundActive.then(() => {
      roundActive = null;
      if (stopped) {
        void finish(0);
        return;
      }
      // Events that arrived during the round get exactly one follow-up round.
      if (pending.size > 0) launchRound();
    });
  };

  const toWatchedRel = (filename: string | Buffer | null): string | null => {
    if (filename === null) return null;
    const raw = typeof filename === "string" ? filename : filename.toString("utf8");
    if (raw === "") return null;
    let rel = raw.replace(/\\/g, "/");
    if (path.isAbsolute(raw)) rel = path.relative(srcDir, raw).replace(/\\/g, "/");
    if (rel === "" || rel.startsWith("../")) return null;
    if (rel.endsWith(".d.ts")) return null;
    if (!rel.endsWith(".ts")) return null;
    const segments = rel.split("/");
    if (segments.includes("behavior") || segments.includes("node_modules")) return null;
    return rel;
  };

  const onFsEvent = (filename: string | Buffer | null): void => {
    if (stopped) return;
    const rel = toWatchedRel(filename);
    if (rel === null) return;
    pending.add(rel);
    if (roundActive !== null) return; // dirty: follow-up round runs after this one
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(
      () => {
        debounceTimer = null;
        launchRound();
      },
      Math.max(0, opts.debounceMs),
    );
  };

  // --- startup ------------------------------------------------------------
  try {
    if (opts.noEngineJar) {
      // The jar (and the Skript.jar disabling that comes with it) is
      // the operator's own business: watch only deploys IR and asks
      // for reloads. Feedback A3: startup used to overwrite the
      // running server's jar unconditionally.
      humanStream.write("Not placing the engine jar (--no-engine-jar)\n");
    } else {
      const installed = installEngine(
        rootDir,
        serverDir,
        opts.engineJar !== null ? { jarPath: opts.engineJar } : {},
      );
      humanStream.write(`${installed.note}\n`);
    }

    // ESM cache busting: the resolve hook appends the current token to every
    // file URL under the watched src root, so each round re-imports modules.
    // buildProject loads user script modules with dynamic import(), and Node's
    // ESM loader caches modules by URL, so a second in-process build round
    // would silently reuse the first round's modules. Appending a per-round
    // query token (`stsr=<n>`) to every resolved file: URL under the watched
    // scripts root gives each round a fresh module graph, while modules
    // shared by several scripts in the same round keep one identity (same
    // token, same URL). Appending the token only to the entry module does
    // NOT work: its relative imports resolve to the un-tokenized URL and
    // stay cached (verified experimentally, phase 25).
    //
    // These hooks run synchronously on the main thread via registerHooks
    // (feedback A6; the legacy register() loader-thread file is gone). The
    // current token is read synchronously from a token file at each
    // resolve: deterministic, and the watch loop bumps the file before
    // every build round.
    await fs.writeFile(tokenFile, "0", "utf8");
    const rootPrefix = pathToFileURL(
      srcDir.endsWith(path.sep) ? srcDir : `${srcDir}${path.sep}`,
    ).href;
    registerHooks({
      resolve(specifier, context, nextResolve) {
        const res = nextResolve(specifier, context);
        if (!res.url.startsWith("file:") || !res.url.startsWith(rootPrefix)) {
          return res;
        }
        const url = new URL(res.url);
        if (url.searchParams.has("stsr")) return res;
        let token = "0";
        try {
          token = readFileSync(tokenFile, "utf8").trim();
        } catch {
          // Token file unreadable: fall back to a constant token (the
          // first round still loads; later rounds may go stale, which
          // the watch loop surfaces as unchanged output rather than a
          // crash).
        }
        url.searchParams.set("stsr", token);
        return { ...res, url: url.href };
      },
    });

    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);

    watcher = watch(srcDir, { recursive: true });
    watcher.on("change", (_event, filename) => {
      onFsEvent(filename);
    });
    watcher.on("error", (err) => {
      humanStream.write(`Watch error: ${errMessage(err)}\n`);
      void finish(1);
    });

    launchRound();
    return await done;
  } catch (err) {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    if (watcher !== null) {
      try {
        watcher.close();
      } catch {
        /* ignore */
      }
      watcher = null;
    }
    await cleanupFiles();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// stage logging
// ---------------------------------------------------------------------------

function createStageLog(reporter: ProgressReporter): StageLog {
  const records: StageRecord[] = [];
  return {
    records,
    begin(name: string): StageHandleWithLog {
      const handle = reporter.begin(name);
      const t0 = Date.now();
      let closed = false;
      return {
        update(detail: string): void {
          if (!closed) handle.update(detail);
        },
        finish(status: StageStatus, note?: string): void {
          if (closed) return;
          closed = true;
          handle.finish(status, note);
          const record: StageRecord = { name, status, durationMs: Date.now() - t0 };
          if (note !== undefined) record.note = note;
          records.push(record);
        },
      };
    },
  };
}

// ---------------------------------------------------------------------------
// reload handshake
// ---------------------------------------------------------------------------

async function confirmReload(
  requestPath: string,
  statusPath: string,
  buildId: string,
  onDetail: (detail: string) => void,
  isAborted: () => boolean,
): Promise<{ ok: true } | { ok: false; note: string }> {
  const tmpPath = `${requestPath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify({ buildId, requestedAt: Date.now() }), "utf8");
  await fs.rename(tmpPath, requestPath);

  const startedAt = Date.now();
  const deadline = startedAt + RELOAD_TIMEOUT_MS;

  for (;;) {
    if (isAborted()) return { ok: false, note: "aborted" };
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      return { ok: false, note: "timeout: the server may not be running" };
    }
    await sleep(Math.min(POLL_INTERVAL_MS, remaining));

    let parsed: unknown;
    try {
      parsed = JSON.parse(await fs.readFile(statusPath, "utf8"));
    } catch {
      // Missing file or a partially written status: retry.
      onDetail(`${Math.floor((Date.now() - startedAt) / 1000)}s`);
      continue;
    }

    const status = parseReloadStatus(parsed);
    if (status === null || status.buildId !== buildId) continue;

    if (status.ok) return { ok: true };
    return { ok: false, note: reloadFailure(status) };
  }
}

/** What went wrong in a reload that the engine calls not ok. */
export function reloadFailure(status: Pick<ReloadStatus, "failed" | "failedHooks">): string {
  if (status.failed.length > 0) return `Load failed: ${status.failed.join(", ")}`;
  if (status.failedHooks.length > 0) {
    return `Loaded, but the engine failed in ${status.failedHooks.join(", ")} (see the server log)`;
  }
  return "Load failed";
}

function parseReloadStatus(value: unknown): ReloadStatus | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.buildId !== "string" || typeof v.ok !== "boolean") return null;
  const strings = (list: unknown): string[] =>
    Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  return {
    buildId: v.buildId,
    ok: v.ok,
    failed: strings(v.failed),
    failedHooks: strings(v.failedHooks),
  };
}

// ---------------------------------------------------------------------------
// hashing / file helpers
// ---------------------------------------------------------------------------

async function hashIrFiles(scripts: readonly BuiltScript[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const script of scripts) {
    const bytes = await fs.readFile(script.irPath);
    out.set(script.irRel, createHash("sha256").update(bytes).digest("hex"));
  }
  return out;
}

async function readServerProperties(file: string): Promise<Map<string, string>> {
  const props = new Map<string, string>();
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch {
    return props;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#") || line.startsWith("!")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (key !== "") props.set(key, value);
  }
  return props;
}

async function readLock(file: string): Promise<WatchLock | null> {
  try {
    const parsed: unknown = JSON.parse(await fs.readFile(file, "utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const v = parsed as Record<string, unknown>;
    if (typeof v.pid !== "number" || !Number.isInteger(v.pid) || v.pid <= 0) return null;
    return { pid: v.pid, startedAt: typeof v.startedAt === "number" ? v.startedAt : 0 };
  } catch {
    return null;
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM means the process exists but we may not signal it.
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function removeIfExists(file: string): Promise<void> {
  try {
    await fs.unlink(file);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// small utilities
// ---------------------------------------------------------------------------

function formatClock(ms: number): string {
  const d = new Date(ms);
  const pad = (v: number): string => String(v).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function firstLine(text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    return trimmed.length > 300 ? `${trimmed.slice(0, 300)}…` : trimmed;
  }
  return "";
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function prompt(output: NodeJS.WriteStream, question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}
