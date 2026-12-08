import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import type { ReviewOutcome } from "../review.ts";
import type { Finding, ReviewResult } from "../types.ts";
import {
  buildLocalContext,
  EXIT_CRIT,
  EXIT_FAILED,
  EXIT_OK,
  hasUncommittedChanges,
  localCommand,
  localExitCode,
  localRawUrl,
  readLocalChange,
} from "./local.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "ai-review-local-test-")));

afterAll(() => rmSync(root, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function commit(dir: string, files: Record<string, string>, message: string): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", message);
  return git(dir, "rev-parse", "HEAD");
}

function repoWithBranch(): { dir: string; base: string; head: string } {
  const dir = mkdtempSync(join(root, "repo-"));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "t");
  const base = commit(dir, { "node/src/a.ts": "a\n", "web/src/b.ts": "b\n" }, "base");
  git(dir, "checkout", "-q", "-b", "feature/x");
  commit(dir, { "node/src/a.ts": "a2\n" }, "first");
  git(dir, "mv", "web/src/b.ts", "web/src/c.ts");
  const head = commit(dir, {}, "feat: 二つ目");
  git(dir, "checkout", "-q", "main");
  commit(dir, { "control/src/z.ts": "z\n" }, "main moved on");
  git(dir, "checkout", "-q", "feature/x");
  writeFileSync(join(dir, "node/src/a.ts"), "uncommitted\n");
  return { dir, base, head };
}

test("merge-base から HEAD までのコミット済みの変更だけを読む", () => {
  const { dir, base, head } = repoWithBranch();
  const change = readLocalChange(join(dir, "node"), "main");
  expect(change.repoRoot).toBe(dir);
  expect(change.baseSha).toBe(base);
  expect(change.headSha).toBe(head);
  expect(change.files.sort()).toEqual(["node/src/a.ts", "web/src/b.ts", "web/src/c.ts"]);
  expect(change.title).toBe("feat: 二つ目");
});

test("base が無ければ分かるように失敗する", () => {
  const { dir } = repoWithBranch();
  expect(() => readLocalChange(dir, "origin/nothing")).toThrow(/origin\/nothing が見つからない/);
});

test("手元の判定の文脈は PR 番号 0・GitHub なしで組み、題は指定が無ければ HEAD の件名", () => {
  const change = {
    repoRoot: "/r",
    baseSha: "b",
    headSha: "h",
    files: ["node/a.ts"],
    title: "feat: x",
  };
  const ctx = buildLocalContext(change, { body: "本文", model: "m", workDir: "/w" });
  expect(ctx.pr.number).toBe(0);
  expect(ctx.pr.title).toBe("feat: x");
  expect(ctx.pr.body).toBe("本文");
  expect(ctx.diffBaseSha).toBe("b");
  expect(ctx.mergeSha).toBe("h");
  expect(ctx.harnessRoot).toBe("/r");
  expect(ctx.dryRun).toBe(true);
  const titled = buildLocalContext(change, {
    title: "別の題",
    body: "",
    model: "m",
    workDir: "/w",
  });
  expect(titled.pr.title).toBe("別の題");
});

test("画像の参照は種類のディレクトリを落とした手元のパスにする", () => {
  expect(localRawUrl("/tmp/art")("code/watch-light/after.png")).toBe(
    "/tmp/art/watch-light/after.png",
  );
});

function outcome(extra: Partial<ReviewResult>, findings: Finding[] = []): ReviewOutcome {
  return {
    result: {
      kind: "code",
      status: "ok",
      key: "",
      summary: "",
      findings,
      reused: false,
      ...extra,
    },
    renderSection: () => "",
  };
}

const crit: Finding = {
  kind: "code",
  severity: "crit",
  title: "t",
  detail: "",
  failureScenario: "",
};

test("終了コードは Crit があれば 1、判定に失敗したら 2、それ以外は 0", () => {
  expect(localExitCode([])).toBe(EXIT_OK);
  expect(localExitCode([outcome({}, [{ ...crit, severity: "major" }])])).toBe(EXIT_OK);
  expect(localExitCode([outcome({ status: "skipped" })])).toBe(EXIT_OK);
  expect(localExitCode([outcome({}, [crit])])).toBe(EXIT_CRIT);
  expect(localExitCode([outcome({ status: "failed" })])).toBe(EXIT_FAILED);
  expect(localExitCode([outcome({ status: "failed" }), outcome({}, [crit])])).toBe(EXIT_CRIT);
});

test("base が見つからないなど判定の前に失敗したら終了コード 2", async () => {
  const { dir } = repoWithBranch();
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  const log = vi.fn();
  const code = await localCommand(
    { base: "origin/nope", noCode: false, model: "m" },
    () => {},
    log,
  );
  expect(code).toBe(EXIT_FAILED);
  expect(log.mock.calls.join("\n")).toMatch(/origin\/nope が見つからない/);
  vi.restoreAllMocks();
});

test("未コミットの変更と未追跡のファイルを見つける", () => {
  const { dir } = repoWithBranch();
  expect(hasUncommittedChanges(dir)).toBe(true);
  git(dir, "checkout", "-q", "--", ".");
  expect(hasUncommittedChanges(dir)).toBe(false);
  writeFileSync(join(dir, "new.ts"), "x\n");
  expect(hasUncommittedChanges(dir)).toBe(true);
});
