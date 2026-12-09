import { BRANCH_PREFIX, LABELS, type LabelName, type PullRequest } from "../types.ts";

export const PULL_FILES_LIMIT = 3000;
export const COMPARE_FILES_LIMIT = 300;
export const PRUNE_AFTER_CLOSED_DAYS = 7;
export const STATUS_DESCRIPTION_LIMIT = 140;
export const DEFAULT_BRANCH = "main";
export const ACTIONS_BOT = {
  login: "github-actions[bot]",
  email: "41898282+github-actions[bot]@users.noreply.github.com",
} as const;

export const LABEL_STYLES: Record<LabelName, { color: string; description: string }> = {
  [LABELS.pending]: { color: "fbca04", description: "AI レビューの判定中" },
  [LABELS.approved]: {
    color: "0e8a16",
    description: "AI レビューで Crit なし。ほかの必須チェックが通れば auto-merge される",
  },
  [LABELS.blocked]: { color: "b60205", description: "AI レビューで Crit あり。マージされない" },
  [LABELS.unverified]: {
    color: "bfbfbf",
    description: "AI レビューで判定できなかった (判定の失敗・撮影の成果物が無い)",
  },
  [LABELS.followup]: {
    color: "c5def5",
    description: "AI レビューの Major・Minor の指摘を後から直す",
  },
  [LABELS.human]: { color: "d93f0b", description: "要人間パスを含む。人がレビューしてマージする" },
  [LABELS.noAutoMerge]: {
    color: "5319e7",
    description: "AI レビューが通ってもステータスを failure にして auto-merge を止める",
  },
};

export class GitHubError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface PullFile {
  filename: string;
  previousFilename?: string;
  status: string;
  patch?: string;
}

export interface PullState {
  headSha: string;
  state: "open" | "closed";
  draft: boolean;
  merged: boolean;
  labels: string[];
  baseRef: string;
  closedAt: string | null;
}

export interface IssueComment {
  id: number;
  body: string;
  author: string;
  authorType: string;
}

export function isActionsBotComment(comment: Pick<IssueComment, "author" | "authorType">): boolean {
  return comment.author === ACTIONS_BOT.login && comment.authorType === "Bot";
}

export interface PullReview {
  id: number;
  commitId: string;
  body: string;
}

export interface InlineComment {
  path: string;
  line: number;
  body: string;
}

export interface IssueSummary {
  number: number;
  body: string;
  labels: string[];
  url: string;
}

export type CommitState = "pending" | "success" | "failure" | "error";

export interface CommitStatusInput {
  state: CommitState;
  context: string;
  description: string;
  targetUrl?: string;
}

export interface PullApi {
  getPullRequest(number: number): Promise<PullRequest>;
  getPullState(number: number): Promise<PullState>;
  listPullFiles(number: number): Promise<PullFile[]>;
  compareFiles(base: string, head: string): Promise<{ files: string[]; complete: boolean }>;
  listReviews(pr: number): Promise<PullReview[]>;
  createReview(
    pr: number,
    review: { commitId: string; body: string; comments: InlineComment[] },
  ): Promise<void>;
  setCommitStatus(sha: string, status: CommitStatusInput): Promise<void>;
}

export interface IssueApi {
  ensureLabel(name: LabelName): Promise<void>;
  addLabels(issue: number, names: LabelName[]): Promise<void>;
  removeLabel(issue: number, name: string): Promise<void>;
  listIssueComments(issue: number): Promise<IssueComment[]>;
  createComment(issue: number, body: string): Promise<void>;
  upsertComment(issue: number, marker: string, body: string): Promise<void>;
  createIssue(issue: { title: string; body: string; labels: LabelName[] }): Promise<IssueSummary>;
  listIssuesWithLabel(label: LabelName): Promise<IssueSummary[]>;
}

export interface ContentApi {
  readFile(path: string, ref: string): Promise<Buffer | null>;
  pushOrphanCommit(dir: string, branch: string, message: string): Promise<string>;
  pruneClosedBranches(options?: { now?: number; minClosedDays?: number }): Promise<string[]>;
}

export interface GitHub extends PullApi, IssueApi, ContentApi {
  readonly repo: string;
}

export function prBranch(number: number): string {
  return `${BRANCH_PREFIX}${number}`;
}
