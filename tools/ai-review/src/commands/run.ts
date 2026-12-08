import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  applyReview,
  dryRunGitHub,
  markPending,
  PENDING_STATUS,
  setReviewStatus,
  setStateLabels,
  unverifiedStatus,
} from "../apply/index.ts";
import { runCodeReview } from "../code/index.ts";
import { decide } from "../decide.ts";
import { loadResultsFromBranch } from "../followup.ts";
import { createGitHub, type GitHub } from "../github/index.ts";
import { findHumanReviewPaths } from "../paths.ts";
import type { Reviewer, ReviewOutcome } from "../review.ts";
import { LABELS, type ReviewContext, type ReviewKind } from "../types.ts";
import { checkoutPrMerge, resolveShas, reviewedHead } from "./checkout.ts";
import { DEFAULT_REPO, errorMessage, git, type Log, report, runReviews } from "./shared.ts";

export interface RunOptions {
  pr: number;
  repoRoot?: string;
  harnessRoot?: string;
  dryRun: boolean;
  allowClosed: boolean;
  checkout?: string;
  noCode: boolean;
  model: string;
}

const UNVERIFIED = { outcome: "unverified", label: LABELS.unverified } as const;

export const DEFAULT_REVIEWERS: Record<ReviewKind, Reviewer> = {
  code: runCodeReview,
};

export interface RunDeps {
  gh: GitHub;
  reviewers: Record<ReviewKind, Reviewer>;
}

function logDryRun(log: Log, outcomes: ReviewOutcome[], workDir: string, summary: string): void {
  log(`---- decision: ${summary}`);
  for (const outcome of outcomes) {
    log(
      outcome.renderSection((path) =>
        join(outcome.artifactsDir ?? workDir, path.slice(path.indexOf("/") + 1)),
      ),
    );
  }
  log(
    JSON.stringify(
      outcomes.map((o) => o.result.findings),
      null,
      2,
    ),
  );
}

async function reviewAndApply(
  deps: RunDeps,
  writer: GitHub,
  ctx: ReviewContext,
  opts: RunOptions,
  log: Log,
): Promise<void> {
  const { gh } = deps;
  const { pr } = ctx;
  const runUrl = process.env.RUN_URL;
  const previous = new Map(
    (await loadResultsFromBranch(gh, pr.number).catch(() => [])).map((r) => [r.kind, r]),
  );
  const files = await gh.listPullFiles(pr.number);
  const outcomes = await runReviews({ code: !opts.noCode }, deps.reviewers, ctx, previous);
  const humanMatches = await findHumanReviewPaths(gh, files);
  const decision = decide({
    results: outcomes.map((o) => o.result),
    humanMatches,
    labels: pr.labels,
    draft: pr.draft,
  });
  if (ctx.dryRun) {
    const summary = `${decision.outcome} (${decision.label}) ${decision.reasons.join(" / ")}`;
    logDryRun(log, outcomes, ctx.workDir, summary);
  }
  const applied = await applyReview({
    gh,
    ctx,
    outcomes,
    decision,
    log,
    ...(runUrl ? { runUrl } : {}),
  });
  if (applied.status === "stale") {
    await setReviewStatus(
      writer,
      pr.headSha,
      unverifiedStatus(applied.reason ?? "反映しなかった"),
      runUrl,
    );
  }
  report(outcomes, decision.outcome, applied.status);
  if (!ctx.dryRun) {
    await gh
      .pruneClosedBranches()
      .catch((e: unknown) =>
        log(`::warning::閉じた PR のブランチを消せなかった: ${errorMessage(e)}`),
      );
  }
}

export async function runCommand(
  opts: RunOptions,
  log: Log,
  deps: Partial<RunDeps> = {},
): Promise<void> {
  const repo = process.env.REPO || DEFAULT_REPO;
  const { dryRun } = opts;
  if ((opts.allowClosed || opts.checkout || opts.noCode) && !dryRun) {
    throw new Error("--allow-closed・--checkout・--no-code は --dry-run のときだけ使える");
  }
  const gh = deps.gh ?? createGitHub({ repo });
  const resolved: RunDeps = { gh, reviewers: deps.reviewers ?? DEFAULT_REVIEWERS };
  const writer = dryRun ? dryRunGitHub(gh, log) : gh;
  const pr = await gh.getPullRequest(opts.pr);
  if (pr.state !== "open" && !opts.allowClosed) {
    log(`#${pr.number} は open ではないので判定しない`);
    return;
  }
  const runUrl = process.env.RUN_URL;
  if (pr.baseRef !== pr.defaultBranch) {
    const reason = `base が ${pr.defaultBranch} でない (${pr.baseRef})`;
    log(`::warning::${reason}ので判定しない`);
    await setStateLabels(writer, pr.number, UNVERIFIED);
    await setReviewStatus(writer, pr.headSha, unverifiedStatus(reason), runUrl);
    return;
  }
  const workDir = mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "ai-review-"));
  const harnessRoot = resolve(opts.harnessRoot ?? process.cwd());
  let repoRoot = resolve(opts.repoRoot ?? process.cwd());
  const head = git(repoRoot, "rev-parse", "HEAD");
  if (process.env.GITHUB_ACTIONS !== "true" && (opts.checkout || head !== pr.headSha)) {
    repoRoot = checkoutPrMerge(repoRoot, pr, workDir, opts.checkout);
    log(`PR のマージコミットを ${repoRoot} に取り出した`);
  }
  const reviewed = reviewedHead(repoRoot);
  if (!opts.checkout && reviewed !== pr.headSha) {
    log(
      `::warning::チェックアウトした PR の head (${reviewed?.slice(0, 7) ?? "不明"}) が PR の最新の head (${pr.headSha.slice(0, 7)}) と違うので判定しない (コンフリクトでマージコミットが作られていないか、判定中に push された)`,
    );
    await setStateLabels(writer, pr.number, UNVERIFIED);
    return;
  }
  const ctx: ReviewContext = {
    repo,
    pr,
    repoRoot,
    harnessRoot,
    ...resolveShas(repoRoot, pr),
    workDir,
    model: opts.model,
    dryRun,
  };

  await markPending(writer, pr.number, pr.labels);
  await setReviewStatus(writer, pr.headSha, PENDING_STATUS, runUrl);
  try {
    await reviewAndApply(resolved, writer, ctx, opts, log);
  } catch (error) {
    await setStateLabels(writer, pr.number, UNVERIFIED).catch(() => {});
    await setReviewStatus(writer, pr.headSha, unverifiedStatus(errorMessage(error)), runUrl).catch(
      () => {},
    );
    throw error;
  }
}
