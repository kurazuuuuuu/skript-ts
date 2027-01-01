import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gateScript, setupGateFixture } from "./gate-fixture.js";

const { fx, cache, put, options, change, machine } = setupGateFixture();

describe("gate.sh with several pushes at once", { timeout: 60_000 }, () => {
  const running: ReturnType<typeof run>[] = [];
  /** Start a process, and collect what it prints. */
  const run = (args: string[], extra: NodeJS.ProcessEnv = {}, how: { detached?: boolean } = {}) => {
    const child = spawn("/bin/bash", args, { ...options(extra), ...how });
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
  const stranger = (...args: string[]): number => {
    const pretend = run(["-c", "read -r _; :", "gate.sh", ...args]);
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
    for (const [ahead, sha] of shas.entries()) {
      const pushed = push(sha);
      pushes.push(pushed);
      // Not its place in the queue: it counts who is ahead only after that.
      await until(() =>
        ahead === 0
          ? events().length === 1
          : pushed.stderr().includes(`waiting (tests): ${ahead} ahead`),
      );
    }
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await Promise.all(pushes.map(({ status }) => status))).toEqual([0, 0, 0]);
    for (const name of ["check", "verify"]) {
      const seen = events().filter((event) => event.replace("/", "").startsWith(name));
      expect(seen).toEqual(shas.flatMap((sha) => [`${name} ${sha}`, `/${name} ${sha}`]));
    }
  });

  it("does not wait for runs that were killed", async () => {
    change("one");
    // Its pid belongs to something else by now.
    for (const place of [1, 2, 3, 4]) put(cache(`queue/run/${place}.${process.pid}`));
    symlinkSync(String(process.pid), cache("lock.pid"));
    const killed = push("HEAD");
    await until(() => events().length === 1);
    killed.child.kill("SIGKILL");
    await until(() => killed.child.signalCode !== null);
    const { status, stderr } = push("HEAD");
    await until(() => events().length === 2);
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await status).toBe(0);
    // The check of the killed run did not go on.
    expect(events().filter((event) => event.startsWith("/check"))).toHaveLength(1);
    expect(stderr()).toContain("recorded local/verify");
    expect(stderr()).not.toContain("waiting (");
    expect(readdirSync(cache("runs"))).toEqual([]);
  });

  it("starts nothing for a run killed before the next one could know of it", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const slow = join(fx.temp, "slow");
    fx.script(join(fx.temp, "bin/ps"), `touch "${slow}"; sleep 1; exec /bin/ps "$@"`);
    const killed = push("HEAD");
    await until(() => existsSync(slow));
    killed.child.kill("SIGKILL");
    expect(await push("HEAD").status).toBe(0);
    expect(events().filter((event) => event.startsWith("check"))).toHaveLength(1);
  });

  describe("with a server that does not stop when it is told to", () => {
    const beside = (): string[] => events().filter((event) => event === "beside");

    /** The first `verify` does this; the others look whether its server is still there. */
    const firstVerify = (script: string): void =>
      fx.script(
        join(fx.temp, "bin/node"),
        `case "$1 $2" in
          *verify-plan.ts*) echo 'plan=[{"mode":"skript","suites":"kit"}]' >>"$GITHUB_OUTPUT" ;;
          *" verify")
            if [ -e "${fx.temp}/server" ]; then
              ! kill -0 "$(cat "${fx.temp}/server")" 2>/dev/null || echo beside >>"${fx.temp}/events"
              exit 0
            fi
            ${script} ;;
        esac`,
      );

    beforeEach(() => {
      change("one");
      put(join(fx.temp, "go-check"));
      firstVerify(
        `trap 'touch "${fx.temp}/told"; exit 1' TERM
         (trap "" TERM; exec sleep 40) >/dev/null 2>&1 &
         echo $! >"${fx.temp}/server.new"; mv "${fx.temp}/server.new" "${fx.temp}/server"
         wait`,
      );
    });

    it("waits for its end when another push is already stopping it", async () => {
      const killed = push("HEAD");
      await until(() => existsSync(join(fx.temp, "server")));
      killed.child.kill("SIGKILL");
      const first = push("HEAD");
      await until(() => existsSync(join(fx.temp, "told")));
      const second = push("HEAD");
      expect(await Promise.all([first.status, second.status])).toEqual([0, 0]);
      expect(beside()).toEqual([]);
    });

    it("finds it when its parents end while it looks for what they started", async () => {
      const killed = push("HEAD");
      await until(() => existsSync(join(fx.temp, "server")));
      killed.child.kill("SIGKILL");
      await killed.status;
      // What another push does at the worst moment: notes the server and
      // ends everything above it.
      const noted = cache(`runs/${killed.child.pid}/started`);
      fx.script(
        join(fx.temp, "bin/pgrep"),
        `if mkdir "${fx.temp}/once" 2>/dev/null; then
           server="$(cat "${fx.temp}/server")"; above="$server"; end=""
           echo "$server $(TZ=UTC LC_ALL=C ps -o lstart= -p "$server" | xargs)" >>"${noted}"
           until [ "$above" = "$2" ]; do above="$(ps -o ppid= -p "$above" | xargs)"; end="$end $above"; done
           kill -9 $end
         fi
         exec /usr/bin/pgrep "$@"`,
      );
      expect(await push("HEAD").status).toBe(0);
      expect(existsSync(join(fx.temp, "once"))).toBe(true);
      expect(beside()).toEqual([]);
    });

    it("stops it after Ctrl-C, which ends its parents at once", async () => {
      // The server belongs to a real node here: unlike bash, that ends on
      // SIGINT even when it was started in the background.
      firstVerify(
        `(trap "" TERM INT; exec sleep 40) >/dev/null 2>&1 &
         echo $! >"${fx.temp}/server.new"
         exec "${process.execPath}" -e 'require("fs").renameSync(process.argv[1], process.argv[2]); setInterval(() => {}, 1000)' \
         "${fx.temp}/server.new" "${fx.temp}/server"`,
      );
      // A terminal sends the signal to the whole process group.
      const stopped = run([gateScript, "HEAD"], {}, { detached: true });
      running.push(stopped);
      await until(() => existsSync(join(fx.temp, "server")));
      process.kill(-(stopped.child.pid ?? 0), "SIGINT");
      expect(await stopped.status).toBe(130);
      expect(await push("HEAD").status).toBe(0);
      expect(beside()).toEqual([]);
    });

    it("stops it when it starts while the push counts what to stop", async () => {
      firstVerify(
        `touch "${fx.temp}/early"
         until [ -e "${fx.temp}/counted" ]; do sleep 0.05; done
         (trap "" TERM; exec sleep 40) >/dev/null 2>&1 &
         echo $! >"${fx.temp}/server.new"; mv "${fx.temp}/server.new" "${fx.temp}/server"
         wait`,
      );
      const stopped = push("HEAD");
      await until(() => existsSync(join(fx.temp, "early")));
      // gate.sh asks when each process started, once it has counted them.
      fx.script(
        join(fx.temp, "bin/ps"),
        `case "$*" in *lstart*)
           touch "${fx.temp}/counted"
           until [ -e "${fx.temp}/server" ]; do sleep 0.05; done ;;
         esac
         exec /bin/ps "$@"`,
      );
      stopped.child.kill("SIGTERM");
      await stopped.status;
      expect(await push("HEAD").status).toBe(0);
      expect(beside()).toEqual([]);
    });

    it.each(["SIGKILL", "SIGINT"] as const)(
      "stops it after a push that got a %s while it cleaned up",
      async (signal) => {
        const stopped = push("HEAD");
        await until(() => existsSync(join(fx.temp, "server")));
        stopped.child.kill("SIGTERM");
        await until(() => existsSync(join(fx.temp, "told")));
        stopped.child.kill(signal);
        await stopped.status;
        expect(await push("HEAD").status).toBe(0);
        expect(beside()).toEqual([]);
      },
    );
  });

  it("ends its checks when the terminal is closed, which sends SIGHUP more than once", async () => {
    change("one");
    const check = join(fx.temp, "check");
    fx.script(
      join(fx.temp, "bin/pnpm"),
      `[ "$1" != check ] || { echo $$ >"${check}.new"; mv "${check}.new" "${check}"; exec sleep 40; }`,
    );
    const closed = push("HEAD");
    await until(() => existsSync(check));
    for (let i = 0; i < 5; i++) {
      closed.child.kill("SIGHUP");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(await closed.status).toBe(130);
    expect(() => process.kill(Number(readFileSync(check, "utf8")), 0)).toThrow("ESRCH");
    expect(readdirSync(cache("runs"))).toEqual([]);
  });

  it("names what a killed run left and it cannot end", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    // Nobody asks how this child ended, so its pid stays.
    const parent = spawn("perl", [
      "-e",
      "$| = 1; $p = fork // die; exit if !$p; print $p; sleep 40",
    ]);
    try {
      const pid = await new Promise<string>((resolve) =>
        parent.stdout.once("data", (data: Buffer) => resolve(data.toString())),
      );
      const born = spawnSync("ps", ["-o", "lstart=", "-p", pid], {
        encoding: "utf8",
        env: { ...process.env, TZ: "UTC", LC_ALL: "C" },
      });
      const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
      put(cache(`runs/${dead}/started`), `${pid} ${born.stdout.trim().replace(/ +/g, " ")}\n`);
      fx.script(join(fx.temp, "bin/sleep"), "");
      const { status, stderr } = push("HEAD");
      expect(await status).toBe(0);
      const said = stderr()
        .split("\n")
        .filter((line) => line.includes("could not end"));
      expect(said).toEqual([`gate: could not end pid ${pid}, left by the push ${dead}`]);
    } finally {
      parent.kill();
    }
  });

  it("does not wait for a killed run that had its own pid", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const places = ["run", "tests", "server"].map((queue) => cache(`queue/${queue}`));
    const reborn = run([
      "-c",
      `for queue in run tests server; do mkdir -p "${cache("queue")}/$queue"; done
       for place in 1 2 3 4; do for queue in ${places.join(" ")}; do touch "$queue/$place.$$"; done; done
       ln -s $$ "${cache("lock.pid")}"; exec /bin/bash "${gateScript}" HEAD`,
    ]);
    running.push(reborn);
    expect(await reborn.status).toBe(0);
    expect(reborn.stderr()).not.toContain("waiting (");
  });

  it("tests on the main of the moment its turn comes", async () => {
    change("one");
    const first = push("HEAD");
    await until(() => events().length === 1);
    const second = push("HEAD");
    await until(() => second.stderr().includes("waiting (tests): 1 ahead"));
    fx.git(fx.clone, "checkout", "-q", "main");
    change("moved");
    fx.git(fx.clone, "push", "-q", "origin", "main");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await Promise.all([first.status, second.status])).toEqual([0, 0]);
    const main = fx.git(fx.clone, "rev-parse", "main");
    expect(readFileSync(join(fx.temp, "gh.log"), "utf8")).toContain(`base ${main} `);
  });

  it.each([
    ["8.00", false],
    ["8.01", true],
    ["unknown", true],
  ])("with a load of %s on 4 cores, keeps the next tests waiting: %s", async (load, waits) => {
    machine(load);
    put(join(fx.temp, "go-check"));
    change("one");
    const first = push(fx.git(fx.clone, "rev-parse", "HEAD"));
    await until(() => events().some((event) => event.startsWith("verify")));
    change("two");
    const second = push(fx.git(fx.clone, "rev-parse", "HEAD"));
    await until(() =>
      waits
        ? second.stderr().includes("waiting (tests): 1 ahead")
        : events().filter((event) => event.startsWith("/check")).length === 2,
    );
    put(join(fx.temp, "go-verify"));
    expect(await Promise.all([first.status, second.status])).toEqual([0, 0]);
    expect(first.stderr() + second.stderr()).not.toContain("awk");
    // Whatever the load: everything was checked.
    for (const step of ["/check", "/verify"]) {
      expect(events().filter((event) => event.startsWith(step))).toHaveLength(2);
    }
  });

  it("gives way to other programs, but not more than that", async () => {
    change("one");
    fx.script(
      join(fx.temp, "bin/pnpm"),
      `[ "$1" != check ] || ps -o nice= -p $$ >"${fx.temp}/nice"`,
    );
    put(join(fx.temp, "go-verify"));
    const pushed = run([
      "-c",
      `exec nice -n 10 bash -c 'ps -o nice= -p $$ >"${fx.temp}/before"; exec /bin/bash "${gateScript}" HEAD'`,
    ]);
    running.push(pushed);
    expect(await pushed.status).toBe(0);
    const niceness = (file: string): number => Number(readFileSync(join(fx.temp, file), "utf8"));
    expect(niceness("nice")).toBe(Math.max(10, niceness("before")));
  });

  it("removes and stops nothing that is not of a killed run", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
    // Names a checkout and a server, like a search in the logs does.
    const reader = stranger(
      `${cache(`runs/${dead}`)}/tree`,
      "--server-dir",
      cache("server-skript"),
    );
    // Has the pid of something the killed run started.
    put(cache(`runs/${dead}/started`), `${reader} Thu Jan 1 00:00:00 1970\n`);
    const alive = stranger();
    put(cache(`runs/${alive}/tree/file`));
    for (const place of ["0.", "1.", ".5", "x", `1.${dead}`]) put(cache(`queue/tests/${place}`));
    const { status, stderr } = push("HEAD");
    expect(await status).toBe(0);
    expect(stderr()).not.toContain("waiting (");
    expect(existsSync(cache(`runs/${dead}`))).toBe(false);
    expect(existsSync(cache(`runs/${alive}/tree/file`))).toBe(true);
    expect(() => process.kill(reader, 0)).not.toThrow();
  });

  it("does not take a list it cannot read for an empty queue", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    put(cache(`queue/tests/1.${stranger()}`));
    // Fails once, on the first look after the place was taken.
    fx.script(
      join(fx.temp, "bin/ls"),
      `case "$1" in
         */queue/tests) echo x >>"${fx.temp}/looks"; [ "$(wc -l <"${fx.temp}/looks")" -ne 3 ] || exit 1 ;;
       esac
       exec /bin/ls "$@"`,
    );
    const { stderr } = push("HEAD");
    await until(() => stderr().includes("waiting (tests): 1 ahead"));
    expect(stderr()).toContain("cannot read");
    expect(events()).toEqual([]);
  });

  it("removes the ref a killed run left on GitHub", async () => {
    change("one");
    const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
    fx.git(fx.clone, "push", "-q", "--no-verify", "origin", `HEAD:refs/gates/x-${dead}`);
    put(cache(`runs/${dead}/ref`), `refs/gates/x-${dead}\n`);
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await push("HEAD").status).toBe(0);
    expect(fx.git(fx.clone, "ls-remote", "origin", "refs/gates/*")).toBe("");
  });

  it("pushes nothing for a killed run whose ref cannot be read", async () => {
    change("one");
    fx.git(fx.clone, "push", "-q", "--no-verify", "origin", "HEAD:refs/heads/shared");
    fx.git(fx.clone, "branch", "-f", "shared", "HEAD");
    change("two");
    fx.git(fx.clone, "branch", "-f", "shared", "HEAD");
    const before = fx.git(fx.clone, "ls-remote", "origin", "refs/heads/*");
    const dead = spawnSync("bash", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
    // Gone when it is read, as when another run cleans up as well.
    put(cache(`runs/${dead}/ref`), "x");
    put(cache(`runs/${dead}/started`), "x");
    fx.script(
      join(fx.temp, "bin/cat"),
      `case "$1" in */runs/${dead}/*) rm -f "$1" ;; esac; exec /bin/cat "$@"`,
    );
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await push("HEAD").status).toBe(0);
    expect(fx.git(fx.clone, "ls-remote", "origin", "refs/heads/*")).toBe(before);
    expect(existsSync(cache(`runs/${dead}`))).toBe(false);
  });

  it("says why it fails when the review cannot be installed", async () => {
    change("one");
    put(join(fx.temp, "go-verify"));
    fx.script(join(fx.temp, "bin/pnpm"), `case "$*" in *tools/ai-review*) exit 1 ;; esac`);
    put(join(fx.temp, "body.md"), "body");
    const { status, stderr } = push("HEAD", { PR_BODY_FILE: join(fx.temp, "body.md") });
    expect(await status).toBe(1);
    expect(stderr()).toMatch(/could not install the AI review \(log: .*install-review\.log\)/);
    expect(readFileSync(join(fx.temp, "gh.log"), "utf8")).not.toContain("statuses");
  });

  it("checks a commit once when it is pushed twice", async () => {
    change("one");
    const pushes = [push("HEAD"), push("HEAD")];
    await until(
      () => existsSync(cache("queue/tests")) && readdirSync(cache("queue/tests")).length === 2,
    );
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    expect(await Promise.all(pushes.map(({ status }) => status))).toEqual([0, 0]);
    expect(events()).toEqual(["check HEAD", "/check HEAD", "verify HEAD", "/verify HEAD"]);
  });

  it("reviews while the server verification runs", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "body.md"), "body");
    const { status, stderr } = push("HEAD", { PR_BODY_FILE: join(fx.temp, "body.md") });
    expect(await status).toBe(0);
    expect(stderr()).toContain("recorded local/ai-review");
  });

  it("keeps one server when a version without queues has the lock", async () => {
    change("one");
    put(join(fx.temp, "go-check"));
    put(join(fx.temp, "go-verify"));
    const other = stranger();
    mkdirSync(cache(""));
    symlinkSync(String(other), cache("lock.pid"));
    const { status, stderr } = push("HEAD");
    await until(() =>
      stderr().includes(`waiting (server): a push with an older hook is ahead (pid ${other})`),
    );
    expect(events().filter((event) => event.startsWith("verify"))).toEqual([]);
    process.kill(other);
    expect(await status).toBe(0);
    // It looks again after two seconds.
    expect(Number(/of which (\d+)s waiting/.exec(stderr())?.[1])).toBeGreaterThan(0);
  });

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
  });
});
