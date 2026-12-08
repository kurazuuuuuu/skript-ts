import { createHash } from "node:crypto";
import { type GitHub, type IssueSummary, isActionsBotComment, prBranch } from "./github/index.ts";
import { redactSecrets } from "./secrets.ts";
import {
  COMMENT_MARKER,
  type Finding,
  LABELS,
  type PullRequest,
  type ReviewKind,
  type ReviewResult,
  type Severity,
} from "./types.ts";

const REVIEW_KINDS: ReviewKind[] = ["code"];
const FOLLOWUP_SEVERITIES: Severity[] = ["major", "minor"];
const SEVERITY_LABEL: Record<Severity, string> = {
  crit: "Crit",
  major: "Major",
  minor: "Minor",
  nit: "nit",
};
const RESULTS_DIGEST_PREFIX = "<!-- ai-review:results ";
const RESULTS_DIGEST_SUFFIX = " -->";

export function followupMarker(pr: number): string {
  return `<!-- ai-review:followup pr=${pr} -->`;
}

export function followupFindings(results: ReviewResult[]): Finding[] {
  return results
    .flatMap((r) => r.findings)
    .filter((f) => FOLLOWUP_SEVERITIES.includes(f.severity))
    .sort(
      (a, b) => FOLLOWUP_SEVERITIES.indexOf(a.severity) - FOLLOWUP_SEVERITIES.indexOf(b.severity),
    );
}

function oneLine(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

function location(f: Finding): string {
  if (f.file) return `\`${f.file}${f.line ? `:${f.line}` : ""}\``;
  return "場所の指定なし";
}

export function buildFollowupIssue(
  repo: string,
  pr: Pick<PullRequest, "number" | "title">,
  findings: Finding[],
): { title: string; body: string } {
  const lines = [
    followupMarker(pr.number),
    `#${pr.number} (https://github.com/${repo}/pull/${pr.number}) をマージした時点の AI レビューの Major・Minor の指摘です。`,
    "直す PR の本文には `Closes #<この Issue の番号>` を書いてください。",
    "",
  ];
  for (const f of findings) {
    lines.push(`- [ ] **${SEVERITY_LABEL[f.severity]}** ${location(f)} ${oneLine(f.title)}`);
    if (f.detail) lines.push(`  - 内容: ${oneLine(f.detail)}`);
    if (f.failureScenario) lines.push(`  - 壊れる例: ${oneLine(f.failureScenario)}`);
  }
  return {
    title: `AI レビューの指摘の後追い: #${pr.number} ${pr.title}`,
    body: `${lines.join("\n")}\n`,
  };
}

export function serializeResult(result: ReviewResult): string {
  return `${redactSecrets(JSON.stringify(result, null, 2))}\n`;
}

function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function resultsDigestComment(results: ReviewResult[]): string {
  const digest = Object.fromEntries(results.map((r) => [r.kind, sha256(serializeResult(r))]));
  return `${RESULTS_DIGEST_PREFIX}${JSON.stringify(digest)}${RESULTS_DIGEST_SUFFIX}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseResultsDigest(body: string): Partial<Record<ReviewKind, string>> {
  const line = body
    .split("\n")
    .findLast((l) => l.startsWith(RESULTS_DIGEST_PREFIX) && l.endsWith(RESULTS_DIGEST_SUFFIX));
  if (!line) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(line.slice(RESULTS_DIGEST_PREFIX.length, -RESULTS_DIGEST_SUFFIX.length));
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};
  const digest: Partial<Record<ReviewKind, string>> = {};
  for (const kind of REVIEW_KINDS) {
    const value = parsed[kind];
    if (typeof value === "string" && /^[0-9a-f]{64}$/.test(value)) digest[kind] = value;
  }
  return digest;
}

function isReviewResult(value: unknown, kind: string): value is ReviewResult {
  return isRecord(value) && value.kind === kind && Array.isArray(value.findings);
}

export async function loadResultsFromBranch(gh: GitHub, pr: number): Promise<ReviewResult[]> {
  const branch = prBranch(pr);
  const comment = (await gh.listIssueComments(pr)).find(
    (c) => c.body.startsWith(COMMENT_MARKER) && isActionsBotComment(c),
  );
  if (!comment) return [];
  const results: ReviewResult[] = [];
  for (const [kind, expected] of Object.entries(parseResultsDigest(comment.body))) {
    const raw = await gh.readFile(`results/${kind}.json`, branch);
    if (!raw || sha256(raw) !== expected) continue;
    const parsed: unknown = JSON.parse(raw.toString("utf8"));
    if (isReviewResult(parsed, kind)) results.push(parsed);
  }
  return results;
}

export interface FollowupResult {
  issue: IssueSummary | null;
  created: boolean;
}

export async function createFollowup(args: {
  gh: GitHub;
  repo: string;
  pr: Pick<PullRequest, "number" | "title">;
  results: ReviewResult[];
  log?: (message: string) => void;
}): Promise<FollowupResult> {
  const { gh, repo, pr, results } = args;
  const log = args.log ?? console.log;
  const findings = followupFindings(results);
  if (findings.length === 0) {
    log(`followup: #${pr.number} に Major・Minor の指摘が無いので Issue を作らない`);
    return { issue: null, created: false };
  }

  const marker = followupMarker(pr.number);
  const existing = (await gh.listIssuesWithLabel(LABELS.followup)).find((i) =>
    i.body.startsWith(marker),
  );
  if (existing) {
    log(`followup: #${pr.number} の Issue #${existing.number} が既にある`);
    return { issue: existing, created: false };
  }
  const issue = await gh.createIssue({
    ...buildFollowupIssue(repo, pr, findings),
    labels: [LABELS.followup],
  });
  log(`followup: Issue #${issue.number} を作った`);
  return { issue, created: true };
}
