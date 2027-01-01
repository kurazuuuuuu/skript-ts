// In Skript mode "no errors" says nothing about a script that never got
// to the server, so the load check counts them, as it does for the engine.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { type BuiltScript, deployScripts } from "../../src/cli/project.js";
import { setupCliEntryFixture } from "./fixture.js";

const fixture = setupCliEntryFixture();

it("passes when Skript loaded every script of the build that it does not skip", () => {
  const { status, failed, output, properties } = fixture.verifySkriptLoad(1);
  expect(failed, output).toEqual([]);
  expect(status).toBe(0);
  expect(output).toContain("Skript: 1 script, 0 errors");
  // Before the start, with the other settings as they were.
  expect(properties).toBe("level-seed=1\nview-distance=4\nspawn-protection=0\n");
}, 120_000);

it("fails when Skript loaded fewer, although it reports no error", () => {
  const { status, failed, output } = fixture.verifySkriptLoad(0);
  expect(failed, output).toEqual(["Load check"]);
  expect(status).not.toBe(0);
  expect(output).toContain("Skript loaded 0 scripts (expected 1");
}, 120_000);

it("deploys every script that has a .sk file, and removes what it deployed before", () => {
  const temp = fixture.newTemp();
  const serverScriptsDir = join(temp, "scripts");
  const built = (rel: string, engineOnly = false): BuiltScript => {
    const skPath = join(temp, "out", rel);
    mkdirSync(join(skPath, ".."), { recursive: true });
    if (!engineOnly) writeFileSync(skPath, `# ${rel}`);
    return { rel, engineOnly, skPath: engineOnly ? null : skPath } as BuiltScript;
  };
  mkdirSync(serverScriptsDir);
  writeFileSync(join(serverScriptsDir, "own.sk"), "# by hand");
  const first = [built("a.sk"), built("sub/b.sk"), built("c.sk"), built("engine.sk", true)];
  expect(deployScripts({ scripts: first, serverScriptsDir })).toEqual({
    deployed: ["a.sk", "sub/b.sk", "c.sk"],
    removed: [],
  });
  for (const rel of ["a.sk", "sub/b.sk", "c.sk"]) {
    expect(readFileSync(join(serverScriptsDir, rel), "utf8")).toBe(`# ${rel}`);
  }
  expect(existsSync(join(serverScriptsDir, "engine.sk"))).toBe(false);
  // The next build has one script less, and one for the engine alone now.
  const next = [built("a.sk"), built("c.sk", true)];
  expect(deployScripts({ scripts: next, serverScriptsDir }).removed).toEqual(["sub/b.sk", "c.sk"]);
  expect(
    readdirSync(serverScriptsDir)
      .filter((name) => name.endsWith(".sk"))
      .sort(),
  ).toEqual(["a.sk", "own.sk"]);
});
