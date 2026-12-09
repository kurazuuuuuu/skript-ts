import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { CONFIG } from "../config.ts";
import type { Reviewer, ReviewOutcome } from "../review.ts";
import type { ReviewContext, ReviewKind, ReviewResult } from "../types.ts";

export type Log = (message: string) => void;

export const DEFAULT_REPO = CONFIG.repo;

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 30 }).trim();
}

export function hasRevision(cwd: string, rev: string): boolean {
  try {
    git(cwd, "rev-parse", "--verify", "--quiet", rev);
    return true;
  } catch {
    return false;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function failedOutcome(kind: ReviewKind, error: unknown): ReviewOutcome {
  const message = errorMessage(error);
  const result: ReviewResult = {
    kind,
    status: "failed",
    key: "",
    summary: "",
    findings: [],
    reused: false,
    failure: message,
  };
  return { result, renderSection: () => `### コード\n\n判定に失敗した: ${message}` };
}

export async function review(
  kind: ReviewKind,
  reviewer: Reviewer,
  ctx: ReviewContext,
  previous?: ReviewResult,
): Promise<ReviewOutcome> {
  try {
    return await reviewer(ctx, previous ? { previous } : {});
  } catch (error) {
    return failedOutcome(kind, error);
  }
}

export interface ReviewPlan {
  code: boolean;
}

export async function runReviews(
  plan: ReviewPlan,
  reviewers: Record<ReviewKind, Reviewer>,
  ctx: ReviewContext,
  previous: Map<ReviewKind, ReviewResult> = new Map(),
): Promise<ReviewOutcome[]> {
  const kinds: ReviewKind[] = ["code"];
  return Promise.all(
    kinds
      .filter((kind) => plan[kind])
      .map((kind) => review(kind, reviewers[kind], ctx, previous.get(kind))),
  );
}

interface ReportRow {
  kind: ReviewKind;
  status: string;
  reused: boolean;
  findings: number;
  crit: number;
  usage: ReviewResult["usage"] | null;
  failure: string | null;
}

function reportRows(outcomes: ReviewOutcome[]): ReportRow[] {
  return outcomes.map(({ result }) => ({
    kind: result.kind,
    status: result.status,
    reused: result.reused,
    findings: result.findings.length,
    crit: result.findings.filter((f) => f.severity === "crit").length,
    usage: result.usage ?? null,
    failure: result.failure ?? null,
  }));
}

function summaryRow(r: ReportRow): string {
  const seconds = r.usage ? Math.round(r.usage.durationMs / 1000) : "-";
  const cells = [
    r.kind,
    r.status,
    r.reused,
    r.findings,
    r.crit,
    r.usage?.calls ?? "-",
    r.usage?.inputTokens ?? "-",
    r.usage?.outputTokens ?? "-",
    seconds,
  ];
  return `| ${cells.join(" | ")} |`;
}

export function report(outcomes: ReviewOutcome[], decision: string, status: string): void {
  const rows = reportRows(outcomes);
  console.log(JSON.stringify({ decision, status, reviews: rows }));
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (!summary) return;
  const lines = [
    `### AI review: ${decision} / ${status}`,
    "",
    "| 判定 | 状態 | 再利用 | 指摘 | Crit | 呼び出し | 入力 | 出力 | 秒 |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(summaryRow),
    "",
  ];
  appendFileSync(summary, `${lines.join("\n")}\n`);
}
