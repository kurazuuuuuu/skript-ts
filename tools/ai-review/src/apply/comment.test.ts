import { expect, test } from "vitest";
import { COMMENT_MARKER, LABELS } from "../types.ts";
import { buildComment } from "./comment.ts";
import { approved } from "./test-helpers.ts";

test("コメントは目印・結論・理由・各節の順で、マージはしないと書く", () => {
  const body = buildComment({
    decision: approved,
    headSha: "abcdef0123",
    labels: [],
    sections: ["### コード", "  ", "### 見た目"],
  });
  expect(body.startsWith(`${COMMENT_MARKER}\n`)).toBe(true);
  expect(body).toMatch(/\*\*結果: `ai-review:approved`\*\* — Crit なし。`ai-review` を success/);
  expect(body).toMatch(/head `abcdef0`/);
  expect(body.indexOf("- すべての判定")).toBeLessThan(body.indexOf("### コード"));
  expect(body.indexOf("### コード")).toBeLessThan(body.indexOf("### 見た目"));
  const held = buildComment({
    decision: approved,
    headSha: "a",
    labels: [LABELS.noAutoMerge],
    sections: [],
  });
  expect(held).toMatch(/no-auto-merge` のため `ai-review` を failure/);
});
