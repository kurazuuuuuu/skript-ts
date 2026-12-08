import { expect, test } from "vitest";
import {
  bodySectionsNote,
  checkOutput,
  type FileFacts,
  mergeOutputs,
  missingBodySections,
  normalizeFinding,
  OUTPUT_SCHEMA,
} from "./output.ts";

const facts: FileFacts = {
  changed: new Set(["a.ts", "b.ts", "gone.ts"]),
  deleted: new Set(["gone.ts"]),
};

const base = { title: "t", detail: "d", failureScenario: "s" };

test("スキーマの critCategory はコードの 4 つと none だけ", () => {
  expect(OUTPUT_SCHEMA.properties.findings.items.properties.critCategory.enum).toEqual([
    "staging-broken",
    "data-loss",
    "security",
    "agreement",
    "none",
  ]);
});

test("normalizeFinding は crit のカテゴリを残し kind を code にする", () => {
  expect(
    normalizeFinding(
      { ...base, severity: "crit", critCategory: "security", file: "a.ts", line: 12 },
      facts,
    ),
  ).toEqual({
    kind: "code",
    severity: "crit",
    critCategory: "security",
    title: "t",
    detail: "d",
    failureScenario: "s",
    file: "a.ts",
    line: 12,
  });
});

test("normalizeFinding はカテゴリの無い crit を crit のまま残す", () => {
  const f = normalizeFinding(
    { ...base, severity: "crit", critCategory: "none", file: "a.ts", line: 1 },
    facts,
  );
  expect(f.severity).toBe("crit");
  expect(f.critCategory).toBe(undefined);
});

test("normalizeFinding は見た目のカテゴリを落とし crit は残す", () => {
  const f = normalizeFinding(
    { ...base, severity: "crit", critCategory: "visual-suspicious" },
    facts,
  );
  expect(f.severity).toBe("crit");
  expect(f.critCategory).toBe(undefined);
});

test("normalizeFinding は crit 以外のカテゴリを落とす", () => {
  const f = normalizeFinding(
    { ...base, severity: "minor", critCategory: "security", file: "a.ts", line: 3 },
    facts,
  );
  expect(f.critCategory).toBe(undefined);
  expect(f.severity).toBe("minor");
});

test("normalizeFinding は変更されていないファイルを detail に移す", () => {
  const f = normalizeFinding({ ...base, severity: "major", file: "README.md", line: 4 }, facts);
  expect(f.file).toBe(undefined);
  expect(f.line).toBe(undefined);
  expect(f.detail).toBe("`README.md`: d");
});

test("normalizeFinding は先頭の ./ を外し、不正な行と削除されたファイルの行を落とす", () => {
  expect(normalizeFinding({ ...base, severity: "nit", file: "./a.ts", line: 2 }, facts).file).toBe(
    "a.ts",
  );
  expect(normalizeFinding({ ...base, severity: "nit", file: "a.ts", line: 0 }, facts).line).toBe(
    undefined,
  );
  expect(normalizeFinding({ ...base, severity: "nit", file: "a.ts", line: 2.5 }, facts).line).toBe(
    undefined,
  );
  expect(normalizeFinding({ ...base, severity: "nit", file: "a.ts", line: null }, facts).line).toBe(
    undefined,
  );
  const gone = normalizeFinding({ ...base, severity: "major", file: "gone.ts", line: 7 }, facts);
  expect(gone.file).toBe("gone.ts");
  expect(gone.line).toBe(undefined);
});

function outputProblem(value: unknown): string | null {
  const checked = checkOutput(value);
  return checked.ok ? null : checked.error;
}

test("checkOutput は形の崩れた出力を挙げる", () => {
  const ok = { ...base, severity: "major", critCategory: "none", file: "a.ts", line: 3 };
  expect(outputProblem({ summary: "s", findings: [ok] })).toBeNull();
  expect(outputProblem({ summary: "s", findings: [] })).toBeNull();
  expect(outputProblem(null)).toMatch(/オブジェクトではない/);
  expect(outputProblem({ summary: "s", findings: "x" })).toMatch(/findings が配列ではない/);
  expect(outputProblem({ summary: "s" })).toMatch(/findings が配列ではない/);
  expect(outputProblem({ summary: 1, findings: [] })).toMatch(/summary/);
  expect(outputProblem({ summary: "s", findings: ["x"] })).toMatch(/1 件目/);
  expect(outputProblem({ summary: "s", findings: [{ ...ok, severity: "blocker" }] })).toMatch(
    /severity/,
  );
  expect(outputProblem({ summary: "s", findings: [{ ...ok, severity: undefined }] })).toMatch(
    /severity/,
  );
  expect(outputProblem({ summary: "s", findings: [{ ...ok, critCategory: "x" }] })).toMatch(
    /critCategory/,
  );
  expect(outputProblem({ summary: "s", findings: [{ ...ok, title: 1 }] })).toMatch(/title/);
  expect(outputProblem({ summary: "s", findings: [{ ...ok, line: "3" }] })).toMatch(/line/);
  expect(outputProblem({ summary: "s", findings: [{ ...ok, file: 3 }] })).toMatch(/file/);
});

test("mergeOutputs は重複を除き重大度順に並べ、要約に単位を付ける", () => {
  const dup = { ...base, severity: "major" as const, critCategory: "none", file: "a.ts", line: 3 };
  const merged = mergeOutputs(
    [
      {
        units: ["control"],
        output: {
          summary: "前半",
          findings: [
            { ...base, severity: "nit", critCategory: "none", file: "b.ts", line: 1 },
            dup,
          ],
        },
      },
      {
        units: ["node", "root"],
        output: {
          summary: "後半",
          findings: [
            dup,
            { ...base, severity: "crit", critCategory: "data-loss", file: "b.ts", line: 9 },
          ],
        },
      },
    ],
    facts,
  );
  expect(merged.findings.map((f) => [f.severity, f.file, f.line])).toEqual([
    ["crit", "b.ts", 9],
    ["major", "a.ts", 3],
    ["nit", "b.ts", 1],
  ]);
  expect(merged.summary).toBe("**control**: 前半\n\n**node・root**: 後半");
});

test("mergeOutputs は 1 回だけの呼び出しなら要約をそのまま使う", () => {
  expect(
    mergeOutputs([{ units: ["root"], output: { summary: " 要約 ", findings: [] } }], facts),
  ).toEqual({ summary: "要約", findings: [] });
});

test("missingBodySections は欠けた節を返す", () => {
  const body = "## 概要\nx\n\n##  合意したこと\n- a\n\n### 確認したこと\n";
  expect(missingBodySections(body)).toEqual(["確認したこと"]);
  expect(missingBodySections("## 概要\n## 合意したこと\n## 確認したこと")).toEqual([]);
});

test("bodySectionsNote は節がそろっていれば空", () => {
  expect(bodySectionsNote("## 概要\n## 合意したこと\n## 確認したこと")).toBe("");
  expect(bodySectionsNote("")).toMatch(
    /`## 概要`・`## 合意したこと`・`## 確認したこと` の節が無い。.*3 節/,
  );
});
