import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Decision } from "../decide.ts";
import { serializeResult } from "../followup.ts";
import { type GitHub, prBranch } from "../github/index.ts";
import type { RawUrl, ReviewOutcome } from "../review.ts";
import { COMMENT_MARKER, type ReviewContext } from "../types.ts";
import { buildComment } from "./comment.ts";
import { dryRunGitHub } from "./dry-run.ts";
import { normalizePath, postInlineReview } from "./inline.ts";
import { setStateLabels } from "./labels.ts";
import { type ReviewStatus, reviewStatus, setReviewStatus } from "./status.ts";

export { buildComment } from "./comment.ts";
export { dryRunGitHub } from "./dry-run.ts";
export { INLINE_MARKER, rightSideLines, selectInlineComments } from "./inline.ts";
export { labelChanges, markPending, setStateLabels } from "./labels.ts";
export {
  PENDING_STATUS,
  type ReviewStatus,
  reviewStatus,
  setReviewStatus,
  unverifiedStatus,
} from "./status.ts";

export function rawUrlFor(repo: string, commit: string): RawUrl {
  return (path) => {
    const encoded = normalizePath(path).split("/").map(encodeURIComponent).join("/");
    const ref = encodeURIComponent(commit).replace(/%2F/g, "/");
    return `https://github.com/${repo}/blob/${ref}/${encoded}?raw=true`;
  };
}

export function stageArtifacts(outcomes: ReviewOutcome[], dir: string): void {
  mkdirSync(join(dir, "results"), { recursive: true });
  for (const { result, artifactsDir } of outcomes) {
    if (artifactsDir) cpSync(artifactsDir, join(dir, result.kind), { recursive: true });
    writeFileSync(join(dir, "results", `${result.kind}.json`), serializeResult(result));
  }
}

export type ApplyStatus = "stale" | "applied";

export interface ApplyResult {
  status: ApplyStatus;
  reason?: string;
  commitStatus?: ReviewStatus;
}

export interface ApplyArgs {
  gh: GitHub;
  ctx: ReviewContext;
  outcomes: ReviewOutcome[];
  decision: Decision;
  runUrl?: string;
  log?: (message: string) => void;
}

async function publish(gh: GitHub, ctx: ReviewContext, outcomes: ReviewOutcome[]): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "ai-review-publish-"));
  try {
    stageArtifacts(outcomes, dir);
    const message = `ai-review: PR #${ctx.pr.number} ${ctx.pr.headSha}`;
    return await gh.pushOrphanCommit(dir, prBranch(ctx.pr.number), message);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function applyReview(args: ApplyArgs): Promise<ApplyResult> {
  const { ctx, outcomes, decision } = args;
  const log = args.log ?? console.log;
  const gh = ctx.dryRun ? dryRunGitHub(args.gh, log) : args.gh;
  const { number, headSha } = ctx.pr;

  const before = await gh.getPullState(number);
  if (before.state !== "open") {
    const reason = `PR が open ではない (${before.merged ? "マージ済み" : "閉じている"}) ので反映しない`;
    log(`apply: ${reason}`);
    return { status: "stale", reason };
  }
  if (before.headSha !== headSha) {
    const reason = `判定した head (${headSha.slice(0, 7)}) と PR の head (${before.headSha.slice(0, 7)}) が違うので反映しない`;
    log(`apply: ${reason}`);
    return { status: "stale", reason };
  }

  const commit = await publish(gh, ctx, outcomes);
  const rawUrl = rawUrlFor(ctx.repo, commit);
  const comment = buildComment({
    decision,
    headSha,
    labels: before.labels,
    sections: outcomes.map((o) => o.renderSection(rawUrl)),
    results: outcomes.map((o) => o.result),
  });
  await gh.upsertComment(number, COMMENT_MARKER, comment);
  try {
    await postInlineReview(gh, ctx, outcomes, log);
  } catch (error) {
    log(
      `::warning::インラインコメントを付けられなかった。指摘は PR のコメントにある: ${errorMessage(error)}`,
    );
  }

  await setStateLabels(gh, number, decision, before.labels);
  const latest = await gh.getPullState(number);
  const commitStatus = reviewStatus(decision, latest.labels);
  await setReviewStatus(gh, headSha, commitStatus, args.runUrl);
  log(`apply: ${decision.outcome} (${decision.label}) / ${commitStatus.state}`);
  return { status: "applied", commitStatus };
}
