import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { setupGateFixture } from "./gate-fixture.js";

const { fx, cache, put, gate, change } = setupGateFixture();

// Each test runs the whole script, some twice: slow on a busy machine.
describe("gate.sh", { timeout: 60_000 }, () => {
  /** The files of the checkout and the server as `verify` finds them. */
  const seen = (): string[] => readFileSync(join(fx.temp, "seen"), "utf8").trim().split("\n");

  it("verifies in a checkout and on a server without leftovers", () => {
    change("one");
    const first = gate();
    expect(first.stderr).toContain("recorded local/verify");
    expect(readdirSync(cache("runs"))).toEqual([]);
    expect(fx.git(fx.clone, "worktree", "list").split("\n")).toHaveLength(1);
    const stale = [
      "server-skript/world/level.dat",
      "server-skript/plugins/old.jar",
      "server-skript/plugins/Skript/scripts/old.sk",
      "server-skript/plugins/skript-ts/data/old.json",
    ];
    const downloads = [
      "server-skript/paper.jar",
      "server-skript/libraries/a.jar",
      "server-skript/plugins/Skript.jar",
    ];
    for (const file of [...stale, ...downloads]) put(cache(file));
    change("two");
    expect(gate().stderr).toContain("recorded local/verify");
    const files = seen().map((file) => file.replace(/^\.\//, "tree/"));
    expect(files).toContain("tree/docs/two.md");
    expect(files.filter((file) => file.startsWith("tree/build/"))).toEqual([]);
    expect(files.filter((file) => stale.includes(file))).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(downloads));
  });

  it("downloads the engine libraries once, and takes only those listed", () => {
    fx.script(
      join(fx.clone, "engine/fetch-libs.sh"),
      `cd engine; echo libs/*.jar >>"${fx.temp}/libs"; touch libs/listed.jar`,
    );
    fx.script(join(fx.clone, "engine/build.sh"), "");
    fx.script(join(fx.clone, "engine/test.sh"), "");
    const sum = createHash("sha512").update("").digest("hex");
    put(join(fx.clone, "engine/libs/listed.jar.sha512"), `${sum}\n`);
    fx.commit(fx.clone, "engine");
    expect(gate().status).toBe(0);
    put(cache("libs/unlisted.jar"));
    change("two");
    expect(gate().status).toBe(0);
    put(cache("libs/listed.jar"), "broken");
    change("three");
    expect(gate().status).toBe(0);
    expect(readFileSync(cache("libs/listed.jar"), "utf8")).toBe("");
    const before = readFileSync(join(fx.temp, "libs"), "utf8");
    expect(before).toBe("libs/*.jar\nlibs/listed.jar\nlibs/*.jar\n");
  });

  it("builds the engine once, and not while it has the server", () => {
    fx.script(
      join(fx.temp, "bin/node"),
      `case "$1 $2" in
        *verify-plan.ts*) echo 'plan=[{"mode":"engine","suites":"kit"}]' >>"$GITHUB_OUTPUT" ;;
      esac`,
    );
    fx.script(join(fx.clone, "engine/fetch-libs.sh"), "touch engine/libs/listed.jar");
    fx.script(
      join(fx.clone, "engine/build.sh"),
      `mkdir -p engine/build; touch engine/build/skript-ts.jar
       echo "build $(ls "${cache("queue/server")}" 2>/dev/null)" >>"${fx.temp}/builds"`,
    );
    fx.script(join(fx.clone, "engine/test.sh"), "");
    put(join(fx.clone, ".github/scripts/verify-engine.env"));
    // The checks of this commit build it themselves, those of the next do not.
    fx.commit(fx.clone, "engine");
    expect(gate().stderr).toContain("recorded local/verify");
    expect(readFileSync(join(fx.temp, "builds"), "utf8")).toBe("build \n");
    fx.git(fx.clone, "push", "-q", "origin", "HEAD:main");
    change("two");
    expect(gate().stderr).toContain("recorded local/verify");
    expect(readFileSync(join(fx.temp, "builds"), "utf8")).toBe("build \nbuild \n");
  });

  it("stops the push and records nothing when the review finds a Crit", () => {
    fx.script(
      join(fx.temp, "bin/node"),
      `case "$1 $2" in
        *verify-plan.ts*) echo 'plan=[]' >>"$GITHUB_OUTPUT" ;;
        *cli.ts*) exit 1 ;;
      esac`,
    );
    change("one");
    put(join(fx.temp, "body.md"), "body");
    const { status, stderr } = gate({ PR_BODY_FILE: join(fx.temp, "body.md") });
    expect(stderr).toContain("ai-review: Crit found");
    expect(status).toBe(1);
    expect(readFileSync(join(fx.temp, "gh.log"), "utf8")).not.toContain("statuses");
  });

  it("does not sign the merge it tests", () => {
    change("one");
    fx.git(fx.clone, "config", "commit.gpgsign", "true");
    fx.git(fx.clone, "config", "gpg.program", "false");
    const { status, stderr } = gate();
    expect(stderr).toContain("recorded local/gate");
    expect(status).toBe(0);
  });

  it("tells a conflict from another reason why the merge fails", () => {
    change("one");
    // No identity to commit with.
    fx.env.EMAIL = "";
    writeFileSync(join(fx.temp, "gitconfig"), "[user]\nuseConfigOnly = true\n");
    const failed = gate();
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain("could not merge");
    expect(failed.stderr).not.toContain("conflicts with main");

    writeFileSync(join(fx.temp, "gitconfig"), "[user]\nname = t\nemail = t@example.invalid\n");
    writeFileSync(join(fx.clone, "file"), "topic");
    fx.commit(fx.clone, "topic");
    fx.git(fx.clone, "checkout", "-q", "main");
    writeFileSync(join(fx.clone, "file"), "main");
    fx.commit(fx.clone, "main");
    fx.git(fx.clone, "push", "-q", "origin", "main");
    fx.git(fx.clone, "checkout", "-q", "topic");
    const conflict = gate();
    expect(conflict.status).toBe(1);
    expect(conflict.stderr).toContain("conflicts with main; merge main first");
  });

  it("stops before the gates when the pull request body cannot be read", () => {
    change("one");
    for (const file of ["nope.md", "nope/body.md", "docs"]) {
      const { status, stderr } = gate({ PR_BODY_FILE: file });
      expect(status).toBe(1);
      expect(stderr).toContain(`cannot read the pull request body ${file}`);
    }
    expect(existsSync(join(fx.temp, "gh.log"))).toBe(false);
  });
});
