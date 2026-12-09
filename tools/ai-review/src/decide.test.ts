import { expect, test } from "vitest";
import type { DecisionInput } from "./decide.ts";
import { decide } from "./decide.ts";
import type { Finding, ReviewResult, Severity } from "./types.ts";
import { LABELS } from "./types.ts";

function finding(severity: Severity, extra: Partial<Finding> = {}): Finding {
  return {
    kind: "code",
    severity,
    title: `${severity} の指摘`,
    detail: "",
    failureScenario: "",
    ...extra,
  };
}

function result(extra: Partial<ReviewResult> = {}): ReviewResult {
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

function input(extra: Partial<DecisionInput> = {}): DecisionInput {
  return {
    results: [result()],
    humanMatches: [],
    labels: [],
    draft: false,
    ...extra,
  };
}

const human = [{ file: ".github/x.yml", pattern: ".github/**" }];

test("Crit が無く要人間パスにも当たらなければマージ候補", () => {
  const d = decide(
    input({
      results: [result({ findings: [finding("major"), finding("minor"), finding("nit")] })],
    }),
  );
  expect(d.outcome).toBe("merge-candidate");
  expect(d.label).toBe(LABELS.approved);
});

test("Crit が 1 つでもあれば blocked で、理由に場所を書く", () => {
  const d = decide(
    input({
      results: [
        result({
          findings: [
            finding("crit", { title: "崩れ" }),
            finding("crit", { file: "a.go", line: 3, title: "認可の抜け" }),
          ],
        }),
      ],
    }),
  );
  expect(d.outcome).toBe("blocked");
  expect(d.label).toBe(LABELS.blocked);
  expect(d.reasons).toEqual(["code の Crit: 崩れ", "code の Crit: 認可の抜け (a.go:3)"]);
});

test("失敗した判定があれば、Crit や要人間パスより先に unverified", () => {
  const d = decide(
    input({
      results: [result({ findings: [finding("crit")], status: "failed", failure: "使用量の上限" })],
      humanMatches: human,
    }),
  );
  expect(d.outcome).toBe("unverified");
  expect(d.reasons).toEqual(["code の判定に失敗した: 使用量の上限"]);
});

test("要人間パスに当たれば human。Crit の有無は状態ラベルと理由に残す", () => {
  const clean = decide(input({ humanMatches: human }));
  expect(clean.outcome).toBe("human");
  expect(clean.label).toBe(LABELS.approved);
  expect(clean.reasons).toEqual(["要人間パスを含む: `.github/x.yml` (`.github/**`)"]);

  const crit = decide(
    input({
      humanMatches: human,
      results: [result({ findings: [finding("crit", { title: "x" })] })],
    }),
  );
  expect(crit.outcome).toBe("human");
  expect(crit.label).toBe(LABELS.blocked);
  expect(crit.reasons.length).toBe(2);
});

test("要人間パスだけの PR は判定が無くても human", () => {
  const d = decide(input({ humanMatches: human, results: [] }));
  expect(d.outcome).toBe("human");
});

test("コードの判定が無い・skipped なら unverified", () => {
  for (const results of [[], [result({ status: "skipped" })]]) {
    const d = decide(input({ results }));
    expect(d.outcome).toBe("unverified");
    expect(d.label).toBe(LABELS.unverified);
    expect(d.reasons).toEqual(["コードの判定が無い"]);
  }
});

test("no-auto-merge とドラフトはマージ候補のまま理由に書く", () => {
  const d = decide(input({ labels: [LABELS.noAutoMerge], draft: true }));
  expect(d.outcome).toBe("merge-candidate");
  expect(d.reasons.length).toBe(3);
  expect(d.reasons[1] ?? "").toMatch(/no-auto-merge/);
  expect(d.reasons[2] ?? "").toMatch(/ドラフト/);
});

test("前回のラベルの needs-human-review は判定に使わない", () => {
  expect(decide(input({ labels: [LABELS.human] })).outcome).toBe("merge-candidate");
});
