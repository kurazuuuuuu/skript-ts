import { expect, test } from "vitest";
import type { PullFile } from "../github/index.ts";
import { rightSideLines, selectInlineComments } from "./inline.ts";
import { finding, PATCH } from "./test-helpers.ts";

test("patch の右側の行 (追加と文脈) だけを拾う", () => {
  expect([...rightSideLines(PATCH)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 11, 12]);
  expect([...rightSideLines("")]).toEqual([]);
});

test("diff にある行のコードの指摘だけをインラインにする", () => {
  const files: PullFile[] = [
    { filename: "a.ts", status: "modified", patch: PATCH },
    { filename: "bin.png", status: "added" },
  ];
  const comments = selectInlineComments(
    [
      finding({ file: "./a.ts", line: 2, severity: "nit", title: "命名" }),
      finding({ file: "a.ts", line: 5 }),
      finding({ file: "a.ts" }),
      finding({ file: "bin.png", line: 1 }),
      finding({ file: "other.ts", line: 1 }),
    ],
    files,
  );
  expect(comments).toHaveLength(1);
  expect(comments[0]?.path).toBe("a.ts");
  expect(comments[0]?.line).toBe(2);
  expect(comments[0]?.body).toMatch(/^\*\*\[nit\]\*\* 命名/);
  expect(comments[0]?.body).toMatch(/壊れる例: f/);
});
