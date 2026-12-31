// `verify --container` as a process, in a copy of the checkout and with a
// `docker` that only writes down what it is asked to do. It shows what
// the CLI starts, stops and deletes; that this suits the real Docker is
// for a real run to show.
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
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { packageRootDir } from "../src/cli/toolchain.js";

/** What the fake `docker` does; everything not listed succeeds silently. */
interface Fake {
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
const DEAD_PID = 999_999_999;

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

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

function start(
  fake: Fake,
  args: string[] = [],
  env: Record<string, string> = {},
): { launcher: ChildProcess; result: Promise<Result> } {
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
  const result = new Promise<Result>((resolve) => {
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
/** Value of a `--name=value` argument of `docker run`. */
const runOption = (prefix: string): string | undefined =>
  runArgs()
    .find((arg) => arg.startsWith(prefix))
    ?.slice(prefix.length);
const cliPid = (): number => Number(runOption("--label=dev.skript-ts.verify.pid="));

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 50));
  expect(condition()).toBe(true);
}
const running = (): Promise<void> =>
  until(() => existsSync(reportsDir()) && readdirSync(reportsDir()).some(hasLog));
const reportsDir = (): string => join(root, ".verify-container");
const hasLog = (name: string): boolean => existsSync(join(reportsDir(), name, "latest.log"));

describe("the container", () => {
  it("gets the project read-only, the limits, and only the variables it may see", async () => {
    // Names in --suites are checked before anything starts.
    mkdirSync(join(root, "examples", "behavior"), { recursive: true });
    writeFileSync(join(root, "examples", "behavior", "kit.behavior.ts"), "");
    const { result } = start({}, ["--engine", "--suites", "kit"], {
      SKRIPTTS_CF_TOKEN: "value-of-the-token",
      GITHUB_TOKEN: "other-secret",
      SKRIPT_TS_CONTAINER_MEMORY: "2g",
    });
    expect((await result).code).toBe(0);

    const args = runArgs();
    expect(args).toEqual(
      expect.arrayContaining([
        "--rm",
        "--init",
        "--interactive",
        "--pull=never",
        "--memory=2g",
        "--memory-swap=2g",
        "--label=dev.skript-ts.verify=run",
        `--label=dev.skript-ts.verify.host=${hostname()}`,
        `--mount=type=bind,"source=${root}",target=/host/project,readonly`,
      ]),
    );
    const [report] = readdirSync(reportsDir());
    expect(report).toMatch(/^\d{14}-engine-\d+$/);
    expect(args.filter((arg) => arg.startsWith("--mount=")).slice(1)).toEqual([
      `--mount=type=bind,"source=${join(reportsDir(), report as string)}",target=/host/reports`,
      expect.stringMatching(
        /^--mount=type=volume,source=skript-ts-verify-server-[0-9a-f]{16},target=\/host\/server-files$/,
      ),
    ]);
    // Nothing published, and no value on a command line.
    expect(args.filter((arg) => /^(-p|--publish|--network|--privileged)/.test(arg))).toEqual([]);
    expect(args.filter((arg) => arg.startsWith("--env"))).toEqual(["--env=SKRIPTTS_CF_TOKEN"]);
    expect(JSON.stringify(calls())).not.toMatch(/value-of-the-token|other-secret/);

    const image = args.findIndex((arg) => /^ghcr\.io\/.*:[0-9a-f]{16}$/.test(arg));
    expect(args.slice(image + 1)).toEqual([
      "node",
      "/host/project/src/cli/container-entry.ts",
      root,
      "--engine",
      "--suites",
      "kit",
    ]);
  });

  it.each([
    [0, 0],
    [1, 1],
    [2, 2],
    // Docker's own: could not run it, command not found, killed.
    [125, 2],
    [127, 2],
    [137, 2],
  ])("ending with %i makes the CLI end with %i", async (code, expected) => {
    const res = await start({ run: { code } }).result;
    expect(res.code).toBe(expected);
    expect(res.stderr.includes("Server logs of this run: .verify-container/")).toBe(code !== 0);
  });
});

describe("--json", () => {
  const failure = (stdout: string): unknown =>
    (JSON.parse(stdout) as { stages: { errors: string[] }[] }).stages[0]?.errors[0];

  it("passes the result of the container on as it is", async () => {
    const stdout = '{"ok": false}\n';
    expect(await start({ run: { code: 1, stdout } }, ["--json"]).result).toMatchObject({
      code: 1,
      stdout,
    });
  });

  it("reports a container that ended without a result", async () => {
    const res = await start({ run: { code: 125 } }, ["--json"]).result;
    expect(res.code).toBe(2);
    expect(JSON.parse(res.stdout)).toMatchObject({
      command: "verify",
      mode: "skript",
      ok: false,
      stages: [{ name: "Container", status: "failed" }],
    });
    expect(failure(res.stdout)).toContain("ended without a result (exit code 125");
  });

  it("reports an image that cannot be built", async () => {
    const res = await start({ build: 1 }, ["--json"]).result;
    expect(res.code).toBe(2);
    expect(failure(res.stdout)).toContain("no space left on device");
    expect(callsOf("run")).toEqual([]);
  });
});

describe("interrupting", () => {
  it.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ] as const)("%s closes the container's stdin and exits with %i", async (signal, code) => {
    const { result } = start({ run: { until: "stdin closes" } });
    await running();
    process.kill(cliPid(), signal);
    const res = await result;
    expect(res.code).toBe(code);
    expect(res.stderr).toContain("Interrupted");
    expect(callsOf("stdin closed")).toHaveLength(1);
    expect(callsOf("rm")).toEqual([]);
  });

  it.each(["CLI", "launcher"])("a killed %s closes the container's stdin, too", async (which) => {
    const { launcher } = start({ run: { until: "stdin closes" } });
    await running();
    process.kill(which === "CLI" ? cliPid() : (launcher.pid as number), "SIGKILL");
    await until(() => callsOf("stdin closed").length === 1);
  });

  it("removes a container that stays, and says so when that fails", async () => {
    const { result } = start({
      run: { until: "killed" },
      rm: { code: 1, stderr: "permission denied" },
    });
    await running();
    process.kill(cliPid(), "SIGINT");
    const res = await result;
    expect(res.code).toBe(130);
    const name = runOption("--name=") as string;
    expect(name).toMatch(new RegExp(`^skript-ts-verify-${cliPid()}-[0-9a-f]{6}$`));
    expect(callsOf("rm")).toEqual([["rm", "--force", name]]);
    expect(res.stderr).toContain("Could not remove the container (permission denied)");
    expect(res.stderr).toContain(`docker rm --force ${name}`);
  }, 15_000);
});

describe("cleaning up", () => {
  it("removes only containers of this tool and machine whose CLI is gone", async () => {
    const { result } = start({
      ps: [`dead ${DEAD_PID}`, `alive ${process.pid}`, "unlabelled ", "odd pid"],
    });
    expect((await result).code).toBe(0);
    expect(callsOf("ps")).toEqual([
      [
        "ps",
        "--all",
        "--filter=label=dev.skript-ts.verify=run",
        `--filter=label=dev.skript-ts.verify.host=${hostname()}`,
        '--format={{.ID}} {{.Label "dev.skript-ts.verify.pid"}}',
      ],
    ]);
    expect(callsOf("rm")).toEqual([["rm", "--force", "dead"]]);
    // The complete list: no prune, no other removal.
    expect(calls().map((args) => args.slice(0, args[0] === "run" ? 1 : 2))).toEqual([
      ["version", "--format"],
      ["ps", "--all"],
      ["rm", "--force"],
      ["image", "inspect"],
      ["volume", "create"],
      ["run"],
    ]);
  });

  it("drops the oldest logs of ended runs and nothing else", async () => {
    const ended = Array.from(
      { length: 12 },
      (_, i) => `202601010000${String(i).padStart(2, "0")}-skript-${DEAD_PID}`,
    );
    const others = [
      `20250101000000-engine-${process.pid}`, // still running
      `20250101000000-notes-${DEAD_PID}`,
      `mine-${DEAD_PID}`,
      "notes",
    ];
    for (const name of [...ended, ...others]) {
      mkdirSync(join(reportsDir(), name), { recursive: true });
    }
    expect((await start({}).result).code).toBe(0);
    const left = readdirSync(reportsDir()).filter((name) => !hasLog(name));
    // Nine, and the new one makes ten.
    expect(left.sort()).toEqual([...ended.slice(3), ...others].sort());
  });

  it("keeps the logs of a run when build/ is deleted meanwhile", async () => {
    mkdirSync(join(root, "build"));
    const { result } = start({ run: { until: "stdin closes" } });
    await running();
    rmSync(join(root, "build"), { recursive: true });
    process.kill(cliPid(), "SIGINT");
    expect((await result).code).toBe(130);
    expect(readdirSync(reportsDir()).filter(hasLog)).toHaveLength(1);
  });
});
