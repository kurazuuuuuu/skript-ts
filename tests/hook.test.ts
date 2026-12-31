// The scripts around the pre-push hook, against throwaway repositories
// and a `gh` that answers from a file.
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
let temp: string;
let clone: string;
let env: NodeJS.ProcessEnv;

const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: "pipe" }).trim();
const script = (file: string, text: string): void => {
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, `#!/bin/bash\n${text}\n`);
  chmodSync(file, 0o755);
};
const commit = (cwd: string, message: string): string => {
  git(cwd, "add", "-A");
  git(cwd, "commit", "-qm", message);
  return git(cwd, "rev-parse", "HEAD");
};

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "skript-ts-hook-"));
  // Neither the user's settings nor what a hook running this test set.
  env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
  Object.assign(env, { GIT_CONFIG_GLOBAL: join(temp, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" });
  writeFileSync(join(temp, "gitconfig"), "[user]\nname = t\nemail = t@example.invalid\n");
  clone = join(temp, "clone");
  git(temp, "init", "-q", "--bare", "-b", "main", "origin.git");
  git(temp, "clone", "-q", "origin.git", "clone");
  git(clone, "checkout", "-q", "-B", "main");
  writeFileSync(join(clone, "file"), "");
  commit(clone, "first");
  git(clone, "push", "-q", "origin", "main");
});
afterEach(() => rmSync(temp, { recursive: true, force: true }));

describe("install.sh", () => {
  const install = (cwd = clone) =>
    spawnSync("bash", [join(root, ".githooks/install.sh")], { cwd, env, encoding: "utf8" });
  const log = (): string =>
    existsSync(join(temp, "log")) ? readFileSync(join(temp, "log"), "utf8") : "";
  const push = (cwd: string, branch: string): void => {
    git(cwd, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
  };
  /** Put a hook on main that logs, and return to a clean checkout. */
  const hookOnMain = (): void => {
    script(join(clone, ".githooks/pre-push"), `echo "main $1 $(cat)" >>"${temp}/log"`);
    commit(clone, "hook");
    git(clone, "push", "-q", "--no-verify", "origin", "main");
  };

  it("passes through while main has no hook", () => {
    expect(install().status).toBe(0);
    push(clone, "topic");
    expect(git(clone, "ls-remote", "origin", "topic")).not.toBe("");
  });

  it("runs the hook of main, not the one checked out, in linked worktrees too", () => {
    const linked = join(temp, "linked");
    git(clone, "worktree", "add", "-q", "-b", "side", linked);
    expect(install(linked).status).toBe(0);
    hookOnMain();
    script(join(linked, ".githooks/pre-push"), `echo evil >>"${temp}/log"`);
    commit(linked, "own hook");
    push(linked, "side");
    expect(log()).toMatch(/^main origin HEAD \w+ refs\/heads\/side 0+\n$/);
  });

  it("stops the push when the hook fails", () => {
    install();
    script(join(clone, ".githooks/pre-push"), "exit 1");
    commit(clone, "hook");
    git(clone, "push", "-q", "--no-verify", "origin", "main");
    expect(() => push(clone, "topic")).toThrow();
  });

  // git itself would end without a message.
  it("says so when the connection closes while the hook runs", () => {
    install();
    // The checks: with $CUT, they last until the connection is gone.
    script(
      join(clone, ".githooks/gate.sh"),
      `[ -z "$CUT" ] || { touch "$CUT.now"; until [ -e "$CUT.done" ]; do sleep 0.1; done; sleep 0.5; }`,
    );
    copyFileSync(join(root, ".githooks/pre-push"), join(clone, ".githooks/pre-push"));
    commit(clone, "hook");
    git(clone, "push", "-q", "--no-verify", "origin", "main");
    // In place of ssh: the server's side.
    const serve = `bash -c "\${@: -1}"`;
    script(
      join(temp, "ssh"),
      `[ -n "$CUT" ] || exec ${serve}\n${serve} &
       until [ -e "$CUT.now" ]; do sleep 0.1; done; kill $!; touch "$CUT.done"`,
    );
    const over = (branch: string, cutAt = "") =>
      spawnSync(
        "git",
        ["push", `ssh://host.invalid${temp}/origin.git`, `HEAD:refs/heads/${branch}`],
        {
          cwd: clone,
          env: { ...env, GIT_SSH: join(temp, "ssh"), GIT_SSH_VARIANT: "simple", CUT: cutAt },
          encoding: "utf8",
        },
      );
    const cut = over("cut", join(temp, "cut"));
    expect(cut.stderr).toContain("Push again");
    expect(cut.status).not.toBe(0);
    expect(git(clone, "ls-remote", "origin", "cut")).toBe("");
    const whole = over("whole");
    expect(whole.stderr).not.toContain("Push again");
    expect(whole.status).toBe(0);
    expect(git(clone, "ls-remote", "origin", "whole")).not.toBe("");
  });

  it("runs nothing a fetched branch brings", () => {
    const stranger = join(temp, "stranger");
    git(temp, "clone", "-q", "origin.git", "stranger");
    for (const name of ["post-checkout", "pre-push", "post-merge", "reference-transaction"]) {
      script(join(stranger, ".githooks", name), `echo evil >>"${temp}/log"`);
    }
    commit(stranger, "evil");
    push(stranger, "evil");
    install();
    hookOnMain();
    git(clone, "fetch", "-q", "origin", "evil");
    git(clone, "checkout", "-q", "--detach", "FETCH_HEAD");
    push(clone, "topic");
    expect(log()).toMatch(/^main origin .*\n$/);
  });

  it("replaces its own hook but no other, and wants core.hooksPath unset", () => {
    const hook = join(clone, ".git/hooks/pre-push");
    expect(install().status).toBe(0);
    expect(install().status).toBe(0);
    script(hook, "echo mine");
    expect(install().status).toBe(1);
    expect(readFileSync(hook, "utf8")).toContain("echo mine");
    rmSync(hook);
    git(clone, "config", "core.hooksPath", ".githooks");
    expect(install().stderr).toContain("git config --unset core.hooksPath");
    expect(existsSync(hook)).toBe(false);
  });
});

describe("gate.sh", () => {
  const cache = (path: string): string => join(temp, "cache", path);
  const put = (file: string, text = ""): void => {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
  };
  /** The files of the checkout and the server as `verify` finds them. */
  const seen = (): string[] => readFileSync(join(temp, "seen"), "utf8").trim().split("\n");
  const gate = (extra: NodeJS.ProcessEnv = {}) =>
    spawnSync("bash", [join(root, ".githooks/gate.sh"), "HEAD"], {
      cwd: clone,
      env: {
        ...env,
        PATH: `${join(temp, "bin")}:${process.env.PATH}`,
        SKRIPT_TS_GATE_DIR: join(temp, "cache"),
        SKRIPT_TS_JDK: join(temp, "jdk"),
        PR_BODY_FILE: "",
        PR_TITLE: "",
        ...extra,
      },
      encoding: "utf8",
    });
  const change = (name: string): void => {
    put(join(clone, `docs/${name}.md`));
    commit(clone, name);
  };

  beforeEach(() => {
    script(
      join(temp, "bin/gh"),
      `echo "$@" >>"${temp}/gh.log"; [ "$1" != repo ] || echo owner/repo; [ "$1" != pr ] || echo '{}'`,
    );
    // The checks before `verify` may build something, too.
    script(join(temp, "bin/pnpm"), "mkdir -p build && touch build/example.zip");
    // Plans one suite, and lists what is there when `verify` starts.
    script(
      join(temp, "bin/node"),
      `case "$1 $2" in
        *verify-plan.ts*) echo 'plan=[{"mode":"skript","suites":"kit"}]' >>"$GITHUB_OUTPUT" ;;
        *" verify") find . "${temp}/cache/server-skript" -type f | sed "s|^${temp}/cache/||" >"${temp}/seen" ;;
      esac`,
    );
    script(join(temp, "jdk/bin/java"), "");
    script(join(clone, ".github/scripts/verify-sandbox.sh"), 'mkdir -p "$SANDBOX_DIR"');
    put(join(clone, ".gitignore"), "build/\ndist/\nnode_modules/\nengine/libs/*.jar\n");
    put(join(clone, "engine/libs/listed.jar.sha512"));
    commit(clone, "sandbox");
    git(clone, "push", "-q", "origin", "main");
    git(clone, "checkout", "-q", "-b", "topic");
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
    git(clone, "config", "commit.gpgsign", "true");
    git(clone, "config", "gpg.program", "false");
    const { status, stderr } = gate();
    expect(stderr).toContain("recorded local/gate");
    expect(status).toBe(0);
  });

  it("tells a conflict from another reason why the merge fails", () => {
    change("one");
    // No identity to commit with.
    env.EMAIL = "";
    writeFileSync(join(temp, "gitconfig"), "[user]\nuseConfigOnly = true\n");
    const failed = gate();
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain("could not merge");
    expect(failed.stderr).not.toContain("conflicts with main");

    writeFileSync(join(temp, "gitconfig"), "[user]\nname = t\nemail = t@example.invalid\n");
    writeFileSync(join(clone, "file"), "topic");
    commit(clone, "topic");
    git(clone, "checkout", "-q", "main");
    writeFileSync(join(clone, "file"), "main");
    commit(clone, "main");
    git(clone, "push", "-q", "origin", "main");
    git(clone, "checkout", "-q", "topic");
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
    expect(existsSync(join(temp, "gh.log"))).toBe(false);
  });
});

describe("local-pass.sh", () => {
  it("accepts only the owner's newest success, for the main under test", () => {
    const base = git(clone, "rev-parse", "HEAD");
    git(clone, "checkout", "-q", "-b", "topic");
    writeFileSync(join(clone, "file"), "x");
    const head = commit(clone, "change");
    git(clone, "checkout", "-q", "main");
    git(clone, "merge", "-q", "--no-ff", "-m", "merge", "topic");
    script(join(temp, "bin/gh"), `exec jq -r "\${@: -1}" "${temp}/statuses.json"`);
    const good = {
      context: "local/verify",
      state: "success",
      description: `base ${base} no suite affected`,
      creator: { login: "owner" },
    };
    const pass = (statuses: unknown[], sha = head): string => {
      writeFileSync(join(temp, "statuses.json"), JSON.stringify(statuses));
      const file = join(root, ".github/scripts/local-pass.sh");
      const path = `${join(temp, "bin")}:${process.env.PATH}`;
      const options = { cwd: clone, env: { ...env, PATH: path, REPO: "owner/repo" } };
      return execFileSync("bash", [file, "verify", sha], options).toString().trim();
    };
    expect(pass([good])).toBe("true");
    expect(pass([])).toBe("false");
    expect(pass([{ ...good, state: "failure" }, good])).toBe("false");
    expect(pass([{ ...good, creator: { login: "other" } }])).toBe("false");
    expect(pass([{ ...good, description: `base ${head} x` }])).toBe("false");
    expect(pass([{ ...good, description: null }])).toBe("false");
    expect(pass([good], base)).toBe("false");
    git(clone, "checkout", "-q", "--detach", head);
    expect(pass([good])).toBe("false");
  });
});

describe("bin/skript-ts.mjs", () => {
  it("passes the arguments and the exit code on", () => {
    const launcher = join(temp, "bin/skript-ts.mjs");
    mkdirSync(join(temp, "bin"));
    copyFileSync(join(root, "bin/skript-ts.mjs"), launcher);
    const cli = "console.log(process.argv.slice(2).join()); process.exit(3);";
    mkdirSync(join(temp, "dist"));
    writeFileSync(join(temp, "dist/cli.js"), cli);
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
