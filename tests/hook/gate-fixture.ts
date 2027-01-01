// A repository, a cache and stand-ins for the tools gate.sh starts.
// Each file calls setupGateFixture() at its top level.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach } from "vitest";
import { root, setupHookFixture } from "./fixture.js";

export const gateScript = join(root, ".githooks/gate.sh");

export function setupGateFixture() {
  const fx = setupHookFixture();
  const cache = (path: string): string => join(fx.temp, "cache", path);
  const put = (file: string, text = ""): void => {
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, text);
  };
  /** How to start gate.sh, for spawn. */
  const options = (extra: NodeJS.ProcessEnv = {}) => ({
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
  });
  // Like the hook: on macOS this is an older bash than the one in PATH.
  const gate = (extra: NodeJS.ProcessEnv = {}) =>
    spawnSync("/bin/bash", [gateScript, "HEAD"], { ...options(extra), encoding: "utf8" });
  const change = (name: string): void => {
    put(join(fx.clone, `docs/${name}.md`));
    fx.commit(fx.clone, name);
  };

  /** What gate.sh reads of the machine: 4 cores, and this load. */
  const machine = (load: string): void => {
    fx.script(
      join(fx.temp, "bin/uptime"),
      `echo "1:00  up 1 day, load averages: ${load} 1.00 1.00"`,
    );
    fx.script(join(fx.temp, "bin/getconf"), "echo 4");
  };

  beforeEach(() => {
    fx.script(
      join(fx.temp, "bin/gh"),
      `echo "$@" >>"${fx.temp}/gh.log"; [ "$1" != repo ] || echo owner/repo; [ "$1" != pr ] || echo '{}'`,
    );
    machine("0.50");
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

  return { fx, cache, put, options, gate, change, machine };
}
