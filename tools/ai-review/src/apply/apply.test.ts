import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { Decision } from "../decide.ts";
import { LABELS } from "../types.ts";
import { applyReview, INLINE_MARKER, rawUrlFor, stageArtifacts } from "./index.ts";
import {
  approved,
  blocked,
  context,
  type FakeOptions,
  fakeGitHub,
  finding,
  outcome,
  pullState,
  quiet,
  result,
} from "./test-helpers.ts";

test("rawUrl はコミットのルートからのパスを指す", () => {
  expect(rawUrlFor("o/r", "c1")("visual/watch light/after.png")).toBe(
    "https://github.com/o/r/blob/c1/visual/watch%20light/after.png?raw=true",
  );
  expect(rawUrlFor("o/r", "ai-review/pr-1")("results/code.json")).toBe(
    "https://github.com/o/r/blob/ai-review/pr-1/results/code.json?raw=true",
  );
});

test("成果物を種類ごとのディレクトリへ、結果を results/<kind>.json へ置く", () => {
  const artifacts = mkdtempSync(join(tmpdir(), "ai-review-test-art-"));
  writeFileSync(join(artifacts, "a.png"), "png");
  const dir = mkdtempSync(join(tmpdir(), "ai-review-test-stage-"));
  stageArtifacts([{ result: result(), artifactsDir: artifacts, renderSection: () => "" }], dir);
  expect(readdirSync(dir).sort()).toEqual(["code", "results"]);
  expect(readdirSync(join(dir, "results")).sort()).toEqual(["code.json"]);
  expect(readFileSync(join(dir, "code", "a.png"), "utf8")).toBe("png");
  expect(JSON.parse(readFileSync(join(dir, "results", "code.json"), "utf8")).kind).toBe("code");
});

test("マージ候補は結果を反映し、最後に head にステータス success を出す。マージはしない", async () => {
  const { gh, writes } = fakeGitHub({ state: pullState() });
  const r = await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
    decision: approved,
    runUrl: "https://example.com/run/1",
    log: quiet,
  });
  expect(r.status).toBe("applied");
  expect(r.commitStatus).toEqual({ state: "success", description: "Crit なし" });
  expect(writes).toEqual([
    "push code.json",
    expect.stringMatching(/^upsertComment \*\*結果: `ai-review:approved`\*\*/),
    "createReview 1",
    `addLabels ${LABELS.approved}`,
    `removeLabel ${LABELS.pending}`,
    "status head1 ai-review=success https://example.com/run/1",
  ]);
});

test("Crit・要人間パス・判定できない・no-auto-merge はステータスを failure にする", async () => {
  const cases: [Decision, string[]][] = [
    [blocked, [LABELS.pending]],
    [{ outcome: "human", reasons: [], label: LABELS.approved }, [LABELS.pending]],
    [{ outcome: "unverified", reasons: ["code の判定に失敗した"], label: LABELS.unverified }, []],
    [approved, [LABELS.pending, LABELS.noAutoMerge]],
  ];
  for (const [decision, labels] of cases) {
    const { gh, writes } = fakeGitHub({ state: pullState({ labels }) });
    const r = await applyReview({
      gh,
      ctx: context(),
      outcomes: [outcome()],
      decision,
      log: quiet,
    });
    expect(r.commitStatus?.state).toBe("failure");
    expect(writes.at(-1)).toBe("status head1 ai-review=failure -");
  }
});

test("no-auto-merge は呼び出し時の ctx ではなく取り直した PR のラベルで見る", async () => {
  const { gh } = fakeGitHub({ state: pullState({ labels: [LABELS.noAutoMerge] }) });
  const r = await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome()],
    decision: approved,
    log: quiet,
  });
  expect(r.commitStatus?.state).toBe("failure");
  expect(r.commitStatus?.description).toMatch(/no-auto-merge/);
});

test("ステータスの説明に理由を入れる", async () => {
  const { gh } = fakeGitHub({ state: pullState() });
  const r = await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome()],
    decision: blocked,
    log: quiet,
  });
  expect(r.commitStatus?.description).toBe("Crit 1 件: code の Crit: 認可の抜け");
});

test("判定した head と PR の head が違えば何も書かない", async () => {
  const { gh, writes } = fakeGitHub({ state: pullState({ headSha: "head2" }) });
  const r = await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome()],
    decision: approved,
    log: quiet,
  });
  expect(r.status).toBe("stale");
  expect(writes).toEqual([]);
});

test("PR が open でなければ何も書かずに stale", async () => {
  const { gh, writes } = fakeGitHub({ state: pullState({ state: "closed", merged: true }) });
  const r = await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome()],
    decision: approved,
    log: quiet,
  });
  expect(r.status).toBe("stale");
  expect(r.reason).toMatch(/マージ済み/);
  expect(writes).toEqual([]);
});

test("同じ head のインラインコメントは 2 度付けない", async () => {
  const { gh, writes } = fakeGitHub({
    state: pullState(),
    reviews: [{ id: 1, commitId: "head1", body: `${INLINE_MARKER}\n...` }],
  });
  await applyReview({
    gh,
    ctx: context(),
    outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
    decision: blocked,
    log: quiet,
  });
  expect(writes.some((w) => w.startsWith("createReview"))).toBe(false);
});

test("dry-run では書き込みをせず、ステータスも含めて予定をログに出す", async () => {
  const { gh, writes } = fakeGitHub({ state: pullState() });
  const logs: string[] = [];
  const r = await applyReview({
    gh,
    ctx: context({ dryRun: true }),
    outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
    decision: approved,
    log: (m) => logs.push(m),
  });
  expect(writes).toEqual([]);
  expect(r.status).toBe("applied");
  expect(logs.some((l) => l.includes("[dry-run] head1 にステータス ai-review=success"))).toBe(true);
  expect(logs.some((l) => l.includes("[dry-run] ai-review/pr-1 に push する"))).toBe(true);
  expect(logs.some((l) => l.includes("blob/ai-review/pr-1/results/code.json?raw=true"))).toBe(true);
});

test("main が同じファイルを変えていれば行がずれうるのでインラインにしない", async () => {
  for (const compare of [
    async () => ({ files: ["a.ts"], complete: true }),
    async () => ({ files: ["z.ts"], complete: false }),
  ]) {
    const { gh, writes } = fakeGitHub({ state: pullState(), compare });
    await applyReview({
      gh,
      ctx: context(),
      outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
      decision: blocked,
      log: quiet,
    });
    expect(writes.some((w) => w.startsWith("createReview"))).toBe(false);
  }
});

test("マージ結果が head と同じなら比較せずにインラインにする", async () => {
  const { gh, writes } = fakeGitHub({
    state: pullState(),
    compare: async () => {
      throw new Error("比較しない");
    },
  });
  await applyReview({
    gh,
    ctx: context({ mergeSha: "head1" }),
    outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
    decision: blocked,
    log: quiet,
  });
  expect(writes).toContain("createReview 1");
});

test("インラインの投稿や比較に失敗しても警告にとどめてステータスまで進む", async () => {
  const failures: Partial<FakeOptions>[] = [
    { reviewFails: true },
    {
      compare: async () => {
        throw new Error("404");
      },
    },
  ];
  for (const opts of failures) {
    const { gh, writes } = fakeGitHub({ state: pullState(), ...opts });
    const logs: string[] = [];
    const r = await applyReview({
      gh,
      ctx: context(),
      outcomes: [outcome([finding({ file: "a.ts", line: 2 })])],
      decision: blocked,
      log: (m) => logs.push(m),
    });
    expect(r.status).toBe("applied");
    expect(writes).toContain(`addLabels ${LABELS.blocked}`);
    expect(writes.at(-1)).toBe("status head1 ai-review=failure -");
    expect(logs.some((l) => l.startsWith("::warning::インラインコメント"))).toBe(true);
  }
});

test("コメントに結果の sha256 を入れる", async () => {
  const { gh } = fakeGitHub({ state: pullState() });
  const bodies: string[] = [];
  gh.upsertComment = async (_n, _m, body) => {
    bodies.push(body);
  };
  await applyReview({ gh, ctx: context(), outcomes: [outcome()], decision: approved, log: quiet });
  expect(bodies[0]).toMatch(/<!-- ai-review:results \{"code":"[0-9a-f]{64}"\} -->/);
});
