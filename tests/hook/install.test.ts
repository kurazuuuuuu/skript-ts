// The scripts around the pre-push hook, against throwaway repositories
// and a `gh` that answers from a file.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { root, setupHookFixture } from "./fixture.js";

const fx = setupHookFixture();

describe("install.sh", () => {
  const install = (cwd = fx.clone) =>
    spawnSync("bash", [join(root, ".githooks/install.sh")], { cwd, env: fx.env, encoding: "utf8" });
  const log = (): string =>
    existsSync(join(fx.temp, "log")) ? readFileSync(join(fx.temp, "log"), "utf8") : "";
  const push = (cwd: string, branch: string): void => {
    fx.git(cwd, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
  };
  /** Put a hook on main that logs, and return to a clean checkout. */
  const hookOnMain = (): void => {
    fx.script(join(fx.clone, ".githooks/pre-push"), `echo "main $1 $(cat)" >>"${fx.temp}/log"`);
    fx.commit(fx.clone, "hook");
    fx.git(fx.clone, "push", "-q", "--no-verify", "origin", "main");
  };

  it("passes through while main has no hook", () => {
    expect(install().status).toBe(0);
    push(fx.clone, "topic");
    expect(fx.git(fx.clone, "ls-remote", "origin", "topic")).not.toBe("");
  });

  it("runs the hook of main, not the one checked out, in linked worktrees too", () => {
    const linked = join(fx.temp, "linked");
    fx.git(fx.clone, "worktree", "add", "-q", "-b", "side", linked);
    expect(install(linked).status).toBe(0);
    hookOnMain();
    fx.script(join(linked, ".githooks/pre-push"), `echo evil >>"${fx.temp}/log"`);
    fx.commit(linked, "own hook");
    push(linked, "side");
    expect(log()).toMatch(/^main origin HEAD \w+ refs\/heads\/side 0+\n$/);
  });

  it("stops the push when the hook fails", () => {
    install();
    fx.script(join(fx.clone, ".githooks/pre-push"), "exit 1");
    fx.commit(fx.clone, "hook");
    fx.git(fx.clone, "push", "-q", "--no-verify", "origin", "main");
    expect(() => push(fx.clone, "topic")).toThrow();
  });

  // git itself would end without a message.
  it("says so when the connection closes while the hook runs", () => {
    install();
    // The checks: with $CUT, they last until the connection is gone.
    fx.script(
      join(fx.clone, ".githooks/gate.sh"),
      `[ -z "$CUT" ] || { touch "$CUT.now"; until [ -e "$CUT.done" ]; do sleep 0.1; done; sleep 0.5; }`,
    );
    copyFileSync(join(root, ".githooks/pre-push"), join(fx.clone, ".githooks/pre-push"));
    fx.commit(fx.clone, "hook");
    fx.git(fx.clone, "push", "-q", "--no-verify", "origin", "main");
    // In place of ssh: the server's side.
    const serve = `bash -c "\${@: -1}"`;
    fx.script(
      join(fx.temp, "ssh"),
      `[ -n "$CUT" ] || exec ${serve}\n${serve} &
       until [ -e "$CUT.now" ]; do sleep 0.1; done; kill $!; touch "$CUT.done"`,
    );
    const over = (branch: string, cutAt = "") =>
      spawnSync(
        "git",
        ["push", `ssh://host.invalid${fx.temp}/origin.git`, `HEAD:refs/heads/${branch}`],
        {
          cwd: fx.clone,
          env: { ...fx.env, GIT_SSH: join(fx.temp, "ssh"), GIT_SSH_VARIANT: "simple", CUT: cutAt },
          encoding: "utf8",
        },
      );
    const cut = over("cut", join(fx.temp, "cut"));
    expect(cut.stderr).toContain("Push again");
    expect(cut.status).not.toBe(0);
    expect(fx.git(fx.clone, "ls-remote", "origin", "cut")).toBe("");
    const whole = over("whole");
    expect(whole.stderr).not.toContain("Push again");
    expect(whole.status).toBe(0);
    expect(fx.git(fx.clone, "ls-remote", "origin", "whole")).not.toBe("");
  });

  it("runs nothing a fetched branch brings", () => {
    const stranger = join(fx.temp, "stranger");
    fx.git(fx.temp, "clone", "-q", "origin.git", "stranger");
    for (const name of ["post-checkout", "pre-push", "post-merge", "reference-transaction"]) {
      fx.script(join(stranger, ".githooks", name), `echo evil >>"${fx.temp}/log"`);
    }
    fx.commit(stranger, "evil");
    push(stranger, "evil");
    install();
    hookOnMain();
    fx.git(fx.clone, "fetch", "-q", "origin", "evil");
    fx.git(fx.clone, "checkout", "-q", "--detach", "FETCH_HEAD");
    push(fx.clone, "topic");
    expect(log()).toMatch(/^main origin .*\n$/);
  });

  it("replaces its own hook but no other, and wants core.hooksPath unset", () => {
    const hook = join(fx.clone, ".git/hooks/pre-push");
    expect(install().status).toBe(0);
    expect(install().status).toBe(0);
    fx.script(hook, "echo mine");
    expect(install().status).toBe(1);
    expect(readFileSync(hook, "utf8")).toContain("echo mine");
    rmSync(hook);
    fx.git(fx.clone, "config", "core.hooksPath", ".githooks");
    expect(install().stderr).toContain("git config --unset core.hooksPath");
    expect(existsSync(hook)).toBe(false);
  });
});
