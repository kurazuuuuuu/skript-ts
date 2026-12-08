import { matchesGlob } from "node:path";
import { expect, test } from "vitest";
import type { GitHub } from "./github/index.ts";
import {
  changedPaths,
  findHumanReviewPaths,
  globToRegExp,
  HUMAN_REVIEW_PATHS_FILE,
  matchHumanReview,
  parseHumanReviewPatterns,
} from "./paths.ts";

const match = (file: string, pattern: string) => globToRegExp(pattern).test(file);

test("** はディレクトリをまたぎ、* はまたがない", () => {
  expect(match("a/b/c.ts", "a/**")).toBe(true);
  expect(match("a/b.ts", "a/*")).toBe(true);
  expect(match("a/b/c.ts", "a/*")).toBe(false);
  expect(match("CLAUDE.md", "**/CLAUDE.md")).toBe(true);
  expect(match("x/y/CLAUDE.md", "**/CLAUDE.md")).toBe(true);
  expect(match("x/yCLAUDE.md", "**/CLAUDE.md")).toBe(false);
  expect(match("control/src/auth/a/myauth.ts", "control/*/auth/**/*auth*")).toBe(true);
  expect(match("control/src/auth/a/b/myauth.ts", "control/*/auth/**/*auth*")).toBe(true);
  expect(match("control/src/x/auth/myauth.ts", "control/*/auth/**/*auth*")).toBe(false);
  expect(match("deploy/node/ami/build.sh", "deploy/node/ami/**")).toBe(true);
  expect(match("deploy/node/amix.sh", "deploy/node/ami/**")).toBe(false);
});

test("dorny/paths-filter と同じく dot: true で . 始まりにも当たる", () => {
  expect(match("a/.hidden/x", "a/**")).toBe(true);
  expect(match(".github/workflows/ci.yml", ".github/**")).toBe(true);
  expect(match(".claude/CLAUDE.md", "**/CLAUDE.md")).toBe(true);
  expect(match("x/.env", "x/*")).toBe(true);
});

test("記号はそのまま文字として扱い、? と {} と [] は glob として扱う", () => {
  expect(match("web/docs/terms.md", "web/docs/terms.md")).toBe(true);
  expect(match("web/docs/termsxmd", "web/docs/terms.md")).toBe(false);
  expect(match("a/b.ts", "a/?.ts")).toBe(true);
  expect(match("a/b.vue", "a/*.{ts,vue}")).toBe(true);
  expect(match("a/b.js", "a/*.{ts,vue}")).toBe(false);
  expect(match("a/b1", "a/b[0-9]")).toBe(true);
  expect(match("a/bx", "a/b[!x]")).toBe(false);
});

test(". 始まりを含まない入力では node:path の matchesGlob と一致する", () => {
  const files = [
    "a/b/c.ts",
    "a/b.ts",
    "CLAUDE.md",
    "x/y/CLAUDE.md",
    "control/src/auth/foo/myauth.ts",
    "docs/a.md",
    "a/b/c/d/e.go",
  ];
  const patterns = [
    "a/**",
    "a/*",
    "**/CLAUDE.md",
    "control/*/auth/**/*auth*",
    "docs/**",
    "**",
    "*",
    "a/**/e.go",
    "**/*.md",
  ];
  for (const file of files) {
    for (const pattern of patterns) {
      expect(match(file, pattern)).toBe(matchesGlob(file, pattern));
    }
  }
});

const yaml = `# コメント
human_review:
  # 判定の仕組み自体
  - '.github/**'
  - "tools/ai-review/**"
  - terraform/** # 本番の権限
  # 利用規約

  - 'web/docs/terms.md'
other:
  - 'ignored/**'
`;

test("human_review: の下の列だけを読む", () => {
  expect(parseHumanReviewPatterns(yaml)).toEqual([
    ".github/**",
    "tools/ai-review/**",
    "terraform/**",
    "web/docs/terms.md",
  ]);
});

test("当たったファイルと最初に当たったパターンを返す", () => {
  const patterns = parseHumanReviewPatterns(yaml);
  expect(
    matchHumanReview(["web/x.ts", ".github/a.yml", "ignored/x", ".github/a.yml"], patterns),
  ).toEqual([{ file: ".github/a.yml", pattern: ".github/**" }]);
});

test("リネーム元も照合する", () => {
  const paths = changedPaths([
    { filename: "docs/x.md", previousFilename: ".github/x.md", status: "renamed" },
  ]);
  expect(matchHumanReview(paths, [".github/**"])).toEqual([
    { file: ".github/x.md", pattern: ".github/**" },
  ]);
});

function fakeReader(content: string | null): { gh: GitHub; refs: string[] } {
  const refs: string[] = [];
  const reader: Pick<GitHub, "readFile"> = {
    async readFile(path, ref) {
      expect(path).toBe(HUMAN_REVIEW_PATHS_FILE);
      refs.push(ref);
      return content === null ? null : Buffer.from(content);
    },
  };
  return { gh: reader as GitHub, refs };
}

test("main の設定を読んで照合する", async () => {
  const { gh, refs } = fakeReader(yaml);
  const matches = await findHumanReviewPaths(
    gh,
    [{ filename: "tools/ai-review/src/a.ts", status: "modified" }],
    "main",
  );
  expect(refs).toEqual(["main"]);
  expect(matches).toEqual([{ file: "tools/ai-review/src/a.ts", pattern: "tools/ai-review/**" }]);
});

test("設定が読めない・空なら要人間として扱う", async () => {
  expect((await findHumanReviewPaths(fakeReader(null).gh, [], "main")).length).toBe(1);
  expect((await findHumanReviewPaths(fakeReader("human_review:\n").gh, [], "main")).length).toBe(1);
});

test("変更ファイルが API の上限 (3000 件) に達したら要人間として扱う", async () => {
  const files = Array.from({ length: 3000 }, (_, i) => ({
    filename: `web/x/${i}.ts`,
    status: "modified",
  }));
  const matches = await findHumanReviewPaths(fakeReader(yaml).gh, files, "main");
  expect(matches.length).toBe(1);
  expect(matches[0]?.pattern ?? "").toMatch(/3000/);
  expect(await findHumanReviewPaths(fakeReader(yaml).gh, files.slice(1), "main")).toEqual([]);
});
