import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
import {
  packageNameForDir,
  scaffoldPackageJson,
  scaffoldProject,
  SKRIPT_TS_DEPENDENCY,
} from "../src/cli/init.js";

const root = join(import.meta.dirname, "..");
const cliPath = join(root, "src/cli.ts");
const tsxLoader = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;

let temp = "";
afterEach(() => {
  if (temp !== "") rmSync(temp, { recursive: true, force: true });
  temp = "";
});

function makeTemp(): string {
  temp = mkdtempSync(join(tmpdir(), "skript-init-"));
  return temp;
}

function runCli(args: string[]) {
  return spawnSync(process.execPath, ["--import", tsxLoader, cliPath, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 120_000,
  });
}

describe("skript-ts init scaffold", () => {
  it("creates a minimal project: package.json, tsconfig, sample script, .gitignore", () => {
    const dir = join(makeTemp(), "my-server-scripts");
    const res = scaffoldProject(dir);
    expect(res.created).toEqual(["package.json", "tsconfig.json", ".gitignore", "src/hello.ts"]);
    expect(res.skipped).toEqual([]);

    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
      name: string;
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.name).toBe("my-server-scripts");
    expect(pkg.dependencies["skript-ts"]).toBe(SKRIPT_TS_DEPENDENCY);
    // Not on npm: the scaffold depends on a sibling checkout (see src/cli/init.ts).
    expect(SKRIPT_TS_DEPENDENCY).toBe("file:../skript-ts");
    expect(pkg.scripts["build"]).toContain("skript-ts build");
    expect(pkg.scripts["watch"]).toContain("skript-ts watch");
    expect(pkg.devDependencies["typescript"]).toBeDefined();

    const tsconfig = JSON.parse(readFileSync(join(dir, "tsconfig.json"), "utf8")) as {
      include: string[];
    };
    expect(tsconfig.include).toEqual(["src"]);

    const sample = readFileSync(join(dir, "src/hello.ts"), "utf8");
    expect(sample).toContain("onJoin");
    expect(sample).toContain('command("hello"');

    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toContain("node_modules/");
  });

  it("never overwrites an existing file and reports what it left", () => {
    const dir = makeTemp();
    writeFileSync(join(dir, "package.json"), '{"name":"mine"}\n');
    const res = scaffoldProject(dir);
    expect(res.skipped).toEqual(["package.json"]);
    expect(res.created).toEqual(["tsconfig.json", ".gitignore", "src/hello.ts"]);
    expect(readFileSync(join(dir, "package.json"), "utf8")).toBe('{"name":"mine"}\n');
  });

  it("derives a package-safe name from the folder", () => {
    expect(packageNameForDir("/tmp/My Cool Proj!")).toBe("my-cool-proj");
    expect(packageNameForDir("/tmp/.hidden")).toBe("hidden");
    expect(packageNameForDir("/")).toBe("skript-ts-project");
    expect(JSON.parse(scaffoldPackageJson("/tmp/OK_Name"))["name"]).toBe("ok_name");
  });

  it("the CLI scaffolds into a named folder and is idempotent (--json)", () => {
    const dir = join(makeTemp(), "fresh");
    const first = runCli(["init", dir, "--json"]);
    expect(first.status, first.stderr).toBe(0);
    const out = JSON.parse(first.stdout) as {
      command: string;
      ok: boolean;
      created: string[];
      skipped: string[];
    };
    expect(out).toMatchObject({ command: "init", ok: true });
    expect(out.created).toHaveLength(4);
    expect(existsSync(join(dir, "src/hello.ts"))).toBe(true);

    const second = runCli(["init", dir, "--json"]);
    expect(second.status, second.stderr).toBe(0);
    const out2 = JSON.parse(second.stdout) as { created: string[]; skipped: string[] };
    expect(out2.created).toEqual([]);
    expect(out2.skipped).toHaveLength(4);
  });

  it("names what a preserved package.json is missing", () => {
    const dir = makeTemp();
    writeFileSync(join(dir, "package.json"), '{"name":"mine","scripts":{"build":"echo hi"}}\n');
    const res = scaffoldProject(dir);
    expect(res.skipped).toContain("package.json");
    expect(res.missing).toEqual([
      "dependencies.skript-ts",
      "devDependencies.typescript",
      "scripts.watch",
      "scripts.typecheck",
    ]);
    // A complete package.json (the scaffold's own) misses nothing.
    const fresh = join(makeTemp(), "complete");
    scaffoldProject(fresh);
    const again = scaffoldProject(fresh);
    expect(again.missing).toEqual([]);
    // The other dependency section counts too: skript-ts installed
    // with -D, typescript in dependencies — nothing is missing, and
    // reporting it would duplicate the entries.
    const swapped = makeTemp();
    writeFileSync(
      join(swapped, "package.json"),
      JSON.stringify({
        name: "mine",
        devDependencies: { "skript-ts": "file:../skript-ts" },
        dependencies: { typescript: "^7.1.2" },
        scripts: { build: "skript-ts build", watch: "skript-ts watch", typecheck: "tsc --noEmit" },
      }),
    );
    expect(scaffoldProject(swapped).missing).toEqual([]);
  });

  it("the scaffolded sample typechecks and transforms (no server started)", () => {
    const dir = join(makeTemp(), "proj");
    scaffoldProject(dir);
    // Resolve "skript-ts" the way an installed package would: from a
    // built dist. It goes into a package of its own, as the launcher
    // prefers a dist/ of the checkout, which other tests start the CLI
    // from at the same time.
    const pkg = join(temp, "skript-ts");
    mkdirSync(pkg);
    for (const name of readdirSync(root)) {
      if (![".git", "bin", "dist"].includes(name)) symlinkSync(join(root, name), join(pkg, name));
    }
    // A copy: Node resolves links, and the launcher looks next to itself.
    cpSync(join(root, "bin"), join(pkg, "bin"), { recursive: true });
    const tscBin = join(root, "node_modules/typescript/bin/tsc");
    const built0 = spawnSync(
      process.execPath,
      [tscBin, "-p", "tsconfig.build.json", "--outDir", join(pkg, "dist")],
      { cwd: root, encoding: "utf8", timeout: 300_000 },
    );
    expect(built0.status, built0.stdout + built0.stderr).toBe(0);
    mkdirSync(join(dir, "node_modules"), { recursive: true });
    symlinkSync(pkg, join(dir, "node_modules/skript-ts"), "dir");
    const checked = spawnSync(process.execPath, [tscBin, "--noEmit", "-p", "tsconfig.json"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 180_000,
    });
    expect(checked.status, checked.stdout + checked.stderr).toBe(0);
    const built = spawnSync(
      process.execPath,
      [join(pkg, "bin/skript-ts.mjs"), "build", "--src", "src"],
      { cwd: dir, encoding: "utf8", timeout: 180_000 },
    );
    expect(built.status, built.stdout + built.stderr).toBe(0);
    const sk = readFileSync(join(dir, "build/hello.sk"), "utf8");
    expect(sk).toContain("on join:");
    expect(existsSync(join(dir, "build/hello.ir.json"))).toBe(true);
  }, 600_000);

  it("init without a folder scaffolds the current directory", () => {
    const dir = makeTemp();
    const res = spawnSync(process.execPath, ["--import", tsxLoader, cliPath, "init", "--json"], {
      cwd: dir,
      encoding: "utf8",
      timeout: 120_000,
    });
    expect(res.status, res.stderr).toBe(0);
    expect(existsSync(join(dir, "package.json"))).toBe(true);
  });
});
