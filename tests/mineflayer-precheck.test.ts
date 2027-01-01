// `verify` resolves mineflayer once, before the server boots:
// without the optional peer dependency it must stop with the
// install command instead of failing every behavior suite in
// turn, after the server already started (#103). Exercised from
// a copy of the checkout whose node_modules has no mineflayer
// entry, so the result does not depend on what this checkout
// happens to have installed.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

let temp = "";
afterEach(() => {
  if (temp !== "") rmSync(temp, { recursive: true, force: true });
  temp = "";
});

/** A copy of the checkout (node_modules filtered) and a project with one suite. */
function makePackage(withMineflayer: boolean): { pkg: string; project: string } {
  temp = mkdtempSync(join(tmpdir(), "skript-ts-precheck-"));
  const pkg = join(temp, "pkg");
  mkdirSync(join(pkg, "node_modules"), { recursive: true });
  for (const name of readdirSync(root)) {
    if ([".git", "bin", "dist", "build", "node_modules", "server", "src"].includes(name)) continue;
    symlinkSync(join(root, name), join(pkg, name));
  }
  // A copy, not a link: Node resolves symlinked modules to their
  // real path, which would find this checkout's mineflayer again.
  cpSync(join(root, "src"), join(pkg, "src"), { recursive: true });
  for (const name of readdirSync(join(root, "node_modules"))) {
    if (name === "mineflayer" && !withMineflayer) continue;
    symlinkSync(join(root, "node_modules", name), join(pkg, "node_modules", name));
  }
  const project = join(temp, "project");
  mkdirSync(join(project, "examples", "behavior"), { recursive: true });
  writeFileSync(
    join(project, "examples", "behavior", "kit.behavior.ts"),
    "export default async () => {};\n",
  );
  writeFileSync(
    join(project, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        types: ["node"],
        typeRoots: [join(pkg, "node_modules", "@types")],
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        allowImportingTsExtensions: true,
      },
      include: ["examples"],
    }),
  );
  const api = JSON.stringify(join(pkg, "src/index.ts"));
  writeFileSync(
    join(project, "examples", "hello.ts"),
    `import { script } from ${api};\nexport const hello = script();\n`,
  );
  return { pkg, project };
}

function runVerify(pkg: string, cwd: string, extra: string[] = []) {
  return spawnSync(
    process.execPath,
    [
      "--import",
      tsxLoader,
      join(pkg, "src/cli.ts"),
      "verify",
      "--no-container",
      "--server-dir",
      join(temp, "server"),
      "--out",
      join(temp, "out"),
      ...extra,
    ],
    { cwd, encoding: "utf8", timeout: 120_000, env: { ...process.env } },
  );
}

function runBuild(pkg: string, cwd: string) {
  return spawnSync(
    process.execPath,
    [
      "--import",
      tsxLoader,
      join(pkg, "src/cli.ts"),
      "build",
      "--src",
      "examples",
      "--out",
      join(temp, "build-out"),
    ],
    { cwd, encoding: "utf8", timeout: 120_000, env: { ...process.env } },
  );
}

describe("verify without mineflayer", () => {
  it("stops before the server starts, naming the install command", () => {
    const { pkg, project } = makePackage(false);
    const res = runVerify(pkg, project);
    const output = res.stdout + res.stderr;
    expect(res.status).not.toBe(0);
    expect(output).toContain("mineflayer is not installed, and behavior tests need it");
    expect(output).toContain("pnpm add -D mineflayer");
    expect(output).not.toContain("Server start");
    expect(output).not.toContain("Type check");
    // --json still gets its one result document.
    const jsonRun = runVerify(pkg, project, ["--json"]);
    const parsed = JSON.parse(jsonRun.stdout) as {
      ok: boolean;
      stages: { name: string; status: string; errors?: string[] }[];
    };
    expect(parsed.ok).toBe(false);
    expect(parsed.stages[0]).toMatchObject({ name: "Behavior tests", status: "failed" });
    expect(parsed.stages[0]?.errors?.[0]).toContain("pnpm add -D mineflayer");
  }, 180_000);

  it("does not stop verify when no suite will run (--no-behavior / empty --suites)", () => {
    const { pkg, project } = makePackage(false);
    for (const extra of [["--no-behavior"], ["--suites", ""]]) {
      const res = runVerify(pkg, project, extra);
      const output = res.stdout + res.stderr;
      expect(output).not.toContain("mineflayer is not installed");
      // Past the resolution the stages run; this project has no
      // server jar, so the run ends at Server start.
      expect(output).toContain("Server start");
    }
  }, 180_000);

  it("does not stop `build`, which never connects a bot", () => {
    const { pkg, project } = makePackage(false);
    const res = runBuild(pkg, project);
    expect(res.status, res.stdout + res.stderr).toBe(0);
    expect(existsSync(join(temp, "build-out", "hello.ir.json"))).toBe(true);
  }, 180_000);

  it("proceeds when mineflayer is installed", () => {
    const { pkg, project } = makePackage(true);
    const res = runVerify(pkg, project);
    const output = res.stdout + res.stderr;
    expect(output).not.toContain("mineflayer is not installed");
    // Past the mineflayer resolution the stages run; this project
    // has no server jar, so the run ends at Server start.
    expect(output).toContain("Type check");
    expect(output).toContain("Server start");
  }, 180_000);
});
