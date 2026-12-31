// Shared fixture for the hook tests, split by describe into
// install / gate / local-pass / bin test files so they run in
// parallel workers instead of one after another in a single file.
// Each file calls setupHookFixture() at its top level.
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";

export const root = join(import.meta.dirname, "..", "..");

export interface HookFixture {
  readonly temp: string;
  readonly clone: string;
  readonly env: NodeJS.ProcessEnv;
  git(cwd: string, ...args: string[]): string;
  script(file: string, text: string): void;
  commit(cwd: string, message: string): string;
}

export function setupHookFixture(): HookFixture {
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

  return {
    get temp() {
      return temp;
    },
    get clone() {
      return clone;
    },
    get env() {
      return env;
    },
    git,
    script,
    commit,
  };
}
