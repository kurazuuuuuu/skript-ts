export type ReviewKind = "code";

export type Severity = "crit" | "major" | "minor" | "nit";

export type CritCategory = string;

export interface Finding {
  kind: ReviewKind;
  severity: Severity;
  critCategory?: CritCategory;
  title: string;
  detail: string;
  failureScenario: string;
  file?: string;
  line?: number;
}

export interface Usage {
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export type ReviewStatus = "ok" | "skipped" | "failed";

export interface ReviewResult {
  kind: ReviewKind;
  status: ReviewStatus;
  key: string;
  summary: string;
  findings: Finding[];
  reused: boolean;
  failure?: string;
  usage?: Usage;
  details?: unknown;
}

export interface PullRequest {
  number: number;
  title: string;
  body: string;
  headSha: string;
  baseSha: string;
  baseRef: string;
  defaultBranch: string;
  state: "open" | "closed";
  draft: boolean;
  merged: boolean;
  labels: string[];
  author: string;
  files: string[];
}

export interface ReviewContext {
  repo: string;
  pr: PullRequest;
  repoRoot: string;
  harnessRoot: string;
  mergeSha: string;
  diffBaseSha: string;
  workDir: string;
  model: string;
  dryRun: boolean;
}

export const LABELS = {
  pending: "ai-review:pending",
  approved: "ai-review:approved",
  blocked: "ai-review:blocked",
  unverified: "ai-review:unverified",
  followup: "ai-review:followup",
  human: "needs-human-review",
  noAutoMerge: "no-auto-merge",
} as const;

export type LabelName = (typeof LABELS)[keyof typeof LABELS];

export const COMMENT_MARKER = "<!-- ai-review -->";
export const BRANCH_PREFIX = "ai-review/pr-";
export const STATUS_CONTEXT = "ai-review";
export const DEFAULT_MODEL = "claude-sonnet-5-5";
export const MAX_JUDGE_CALLS = 8;
