import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gateScript, setupGateFixture } from "./gate-fixture.js";

const { fx, cache, put, options, change } = setupGateFixture();

describe("gate.sh with several pushes at once", () => {
  const running: ReturnType<typeof run>[] = [];
  /** Start a process, and collect what it prints. */
  const run = (args: string[], extra: NodeJS.ProcessEnv = {}) => {
    const child = spawn("bash", args, options(extra));
    let stderr = "";
    child.stderr.on("data", (data: Buffer) => (stderr += data.toString()));
    const status = new Promise<number | null>((resolve) => child.on("close", resolve));
    return { child, status, stderr: () => stderr };
  };
  const push = (sha: string, extra: NodeJS.ProcessEnv = {}) => {
    const pushed = run([gateScript, sha], { NAME: sha, ...extra });
    running.push(pushed);
    return pushed;
  };
  /** Something that looks like a run to the others. */
  const stranger = (): number => {
    const pretend = run(["-c", "read -r _; :", "gate.sh"]);
    running.push(pretend);
    return pretend.child.pid ?? 0;
  };
  const until = (condition: () => boolean): Promise<void> =>
    vi.waitFor(() => expect(condition()).toBe(true), { timeout: 30_000, interval: 50 });
  const events = (): string[] =>
    existsSync(join(fx.temp, "events"))
      ? readFileSync(join(fx.temp, "events"), "utf8").trim().split("\n")
      : [];

  beforeEach(() => {
    // `check` and `verify` note their start, wait for a file, and note
    // their end. The review goes on when a `verify` runs.
    const step = (name: string): string =>
      `echo "${name} $NAME" >>"${fx.temp}/events"; until [ -e "${fx.temp}/go-${name}" ]; do sleep 0.05; done
       echo "/${name} $NAME" >>"${fx.temp}/events"`;
    fx.script(join(fx.temp, "bin/pnpm"), `[ "$1" != check ] || { ${step("check")}; }`);
    fx.script(
      join(fx.temp, "bin/node"),
      `case "$1 $2" in
        *verify-plan.ts*) echo 'plan=[{"mode":"skript","suites":"kit"}]' >>"$GITHUB_OUTPUT" ;;
        *" verify") ${step("verify")} ;;
        *cli.ts*) until grep -q "^verify $NAME" "${fx.temp}/events"; do sleep 0.05; done; touch "${fx.temp}/go-verify" ;;
      esac`,
    );
  });
  afterEach(async () => {
    for (const { child } of running) child.kill();
    await Promise.all(running.splice(0).map(({ status }) => status));
  });

  it("lets them in one by one, first come first served", async () => {
    const shas: string[] = [];
    for (const name of ["one", "two", "three"]) {
      change(name);
      shas.push(fx.git(fx.clone, "rev-parse", "HEAD"));
    }
    const pushes = [];
    for (const sha of shas) {
      pushes.push(push(sha));
      await until(
        () =>
          existsSync(cache("queue/tests")) &&
          readdirSync(cache("queue/tests")).length === pushes.length,
      );
    }
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await Promise.all(pushes.map(({ status }) => status))).toEqual([0, 0, 0]);
    for (const name of ["check", "verify"]) {
      const seen = events().filter((event) => event.replace("/", "").startsWith(name));
      expect(seen).toEqual(shas.flatMap((sha) => [`${name} ${sha}`, `/${name} ${sha}`]));
    }
    expect(pushes[2]?.stderr()).toContain("waiting (tests): 2 ahead");
  }, 60_000);

  it("does not wait for runs that were killed", async () => {
    change("one");
    // Its pid belongs to something else by now.
    for (const place of [1, 2, 3, 4]) put(cache(`queue/run/${place}.${process.pid}`));
    symlinkSync(String(process.pid), cache("lock.pid"));
    const killed = push("HEAD");
    await until(() => events().length === 1);
    killed.child.kill("SIGKILL");
    await until(() => killed.child.signalCode !== null);
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const { status, stderr } = push("HEAD");
    expect(await status).toBe(0);
    expect(stderr()).toContain("recorded local/verify");
    expect(stderr()).not.toContain("waiting (");
    expect(readdirSync(cache("runs"))).toEqual([]);
  }, 60_000);

  it("reviews while the server verification runs", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "body.md"), "body");
    const { status, stderr } = push("HEAD", { PR_BODY_FILE: join(fx.temp, "body.md") });
    expect(await status).toBe(0);
    expect(stderr()).toContain("recorded local/ai-review");
  }, 60_000);

  it("keeps one server when a version without queues has the lock", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const other = stranger();
    mkdirSync(cache(""));
    symlinkSync(String(other), cache("lock.pid"));
    const { status } = push("HEAD");
    await until(() => existsSync(cache("queue/server")));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(events().filter((event) => event.startsWith("verify"))).toEqual([]);
    process.kill(other);
    expect(await status).toBe(0);
  }, 60_000);

  it("waits for four runs, but not to hear that a commit passed", async () => {
    change("one");
    const pass = `${fx.git(fx.clone, "rev-parse", "HEAD")}-${fx.git(fx.clone, "rev-parse", "main")}`;
    for (const place of [1, 2, 3, 4]) put(cache(`queue/run/${place}.${stranger()}`));
    const waiting = push("HEAD");
    await until(() => waiting.stderr().includes("waiting (run): 4 ahead"));
    for (const name of ["gate", "verify", "ai-review"]) put(cache(`passed/${pass}.${name}`));
    const { status, stderr } = push("HEAD");
    expect(await status).toBe(0);
    expect(stderr()).toContain("already passed");
    expect(events()).toEqual([]);
  }, 60_000);
});
