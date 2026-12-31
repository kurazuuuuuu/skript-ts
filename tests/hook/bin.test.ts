import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { root, setupHookFixture } from "./fixture.js";

const fx = setupHookFixture();

describe("bin/skript-ts.mjs", () => {
  it("passes the arguments and the exit code on", () => {
    const launcher = join(fx.temp, "bin/skript-ts.mjs");
    mkdirSync(join(fx.temp, "bin"));
    copyFileSync(join(root, "bin/skript-ts.mjs"), launcher);
    const cli = "console.log(process.argv.slice(2).join()); process.exit(3);";
    mkdirSync(join(fx.temp, "dist"));
    writeFileSync(join(fx.temp, "dist/cli.js"), cli);
    const run = (file: string, ...args: string[]) =>
      spawnSync(process.execPath, [file, ...args], { encoding: "utf8" });
    const built = run(launcher, "verify", "--engine");
    expect([built.stdout, built.status]).toEqual(["verify,--engine\n", 3]);
    // From source.
    const source = run(join(root, "bin/skript-ts.mjs"), "nope", "--engine");
    expect(source.stderr).toContain("unknown command: nope");
    expect(source.status).toBe(2);
  });
});
