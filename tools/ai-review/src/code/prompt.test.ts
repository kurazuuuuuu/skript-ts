import { expect, test } from "vitest";
import type { ReviewContext } from "../types.ts";
import { buildPrompt } from "./prompt.ts";

function context(number: number): ReviewContext {
  return {
    repo: "o/r",
    pr: {
      number,
      title: "feat: 題",
      body: "",
      headSha: "h",
      baseSha: "b",
      baseRef: "main",
      defaultBranch: "main",
      state: "open",
      draft: false,
      merged: false,
      labels: [],
      author: "a",
      files: ["node/a.ts", "refs/x.ts"],
    },
    repoRoot: "/",
    harnessRoot: "/",
    mergeSha: "h",
    diffBaseSha: "b",
    workDir: "/",
    model: "m",
    dryRun: false,
  };
}

const batch = {
  units: ["node"],
  files: [{ path: "node/a.ts", added: 1, deleted: 0, status: "M" as const }],
  lines: 1,
  mode: "diff" as const,
};

test("PR 番号があれば見出しに付け、手元の判定 (0) では付けない", () => {
  expect(buildPrompt(context(12), batch, "+a", []).split("\n")[0]).toBe("# PR #12 feat: 題");
  expect(buildPrompt(context(0), batch, "+a", []).split("\n")[0]).toBe("# feat: 題");
});

test("判定から外したファイルを理由付きで並べる", () => {
  const prompt = buildPrompt(context(1), batch, "+a", [{ path: "refs/x.ts", reason: "reference" }]);
  expect(prompt).toContain("## 判定から外したファイル (1 件、lockfile・バイナリ・参考ファイル)");
  expect(prompt).toContain("- refs/x.ts (reference)");
  expect(prompt).toContain("(本文なし)");
});
