/**
 * `verify --container`: runs the whole verification (CLI, Paper, bot and
 * stubs) inside one container. All of them talk over loopback on fixed
 * ports, and in a container both are private to the run, so any number
 * of runs can overlap and removing the container ends every process.
 *
 * This file is the host's side: it finds the image, starts the container
 * and makes sure it does not outlive the CLI. container-entry.ts is the
 * process inside.
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { hostname } from "node:os";
import { join, relative, resolve } from "node:path";
import { contentHash, VERIFY_DOCKERFILE, verifyImageTag } from "./container-image.js";
import type { ProgressReporter } from "./progress.js";
import { packageRootDir } from "./toolchain.js";

const DEFAULT_IMAGE = "ghcr.io/kurazuuuuuu/skript-ts-verify";
/** Room for two servers: the suite worldcrash starts one of its own. */
const DEFAULT_MEMORY = "3g";
/** Label on everything this file creates: "image", "server" (volume) or "run" (container). */
const LABEL = "dev.skript-ts.verify";
/**
 * Where the server logs of the runs go, relative to the project. Not in
 * build/, which others delete while a run is going (.githooks/gate.sh).
 */
const REPORTS_DIR = ".verify-container";
/** `<time>-<mode>-<pid>`; nothing else in that directory is ours to delete. */
const REPORT_NAME = /^\d{14}-(?:skript|engine)-(\d+)$/;
const KEPT_REPORTS = 10;

/** Options that name things on this machine, which a container does not use. */
const HOST_ONLY = ["--server-dir", "--java", "--out", "--no-fresh"];

/**
 * Whether `verify` uses a container when neither flag is given. A default
 * must not break callers that prepare a server of their own, like
 * .githooks/gate.sh, so naming one means a run on this machine. So does
 * whatever a container cannot run: a project that only uses skript-ts,
 * or sources outside this one.
 */
export function containerByDefault(
  env: NodeJS.ProcessEnv,
  args: readonly string[],
  dirs: { rootDir: string; srcDir: string },
): boolean {
  const value = env["SKRIPT_TS_CONTAINER"] ?? "";
  if (value === "" || value === "0") return false;
  if (value !== "1") throw new Error(`invalid SKRIPT_TS_CONTAINER: ${value} (use 1 or 0)`);
  return isCheckout(dirs.rootDir) && isInside(dirs) && !args.some((arg) => HOST_ONLY.includes(arg));
}

function isInside(dirs: { rootDir: string; srcDir: string }): boolean {
  return !relative(dirs.rootDir, dirs.srcDir).startsWith("..");
}

/** Whether this is a checkout of skript-ts itself, not a project using it. */
function isCheckout(rootDir: string): boolean {
  return (
    realpathSync(rootDir) === realpathSync(packageRootDir()) &&
    existsSync(join(rootDir, VERIFY_DOCKERFILE))
  );
}

/** The arguments for `verify` inside the container. */
export function containerArgs(args: readonly string[], engineJarMount: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (HOST_ONLY.includes(arg)) {
      throw new Error(
        `${arg} has no effect in a container, which has its own server, Java and build output. ` +
          "Leave out either that or --container.",
      );
    }
    if (arg === "--container") continue;
    out.push(arg);
    if (arg === "--engine-jar") {
      out.push(engineJarMount);
      i++;
    } else if (arg === "--src" || arg === "--suites") {
      out.push(args[++i] as string);
    }
  }
  return out;
}

/** The memory settings of the server (server.ts). */
const SERVER_SETTINGS = ["SKRIPT_TS_SERVER_HEAP", "SKRIPT_TS_SERVER_JVM_ARGS"];

/**
 * Names of the variables a run may see: those the engine and the suites
 * read, and the server's settings. Everything else stays on the host.
 */
export function forwardedVariables(env: NodeJS.ProcessEnv): string[] {
  return Object.keys(env)
    .filter((name) => name.startsWith("SKRIPTTS_") || SERVER_SETTINGS.includes(name))
    .sort();
}

/**
 * The image to use. A name without a tag gets the content hash as its
 * tag and can be built here; one with a tag or digest is used as it is.
 */
export function resolveImage(name: string, tag: string): { ref: string; buildable: boolean } {
  const last = name.slice(name.lastIndexOf("/") + 1);
  return /[:@]/.test(last)
    ? { ref: name, buildable: false }
    : { ref: `${name}:${tag}`, buildable: true };
}

/** A `docker --mount` value; it is CSV, so a path may contain anything. */
export function bindMount(source: string, target: string, readonly: boolean): string {
  const field = `"source=${source.replaceAll('"', '""')}"`;
  return `type=bind,${field},target=${target}${readonly ? ",readonly" : ""}`;
}

interface DockerResult {
  code: number;
  stdout: string;
  stderr: string;
}

/**
 * Run a docker command and collect its output. In a process group of its
 * own, so that Ctrl-C in the terminal reaches only the CLI, which then
 * decides what to stop.
 */
function docker(
  args: string[],
  opts: { signal?: AbortSignal; timeoutMs?: number; cwd?: string } = {},
): Promise<DockerResult> {
  return new Promise((res, reject) => {
    const child = spawn("docker", args, {
      detached: true,
      // Without build metadata, two runs that build the same image at the
      // same time end up with one image instead of a copy each.
      env: { ...process.env, BUILDX_NO_DEFAULT_ATTESTATIONS: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      ...(opts.cwd !== undefined ? { cwd: opts.cwd } : {}),
      ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
    });
    const timer = opts.timeoutMs && setTimeout(() => child.kill(), opts.timeoutMs);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      res({ code: code ?? -1, stdout, stderr });
    });
  });
}

async function checkDocker(signal: AbortSignal): Promise<void> {
  const advice = "Start it, or run verify without a container (--no-container).";
  let res: DockerResult;
  try {
    res = await docker(["version", "--format", "{{.Server.Version}}"], {
      signal,
      timeoutMs: 20_000,
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    throw new Error(
      "--container needs Docker, but there is no `docker` command. Install Docker Desktop, " +
        "OrbStack or Docker Engine, or run verify without a container (--no-container).",
    );
  }
  if (res.code === -1) throw new Error(`Docker does not answer. ${advice}`);
  if (res.code !== 0) throw new Error(`Docker is not running. ${advice}\n${res.stderr.trim()}`);
}

/**
 * Remove containers whose CLI is gone. They end by themselves, so this
 * only finds one that was created but never started. A container of
 * another machine that uses the same Docker is left alone.
 */
async function removeStaleContainers(signal: AbortSignal): Promise<void> {
  const { stdout } = await docker(
    [
      "ps",
      "--all",
      `--filter=label=${LABEL}=run`,
      `--filter=label=${LABEL}.host=${hostname()}`,
      `--format={{.ID}} {{.Label "${LABEL}.pid"}}`,
    ],
    { signal },
  );
  for (const line of stdout.split("\n").filter(Boolean)) {
    const [id, pid] = line.split(" ") as [string, string];
    if (!isAlive(Number(pid))) await docker(["rm", "--force", id], { signal });
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

/** Find the image: on this machine, else in the registry, else build it. */
async function provideImage(
  packageRoot: string,
  progress: ProgressReporter,
  signal: AbortSignal,
): Promise<string> {
  const { ref, buildable } = resolveImage(
    process.env["SKRIPT_TS_CONTAINER_IMAGE"] || DEFAULT_IMAGE,
    verifyImageTag(packageRoot),
  );
  if ((await docker(["image", "inspect", ref], { signal })).code === 0) return ref;

  const stage = progress.begin("Container image");
  try {
    // Asking for the manifest first keeps "not published", "offline" and
    // "no access" cheap; only a real download may take long.
    stage.update(`Looking for ${ref}`);
    const published = await docker(["manifest", "inspect", ref], { signal, timeoutMs: 10_000 });
    if (published.code === 0) {
      stage.update(`Pulling ${ref}`);
      if ((await docker(["pull", ref], { signal })).code === 0) {
        stage.finish("passed", "pulled");
        return ref;
      }
    }
    if (!buildable) throw new Error(`No image ${ref} on this machine or in its registry`);
    stage.update("Building it (once per set of dependencies)");
    const built = await docker(["build", "--file", VERIFY_DOCKERFILE, "--tag", ref, "."], {
      signal,
      cwd: packageRoot,
    });
    if (built.code !== 0) {
      const tail = built.stderr.trim().split("\n").slice(-30).join("\n");
      throw new Error(`Could not build the container image\n${tail}`);
    }
    stage.finish("passed", "built");
    return ref;
  } catch (err) {
    stage.finish("failed", signal.aborted ? "interrupted" : undefined);
    throw err;
  }
}

/** Create this run's directory for server logs and drop the oldest ones of ended runs. */
function createReportsDir(rootDir: string, mode: string): string {
  const parent = join(rootDir, REPORTS_DIR);
  mkdirSync(parent, { recursive: true });
  const ended = readdirSync(parent).filter((name) => {
    const pid = REPORT_NAME.exec(name)?.[1];
    return pid !== undefined && !isAlive(Number(pid));
  });
  for (const old of ended.sort().slice(0, 1 - KEPT_REPORTS)) {
    try {
      rmSync(join(parent, old), { recursive: true, force: true });
    } catch {
      // On Linux the logs of a run whose container was killed belong to
      // root. Leftover logs are no reason not to run.
    }
  }
  const time = new Date().toISOString().replace(/\..*/, "").replace(/\D/g, "");
  const dir = join(parent, `${time}-${mode}-${process.pid}`);
  mkdirSync(dir);
  return dir;
}

export interface ContainerVerifyOptions {
  /** The caller's working directory; has to be the skript-ts checkout. */
  rootDir: string;
  srcDir: string;
  /** The arguments after `verify`. */
  args: readonly string[];
  engine: boolean;
  engineJar: string | null;
  progress: ProgressReporter;
  /** Whether progress goes to a terminal, so that the inner CLI draws it the same way. */
  tty: boolean;
  /** Whether stdout carries the JSON result; a run without one is then an error. */
  json: boolean;
}

export async function verifyInContainer(opts: ContainerVerifyOptions): Promise<number> {
  const engineJarMount = "/host/engine.jar";
  const verifyArgs = containerArgs(opts.args, engineJarMount);
  if (process.platform === "win32") {
    throw new Error("--container is not supported on Windows itself; run it inside WSL");
  }
  const rootDir = realpathSync(opts.rootDir);
  if (!isCheckout(rootDir)) {
    throw new Error(
      "--container only works in a checkout of the skript-ts repository, started from its root",
    );
  }
  if (!isInside(opts)) {
    throw new Error("--container needs --src to be inside the project");
  }
  const engineJar = opts.engineJar !== null ? resolve(opts.rootDir, opts.engineJar) : null;
  if (engineJar !== null && !existsSync(engineJar)) {
    throw new Error(`engine jar not found at ${engineJar}`);
  }

  // Everything that ends this process early ends the container first.
  const abort = new AbortController();
  let exitCode = 0;
  const stop = (code: number): void => {
    exitCode ||= code;
    abort.abort();
  };
  const signals = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;
  for (const [name, code] of Object.entries(signals)) process.on(name, () => stop(code));
  // The launcher waits for this process, but when only the launcher is
  // killed nobody tells us.
  const launcher = process.env["SKRIPT_TS_LAUNCHER_PID"];
  if (launcher === String(process.ppid)) {
    setInterval(() => {
      if (launcher !== String(process.ppid)) stop(143);
    }, 1000).unref();
  }

  try {
    await checkDocker(abort.signal);
    await removeStaleContainers(abort.signal);
    const image = await provideImage(rootDir, opts.progress, abort.signal);
    const volume = `skript-ts-verify-server-${contentHash(
      [".github/scripts/verify-sandbox.sh", "docker/verify/prepare-server.sh"].map((file) =>
        readFileSync(join(rootDir, file), "utf8"),
      ),
    )}`;
    await docker(["volume", "create", "--label", `${LABEL}=server`, volume], {
      signal: abort.signal,
    });
    const reports = createReportsDir(rootDir, opts.engine ? "engine" : "skript");
    const memory = process.env["SKRIPT_TS_CONTAINER_MEMORY"] || DEFAULT_MEMORY;
    const name = `skript-ts-verify-${process.pid}-${randomBytes(3).toString("hex")}`;
    const { code, output } = await runContainer(
      name,
      [
        `--label=${LABEL}=run`,
        `--label=${LABEL}.host=${hostname()}`,
        `--label=${LABEL}.pid=${process.pid}`,
        // The same limit for memory and swap: no swapping.
        `--memory=${memory}`,
        `--memory-swap=${memory}`,
        `--mount=${bindMount(rootDir, "/host/project", true)}`,
        `--mount=${bindMount(reports, "/host/reports", false)}`,
        `--mount=type=volume,source=${volume},target=/host/server-files`,
        ...(engineJar !== null ? [`--mount=${bindMount(engineJar, engineJarMount, true)}`] : []),
        // Only the names: docker takes the values from the environment.
        ...forwardedVariables(process.env).map((variable) => `--env=${variable}`),
        ...(opts.tty ? ["--env=SKRIPT_TS_TTY=1"] : []),
        image,
        "node",
        "/host/project/src/cli/container-entry.ts",
        rootDir,
        ...verifyArgs,
      ],
      abort.signal,
      opts.json,
    );
    if (code !== 0 && !abort.signal.aborted) {
      console.error(`Server logs of this run: ${relative(rootDir, reports)}`);
    }
    // 125 and up are docker's own, for a container it could not run or
    // that was killed. The CLI's code for "could not run" is 2.
    if (!abort.signal.aborted) exitCode = code >= 125 ? 2 : code;
    if (opts.json && !output && !abort.signal.aborted) {
      throw new Error(`The container ended without a result (exit code ${code}, reason above)`);
    }
  } catch (err) {
    if (!abort.signal.aborted) throw err;
  }
  if (abort.signal.aborted) console.error("Interrupted");
  return exitCode;
}

/**
 * Run the container in the foreground. Its stdin is a pipe from this
 * process: when the pipe closes, for whatever reason, the entry ends the
 * container. With `watchOutput` it also finds out whether the container
 * wrote anything to stdout.
 */
function runContainer(
  name: string,
  args: string[],
  signal: AbortSignal,
  watchOutput: boolean,
): Promise<{ code: number; output: boolean }> {
  return new Promise((res, reject) => {
    const child = spawn(
      "docker",
      [
        "run",
        "--rm",
        "--init",
        "--interactive",
        "--pull=never",
        "--log-driver=none",
        `--name=${name}`,
        ...args,
      ],
      { detached: true, stdio: ["pipe", watchOutput ? "pipe" : "inherit", "inherit"] },
    );
    child.stdin?.on("error", () => {}); // The container ended first.
    let output = false;
    child.stdout?.on("data", (chunk: Buffer) => {
      output = true;
      process.stdout.write(chunk);
    });
    let ended = false;
    const end = async (): Promise<void> => {
      child.stdin?.end();
      // Normally gone within a second. Otherwise insist.
      for (let i = 0; i < 50 && !ended; i++) await new Promise((r) => setTimeout(r, 100));
      if (ended) return;
      const failure = await docker(["rm", "--force", name], { timeoutMs: 20_000 }).then(
        (removed) =>
          removed.code === 0 ? null : removed.stderr.trim() || "docker does not answer",
        (err: Error) => err.message,
      );
      if (failure !== null && !ended) {
        console.error(
          `Could not remove the container (${failure}). ` +
            `If it is still there, run: docker rm --force ${name}`,
        );
      }
      child.kill("SIGKILL");
    };
    if (signal.aborted) void end();
    else signal.addEventListener("abort", () => void end(), { once: true });
    child.on("error", reject);
    child.on("close", (code) => {
      ended = true;
      res({ code: code ?? 1, output });
    });
  });
}
