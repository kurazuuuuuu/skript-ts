import type { GitHub, InlineComment, PullFile } from "../github/index.ts";
import type { ReviewOutcome } from "../review.ts";
import type { Finding, ReviewContext, Severity } from "../types.ts";

export const INLINE_MARKER = "<!-- ai-review:inline -->";

const SEVERITY_LABEL: Record<Severity, string> = {
  crit: "Crit",
  major: "Major",
  minor: "Minor",
  nit: "nit",
};

export function rightSideLines(patch: string): Set<number> {
  const lines = new Set<number>();
  let line = 0;
  let inHunk = false;
  for (const text of patch.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) {
      line = Number(hunk[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || !(text.startsWith("+") || text.startsWith(" "))) continue;
    lines.add(line);
    line++;
  }
  return lines;
}

export function normalizePath(path: string): string {
  return path.replace(/^\.\//, "");
}

export function inlineBody(f: Finding): string {
  const parts = [`**[${SEVERITY_LABEL[f.severity]}]** ${f.title}`];
  if (f.detail) parts.push(f.detail);
  if (f.failureScenario) parts.push(`壊れる例: ${f.failureScenario}`);
  return parts.join("\n\n");
}

export function selectInlineComments(
  findings: Finding[],
  files: PullFile[],
  shiftedFiles: ReadonlySet<string> = new Set(),
): InlineComment[] {
  const commentable = new Map<string, Set<number>>();
  for (const file of files) {
    if (file.patch !== undefined && !shiftedFiles.has(file.filename)) {
      commentable.set(file.filename, rightSideLines(file.patch));
    }
  }
  const comments: InlineComment[] = [];
  for (const f of findings) {
    if (f.kind !== "code" || !f.file || !f.line) continue;
    const path = normalizePath(f.file);
    if (!commentable.get(path)?.has(f.line)) continue;
    comments.push({ path, line: f.line, body: inlineBody(f) });
  }
  return comments;
}

async function filesShiftedByBase(
  gh: GitHub,
  ctx: ReviewContext,
  files: PullFile[],
): Promise<Set<string>> {
  const { headSha } = ctx.pr;
  if (ctx.mergeSha === headSha) return new Set();
  const compared = await gh.compareFiles(headSha, ctx.mergeSha);
  return compared.complete ? new Set(compared.files) : new Set(files.map((f) => f.filename));
}

export async function postInlineReview(
  gh: GitHub,
  ctx: ReviewContext,
  outcomes: ReviewOutcome[],
  log: (message: string) => void,
): Promise<void> {
  const { number, headSha } = ctx.pr;
  const files = await gh.listPullFiles(number);
  const shifted = await filesShiftedByBase(gh, ctx, files);
  const findings = outcomes.flatMap((o) => o.result.findings);
  const comments = selectInlineComments(findings, files, shifted);
  if (comments.length === 0) return;
  const reviews = await gh.listReviews(number);
  if (reviews.some((r) => r.commitId === headSha && r.body.includes(INLINE_MARKER))) {
    log(`apply: ${headSha.slice(0, 7)} のインラインコメントは付け済み`);
    return;
  }
  await gh.createReview(number, {
    commitId: headSha,
    body: `${INLINE_MARKER}\nAI レビューのコードの指摘 (head \`${headSha.slice(0, 7)}\`)。diff に無い行の指摘は PR のコメントにまとめています。`,
    comments,
  });
}
