import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { root, setupHookFixture } from "./fixture.js";

const fx = setupHookFixture();

describe("gate.sh", () => {
  const cache = (path: string): string => join(fx.temp, "cache", path);
  const put = (file: string, text = ""): void => {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
  };
  /** The files of the checkout and the server as `verify` finds them. */
  const seen = (): string[] => readFileSync(join(fx.temp, "seen"), "utf8").trim().split("\n");
  const gate = (extra: NodeJS.ProcessEnv = {}) =>
    spawnSync("bash", [join(root, ".githooks/gate.sh"), "HEAD"], {
      cwd: fx.clone,
      env: {
        ...fx.env,
        PATH: `${join(fx.temp, "bin")}:${process.env.PATH}`,
        SKRIPT_TS_GATE_DIR: join(fx.temp, "cache"),
        SKRIPT_TS_JDK: join(fx.temp, "jdk"),
        PR_BODY_FILE: "",
        PR_TITLE: "",
        ...extra,
      },
      encoding: "utf8",
    });
  const change = (name: string): void => {
    put(join(fx.clone, `docs/${name}.md`));
    fx.commit(fx.clone, name);
  };

  beforeEach(() => {
    fx.script(
      join(fx.temp, "bin/gh"),
      `echo "$@" >>"${fx.temp}/gh.log"; [ "$1" != repo ] || echo owner/repo; [ "$1" != pr ] || echo '{}'`,
    );
    // The checks before `verify` may build something, too.
    fx.script(join(fx.temp, "bin/pnpm"), "mkdir -p build && touch build/example.zip");
    // Plans one suite, and lists what is there when `verify` starts.
    fx.script(
      join(fx.temp, "bin/node"),
      `case "$1 $2" in
        *verify-plan.ts*) echo 'plan=[{"mode":"skript","suites":"kit"}]' >>"$GITHUB_OUTPUT" ;;
        *" verify") find . "${fx.temp}/cache/server-skript" -type f | sed "s|^${fx.temp}/cache/||" >"${fx.temp}/seen" ;;
      esac`,
    );
    fx.script(join(fx.temp, "jdk/bin/java"), "");
    fx.script(join(fx.clone, ".github/scripts/verify-sandbox.sh"), 'mkdir -p "$SANDBOX_DIR"');
    put(join(fx.clone, ".gitignore"), "build/\ndist/\nnode_modules/\nengine/libs/*.jar\n");
    put(join(fx.clone, "engine/libs/listed.jar.sha512"));
    fx.commit(fx.clone, "sandbox");
    fx.git(fx.clone, "push", "-q", "origin", "main");
    fx.git(fx.clone, "checkout", "-q", "-b", "topic");
  });

  it("verifies in a checkout and on a server without leftovers", () => {
    change("one");
    const first = gate();
    expect(first.stderr).toContain("recorded local/verify");
    const stale = [
      "tree/build/example.zip",
      "tree/dist/cli.js",
      "tree/engine/build/classes/Old.class",
      "tree/engine/libs/unlisted.jar",
      "tree/node_modules/old/index.js",
      "server-skript/world/level.dat",
      "server-skript/plugins/old.jar",
      "server-skript/plugins/Skript/scripts/old.sk",
      "server-skript/plugins/skript-ts/data/old.json",
    ];
    const downloads = [
      "tree/engine/libs/listed.jar",
      "server-skript/paper.jar",
      "server-skript/libraries/a.jar",
      "server-skript/plugins/Skript.jar",
    ];
    for (const file of [...stale, ...downloads]) put(cache(file));
    change("two");
    expect(gate().stderr).toContain("recorded local/verify");
    const files = seen().map((file) => file.replace(/^\.\//, "tree/"));
    expect(files).toContain("tree/docs/two.md");
    expect(files.filter((file) => stale.includes(file))).toEqual([]);
    expect(files).toEqual(expect.arrayContaining(downloads));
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
