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
