import { expect, test } from "vitest";
import type { ReviewResult } from "../types.ts";
import { renderCodeSection } from "./render.ts";

const usage = {
  model: "claude-sonnet-5-5",
  calls: 2,
  inputTokens: 12345,
  outputTokens: 678,
  durationMs: 41_600,
};

function result(extra: Partial<ReviewResult>): ReviewResult {
  return {
    kind: "code",
    status: "ok",
    key: "k",
    summary: "",
    findings: [],
    reused: false,
    ...extra,
  };
}

test("renderCodeSection は件数・Crit・その他の表・要約・使用量を出す", () => {
  const md = renderCodeSection(
    result({
      summary: "要約です",
      usage,
      details: { excluded: [{ path: "package-lock.json", reason: "lockfile" }], batches: [] },
      findings: [
        {
          kind: "code",
          severity: "crit",
          critCategory: "security",
          title: "認可の抜け",
          detail: "メンバーか\n確かめていない",
          failureScenario: "他人が見える",
          file: "a.go",
          line: 10,
        },
        {
          kind: "code",
          severity: "major",
          title: "ADR と | 食い違い",
          detail: "",
          failureScenario: "",
          file: "b.ts",
          line: 3,
        },
        { kind: "code", severity: "nit", title: "名前", detail: "", failureScenario: "" },
      ],
    }),
  );
  expect(md).toBe(
    [
      "### コード",
      "",
      "Crit 1 / Major 1 / Minor 0 / nit 1",
      "",
      "#### Crit (マージを止める)",
      "",
      "- **認可の抜け** [security] `a.go:10`",
      "  - 理由: メンバーか 確かめていない",
      "  - 壊れる例: 他人が見える",
      "",
      "#### その他の指摘",
      "",
      "| 場所 | 重大度 | 内容 |",
      "| --- | --- | --- |",
      "| `b.ts:3` | Major | ADR と \\| 食い違い |",
      "| - | nit | 名前 |",
      "",
      "要約です",
      "",
      "<sub>claude-sonnet-5-5 ・ 呼び出し 2 回 ・ 42 秒 ・ 入力 12,345 / 出力 678 トークン</sub><br><sub>判定から外したファイル 1 件 (lockfile・バイナリ・参考ファイル)</sub>",
    ].join("\n"),
  );
});

test("renderCodeSection は指摘が無ければ件数と要約だけ", () => {
  expect(renderCodeSection(result({ summary: "問題なし" }))).toBe(
    "### コード\n\nCrit 0 / Major 0 / Minor 0 / nit 0\n\n問題なし",
  );
});

test("renderCodeSection は再利用を明記する", () => {
  expect(renderCodeSection(result({ reused: true, usage }))).toMatch(/前回の判定を使った/);
});

test("renderCodeSection は skipped と failed を出す", () => {
  expect(renderCodeSection(result({ status: "skipped", summary: "対象なし" }))).toBe(
    "### コード\n\n対象なし",
  );
  expect(renderCodeSection(result({ status: "failed", failure: "使用量の上限" }))).toBe(
    "### コード\n\n判定できなかった: 使用量の上限",
  );
});
