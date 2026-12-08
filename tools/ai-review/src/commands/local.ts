import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runCodeReview } from "../code/index.ts";
import { HUMAN_REVIEW_PATHS_FILE, matchHumanReview, parseHumanReviewPatterns } from "../paths.ts";
import type { RawUrl, ReviewOutcome } from "../review.ts";
import type { ReviewContext } from "../types.ts";
import { errorMessage, git, hasRevision, type Log, runReviews } from "./shared.ts";

export const DEFAULT_LOCAL_BASE = "origin/main";

export const EXIT_OK = 0;
export const EXIT_CRIT = 1;
export const EXIT_FAILED = 2;

export interface LocalOptions {
  base: string;
  title?: string;
  bodyFile?: string;
  noCode: boolean;
  model: string;
}

export interface LocalChange {
  repoRoot: string;
  baseSha: string;
  headSha: string;
  files: string[];
  title: string;
}

export function readLocalChange(cwd: string, baseRef: string): LocalChange {
  const repoRoot = git(cwd, "rev-parse", "--show-toplevel");
  if (!hasRevision(repoRoot, baseRef)) throw new Error(`base の ${baseRef} が見つからない`);
  const headSha = git(repoRoot, "rev-parse", "HEAD");
  const baseSha = git(repoRoot, "merge-base", baseRef, "HEAD");
  const names = git(repoRoot, "diff", "--name-only", "--no-renames", "-z", baseSha, headSha);
  const files = names.split("\0").filter((f) => f !== "");
  const title = git(repoRoot, "log", "-1", "--format=%s", headSha);
  return { repoRoot, baseSha, headSha, files, title };
}

export const UNCOMMITTED_NOTICE = "未コミットの変更は判定に含まれない";

export function hasUncommittedChanges(repoRoot: string): boolean {
  return git(repoRoot, "status", "--porcelain", "--untracked-files=normal") !== "";
}

export function buildLocalContext(
  change: LocalChange,
  input: { title?: string; body: string; model: string; workDir: string },
): ReviewContext {
  return {
    repo: "local",
    pr: {
      number: 0,
      title: input.title ?? change.title,
      body: input.body,
      headSha: change.headSha,
      baseSha: change.baseSha,
      baseRef: "main",
      defaultBranch: "main",
      state: "open",
      draft: false,
      merged: false,
      labels: [],
      author: "local",
      files: change.files,
    },
    repoRoot: change.repoRoot,
    harnessRoot: change.repoRoot,
    mergeSha: change.headSha,
    diffBaseSha: change.baseSha,
    workDir: input.workDir,
    model: input.model,
    dryRun: true,
  };
}

export function localRawUrl(artifactsDir: string): RawUrl {
  return (path) => join(artifactsDir, path.slice(path.indexOf("/") + 1));
}

export function localExitCode(outcomes: ReviewOutcome[]): number {
  if (outcomes.some((o) => o.result.findings.some((f) => f.severity === "crit"))) return EXIT_CRIT;
  if (outcomes.some((o) => o.result.status === "failed")) return EXIT_FAILED;
  return EXIT_OK;
}

function humanReviewNotice(change: LocalChange, baseRef: string): string | undefined {
  const spec = `${baseRef}:${HUMAN_REVIEW_PATHS_FILE}`;
  if (!hasRevision(change.repoRoot, spec)) return undefined;
  const patterns = parseHumanReviewPatterns(git(change.repoRoot, "show", spec));
  const matches = matchHumanReview(change.files, patterns);
  if (matches.length === 0) return undefined;
  const lines = matches.map((m) => `- \`${m.file}\` (\`${m.pattern}\`)`);
  return ["要人間パスを含むので、PR は AI レビューが通っても人のレビューが要る:", ...lines].join(
    "\n",
  );
}

export async function localCommand(opts: LocalOptions, out: Log, log: Log): Promise<number> {
  try {
    return await reviewLocal(opts, out, log);
  } catch (error) {
    log(`判定に失敗した: ${errorMessage(error)}`);
    return EXIT_FAILED;
  }
}

async function reviewLocal(opts: LocalOptions, out: Log, log: Log): Promise<number> {
  const change = readLocalChange(process.cwd(), opts.base);
  if (hasUncommittedChanges(change.repoRoot)) log(UNCOMMITTED_NOTICE);
  log(
    `${opts.base} (${change.baseSha.slice(0, 7)}) から HEAD (${change.headSha.slice(0, 7)}) までのコミット済みの変更 ${change.files.length} ファイルを判定する`,
  );
  const body = opts.bodyFile ? readFileSync(resolve(opts.bodyFile), "utf8") : "";
  const workDir = mkdtempSync(join(tmpdir(), "ai-review-local-"));
  const ctx = buildLocalContext(change, {
    ...(opts.title ? { title: opts.title } : {}),
    body,
    model: opts.model,
    workDir,
  });
  if (opts.noCode) {
    log("実行する判定が無い (--no-code)");
    return EXIT_OK;
  }
  const outcomes = await runReviews({ code: true }, { code: runCodeReview }, ctx);
  for (const outcome of outcomes)
    out(outcome.renderSection(localRawUrl(outcome.artifactsDir ?? workDir)));
  const notice = humanReviewNotice(change, opts.base);
  if (notice) out(notice);
  out(
    JSON.stringify(
      outcomes.flatMap((o) => o.result.findings),
      null,
      2,
    ),
  );
  const code = localExitCode(outcomes);
  if (code === EXIT_CRIT) log("Crit がある。直してから PR を作る");
  if (code === EXIT_FAILED) log("判定に失敗したものがある。上の出力を見て、直して回し直す");
  return code;
}
