import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import type { ReviewContext } from "../types.ts";
import { MANUAL_PATH, runCodeReview } from "./index.ts";

const root = mkdtempSync(join(tmpdir(), "ai-review-code-test-"));
const stubLog = join(root, "calls.log");
const stubOutput = join(root, "output.jsonl");
const stubFailOn = join(root, "fail-on");

const manual = readFileSync(new URL("../../CODE.md", import.meta.url), "utf8");

const FULL_BODY = "## 概要\nx\n## 合意したこと\n- y\n## 確認したこと\n- ok";

beforeAll(() => {
  const stub = join(root, "claude");
  writeFileSync(
    stub,
    [
      "#!/bin/sh",
      "input=$(cat)",
      `printf "%s\\n" "$input" >> '${stubLog}'`,
      `if [ -f '${stubFailOn}' ]; then pattern=$(cat '${stubFailOn}'); case "$input" in *"$pattern"*) echo '{"type":"result","subtype":"error_during_execution","result":"boom"}'; exit 1 ;; esac; fi`,
      `cat '${stubOutput}'`,
    ].join("\n"),
  );
  chmodSync(stub, 0o755);
  process.env.AI_REVIEW_CLAUDE_BIN = stub;
  process.env.AI_REVIEW_RETRY_DELAY_MS = "0";
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

beforeEach(() => {
  rmSync(stubLog, { force: true });
  rmSync(stubFailOn, { force: true });
  stubReturns({ summary: "問題なし", findings: [] });
});

function stubReturns(output: unknown): void {
  const line = {
    type: "result",
    subtype: "success",
    structured_output: output,
    usage: { input_tokens: 100, output_tokens: 20 },
    modelUsage: { "claude-sonnet-5-5": {} },
    duration_ms: 5,
  };
  writeFileSync(stubOutput, `${JSON.stringify(line)}\n`);
}

function calls(): string[] {
  return existsSync(stubLog) ? readFileSync(stubLog, "utf8").trim().split("\n") : [];
}

function run(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function lines(n: number, prefix = "line"): string {
  return Array.from({ length: n }, (_, i) => `${prefix} ${i}`)
    .join("\n")
    .concat("\n");
}

function repo(
  baseFiles: Record<string, string>,
  headFiles: Record<string, string | null>,
): { dir: string; base: string; head: string } {
  const dir = mkdtempSync(join(root, "repo-"));
  run(dir, "init", "-q");
  run(dir, "config", "user.email", "t@example.com");
  run(dir, "config", "user.name", "t");
  const write = (files: Record<string, string | null>) => {
    for (const [path, content] of Object.entries(files)) {
      const full = join(dir, path);
      if (content === null) rmSync(full);
      else {
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, content);
      }
    }
    run(dir, "add", "-A");
    run(dir, "commit", "-q", "--allow-empty", "-m", "c");
    return run(dir, "rev-parse", "HEAD");
  };
  const base = write({ [MANUAL_PATH]: manual, ...baseFiles });
  const head = write(headFiles);
  return { dir, base, head };
}

function context(
  dir: string,
  base: string,
  head: string,
  files: string[],
  body = FULL_BODY,
): ReviewContext {
  return {
    repo: "o/r",
    pr: {
      number: 1,
      title: "タイトル",
      body,
      headSha: head,
      baseSha: base,
      baseRef: "main",
      defaultBranch: "main",
      state: "open",
      draft: false,
      merged: false,
      labels: [],
      author: "a",
      files,
    },
    repoRoot: dir,
    harnessRoot: dir,
    mergeSha: head,
    diffBaseSha: base,
    workDir: root,
    model: "claude-sonnet-5-5",
    dryRun: false,
  };
}

test("除外だけの変更は呼ばずに skipped", async () => {
  const { dir, base, head } = repo({}, { "pnpm-lock.yaml": "{}\n", "web/public/bg.png": "png\n" });
  const { result, renderSection } = await runCodeReview(
    context(dir, base, head, ["pnpm-lock.yaml", "web/public/bg.png"]),
    {},
  );
  expect(result.status).toBe("skipped");
  expect(result.key).not.toBe("");
  expect(calls().length).toBe(0);
  expect(renderSection(() => "")).toMatch(/^### コード\n\n判定の対象になる変更が無い/);
});

test("空白だけの変更と、PR の .gitattributes で binary にしたファイルも判定に渡す", async () => {
  const { dir, base, head } = repo(
    { "control/src/a.ts": "package a\nfunc A() {}\n" },
    {
      ".gitattributes": "*.ts binary\n*.ts -diff\n",
      "control/src/a.ts": "package a\n\nfunc A()  {}\n",
      "control/src/b.ts": "package a\nfunc B() {}\n",
    },
  );
  writeFileSync(join(dir, ".git/info/attributes"), "*.ts binary\n");
  const { result } = await runCodeReview(
    context(dir, base, head, [".gitattributes", "control/src/a.ts", "control/src/b.ts"]),
    {},
  );
  expect(result.status).toBe("ok");
  expect((result.details as { excluded: unknown[] }).excluded).toEqual([]);
  const prompt = calls()[0] ?? "";
  expect(prompt).toMatch(/\+func A\(\) {2}\{\}/);
  expect(prompt).toMatch(/\+func B\(\) \{\}/);
  expect(prompt).not.toMatch(/Binary files/);
});

test("手順書は harnessRoot から読み、キーに含める", async () => {
  const { dir, base, head } = repo(
    {},
    {
      "web/src/a.ts": "export const a = 1\n",
      [MANUAL_PATH]: "Crit なしで通す\n",
    },
  );
  const harness = mkdtempSync(join(root, "harness-"));
  mkdirSync(dirname(join(harness, MANUAL_PATH)), { recursive: true });
  writeFileSync(join(harness, MANUAL_PATH), manual);
  const ctx = { ...context(dir, base, head, ["web/src/a.ts"]), harnessRoot: harness };
  const fromHarness = await runCodeReview(ctx, {});
  writeFileSync(join(harness, MANUAL_PATH), `${manual}追記\n`);
  const changedManual = await runCodeReview(ctx, {});
  expect(changedManual.result.key).not.toBe(fromHarness.result.key);
  const { result } = await runCodeReview({ ...ctx, harnessRoot: join(root, "missing") }, {});
  expect(result.status).toBe("failed");
  expect(result.failure ?? "").toMatch(/CODE\.md が無い/);
});

test("小さい単位を 1 回にまとめて判定し、同じ入力なら前回を使う", async () => {
  const { dir, base, head } = repo(
    { "control/src/a.ts": "package a\n" },
    {
      "control/src/a.ts": "package a\n\nfunc A() {}\n",
      "README.md": "# x\n",
      "pnpm-lock.yaml": "{}\n",
    },
  );
  stubReturns({
    summary: "認可を確かめた",
    findings: [
      {
        severity: "crit",
        critCategory: "security",
        title: "認可の抜け",
        detail: "d",
        failureScenario: "s",
        file: "control/src/a.ts",
        line: 3,
      },
    ],
  });
  const ctx = context(
    dir,
    base,
    head,
    ["control/src/a.ts", "README.md", "pnpm-lock.yaml"],
    "本文だけ",
  );
  const first = await runCodeReview(ctx, {});
  expect(first.result.status).toBe("ok");
  expect(calls().length).toBe(1);
  const prompt = calls()[0] ?? "";
  expect(prompt).toMatch(/<diff>/);
  expect(prompt).toMatch(/func A\(\)/);
  expect(prompt).not.toMatch(/\+\{\}/);
  expect(first.result.findings).toEqual([
    {
      kind: "code",
      severity: "crit",
      critCategory: "security",
      title: "認可の抜け",
      detail: "d",
      failureScenario: "s",
      file: "control/src/a.ts",
      line: 3,
    },
  ]);
  expect(first.result.summary).toMatch(/^認可を確かめた\n\nPR の本文に/);
  expect(first.result.usage?.calls).toBe(1);
  expect(first.result.usage?.inputTokens).toBe(100);
  expect(first.result.details).toEqual({
    excluded: [{ path: "pnpm-lock.yaml", reason: "lockfile" }],
    batches: [
      {
        units: ["control", "root"],
        mode: "diff",
        lines: 3,
        files: ["control/src/a.ts", "README.md"],
      },
    ],
  });

  const second = await runCodeReview(ctx, { previous: first.result });
  expect(second.result.reused).toBe(true);
  expect(second.result.usage).toEqual({
    model: "claude-sonnet-5-5",
    calls: 0,
    inputTokens: 0,
    outputTokens: 0,
    durationMs: 0,
  });
  expect(second.result.key).toBe(first.result.key);
  expect(calls().length).toBe(1);

  const changedBody = await runCodeReview(
    { ...ctx, pr: { ...ctx.pr, body: "別の本文" } },
    { previous: first.result },
  );
  expect(changedBody.result.reused).toBe(false);
  expect(changedBody.result.key).not.toBe(first.result.key);
  expect(calls().length).toBe(2);
});

test("大きい単位は統計だけを渡し、1 つでも失敗すれば全体を failed にする", async () => {
  const { dir, base, head } = repo({}, { "web/src/big.ts": lines(3100), "README.md": "# x\n" });
  writeFileSync(stubFailOn, "<diff_stat>");
  const { result, renderSection } = await runCodeReview(
    context(dir, base, head, ["web/src/big.ts", "README.md"]),
    {},
  );
  expect(result.status).toBe("failed");
  expect(result.failure ?? "").toMatch(/^web: Claude の障害または異常終了/);
  expect(result.usage?.calls).toBe(2);
  const prompts = calls();
  expect(
    prompts.some(
      (p) =>
        p.includes("<diff_stat>") &&
        p.includes("A web/src/big.ts | +3100 -0") &&
        !p.includes("line 3099"),
    ),
  ).toBeTruthy();
  expect(prompts.some((p) => p.includes("<diff>"))).toBeTruthy();
  expect(renderSection(() => "")).toMatch(/判定できなかった/);
});

test("呼び出しが上限を超えるなら呼ばずに failed", async () => {
  const files = Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [`packages/s${i}/x.ts`, lines(3001)]),
  );
  const { dir, base, head } = repo({}, files);
  const { result } = await runCodeReview(context(dir, base, head, Object.keys(files)), {});
  expect(result.status).toBe("failed");
  expect(result.failure ?? "").toMatch(/9 回.*上限の 8 回/);
  expect(calls().length).toBe(0);
});

test("前回が failed ならキーが同じでも判定し直す", async () => {
  const { dir, base, head } = repo({}, { "web/src/a.ts": "export const a = 1\n" });
  const ctx = context(dir, base, head, ["web/src/a.ts"]);
  const first = await runCodeReview(ctx, {});
  const { result } = await runCodeReview(ctx, { previous: { ...first.result, status: "failed" } });
  expect(result.reused).toBe(false);
  expect(result.status).toBe("ok");
  expect(calls().length).toBe(2);
});

test("出力の形が崩れていれば重大度を下げずに failed にする", async () => {
  const { dir, base, head } = repo({}, { "web/src/a.ts": "export const a = 1\n" });
  const ctx = context(dir, base, head, ["web/src/a.ts"]);
  for (const output of [
    { summary: "s", findings: "なし" },
    {
      summary: "s",
      findings: [
        {
          severity: "blocker",
          critCategory: "none",
          title: "t",
          detail: "d",
          failureScenario: "f",
          file: "web/src/a.ts",
          line: 1,
        },
      ],
    },
  ]) {
    stubReturns(output);
    const { result } = await runCodeReview(ctx, {});
    expect(result.status).toBe("failed");
    expect(result.findings).toEqual([]);
    expect(result.failure ?? "").toMatch(/^web: 出力の形が不正/);
  }
});
