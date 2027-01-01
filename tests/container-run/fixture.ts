// Shared fixture for the container-run tests, split by describe into
// the-container / json / interrupting / cleaning-up test files so they
// run in parallel workers instead of one after another in a single
// file. Each file calls setupContainerRunFixture() at its top level.
import { type ChildProcess, spawn } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect } from "vitest";
import { packageRootDir } from "../../src/cli/toolchain.js";

/** What the fake `docker` does; everything not listed succeeds silently. */
export interface Fake {
  /** Lines `docker ps` prints. */
  ps?: string[];
  /** Exit code and stderr of `docker rm`. */
  rm?: { code: number; stderr: string };
  /** Exit code of `docker build`; given, there is no image yet. */
  build?: number;
  /** `docker run`: exit at once, when its stdin closes, or never. */
  run?: { code?: number; stdout?: string; until?: "stdin closes" | "killed" };
}

const FAKE_DOCKER = `#!${process.execPath}
const fs = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const log = (entry) => fs.appendFileSync(join(__dirname, "calls"), JSON.stringify(entry) + "\\n");
const fake = JSON.parse(fs.readFileSync(join(__dirname, "fake.json"), "utf8"));
log(args);
switch (args[0]) {
  case "ps":
    console.log((fake.ps ?? []).join("\\n"));
    break;
  case "rm":
    process.stderr.write(fake.rm?.stderr ?? "");
    process.exitCode = fake.rm?.code ?? 0;
    break;
  case "image":
  case "manifest":
    process.exitCode = fake.build === undefined ? 0 : 1;
    break;
  case "build":
    console.error("no space left on device");
    process.exitCode = fake.build;
    break;
  case "run": {
    const run = fake.run ?? {};
    const reports = args.map((arg) => /"source=(.*)",target=.host.reports$/.exec(arg)?.[1]).find(Boolean);
    fs.writeFileSync(join(reports, "latest.log"), "a line of the server");
    process.stdout.write(run.stdout ?? "");
    process.exitCode = run.code ?? 0;
    if (run.until === undefined) break;
    setInterval(() => {}, 1000);
    process.stdin.resume().on("end", () => {
      log(["stdin closed"]);
      if (run.until === "stdin closes") process.exit(130);
    });
  }
}
`;

/** Above every system's highest pid. */
export const DEAD_PID = 999_999_999;

export interface ContainerRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface ContainerRunFixture {
  /** The throwaway directory holding the fake docker and the checkout copy. */
  readonly temp: string;
  /** The copied checkout the CLI runs in. */
  readonly root: string;
  start(
    fake: Fake,
    args?: string[],
    env?: Record<string, string>,
  ): { launcher: ChildProcess; result: Promise<ContainerRunResult> };
  calls(): string[][];
  callsOf(command: string): string[][];
  runArgs(): string[];
  /** Value of a `--name=value` argument of `docker run`. */
  runOption(prefix: string): string | undefined;
  cliPid(): number;
  until(condition: () => boolean): Promise<void>;
  running(): Promise<void>;
  reportsDir(): string;
  hasLog(name: string): boolean;
}

export function setupContainerRunFixture(): ContainerRunFixture {
  let temp = "";
  let root = "";
  let children: ChildProcess[] = [];

  beforeEach(() => {
    temp = realpathSync(mkdtempSync(join(tmpdir(), "skript-ts-container-run-")));
    root = join(temp, "checkout");
    for (const path of [
      "bin",
      "src",
      "docker",
      ".github/scripts",
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
    ]) {
      cpSync(join(packageRootDir(), path), join(root, path), { recursive: true });
    }
    symlinkSync(join(packageRootDir(), "node_modules"), join(root, "node_modules"));
    mkdirSync(join(temp, "bin"));
    writeFileSync(join(temp, "bin", "docker"), FAKE_DOCKER);
    chmodSync(join(temp, "bin", "docker"), 0o755);
    children = [];
  });
  afterEach(() => {
    for (const child of children) child.kill("SIGKILL");
    rmSync(temp, { recursive: true, force: true });
  });

  function start(
    fake: Fake,
    args: string[] = [],
    env: Record<string, string> = {},
  ): { launcher: ChildProcess; result: Promise<ContainerRunResult> } {
    writeFileSync(join(temp, "bin", "fake.json"), JSON.stringify(fake));
    const launcher = spawn(
      process.execPath,
      [join(root, "bin", "skript-ts.mjs"), "verify", "--container", ...args],
      { cwd: root, env: { PATH: join(temp, "bin"), ...env }, stdio: ["ignore", "pipe", "pipe"] },
    );
    children.push(launcher);
    let stdout = "";
    let stderr = "";
    launcher.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    launcher.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const result = new Promise<ContainerRunResult>((resolve) => {
      launcher.on("close", (code) => resolve({ code, stdout, stderr }));
    });
    return { launcher, result };
  }

  const calls = (): string[][] => {
    const file = join(temp, "bin", "calls");
    if (!existsSync(file)) return [];
    const lines = readFileSync(file, "utf8").split("\n").slice(0, -1);
    return lines.map((line) => JSON.parse(line) as string[]);
  };
  const callsOf = (command: string): string[][] => calls().filter((args) => args[0] === command);
  const runArgs = (): string[] => callsOf("run")[0] ?? [];
  const runOption = (prefix: string): string | undefined =>
    runArgs()
      .find((arg) => arg.startsWith(prefix))
      ?.slice(prefix.length);
  const cliPid = (): number => Number(runOption("--label=dev.skript-ts.verify.pid="));

  async function until(condition: () => boolean): Promise<void> {
    for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 50));
    expect(condition()).toBe(true);
  }
  const reportsDir = (): string => join(root, ".verify-container");
  const hasLog = (name: string): boolean => existsSync(join(reportsDir(), name, "latest.log"));
  const running = (): Promise<void> =>
    until(() => existsSync(reportsDir()) && readdirSync(reportsDir()).some(hasLog));

  return {
    get temp() {
      return temp;
    },
    get root() {
      return root;
    },
    start,
    calls,
    callsOf,
    runArgs,
    runOption,
    cliPid,
    until,
    running,
    reportsDir,
    hasLog,
  };
}
