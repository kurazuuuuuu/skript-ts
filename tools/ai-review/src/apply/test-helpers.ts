import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { Decision } from "../decide.ts";
import type { GitHub, PullFile, PullReview, PullState } from "../github/index.ts";
import type { ReviewOutcome } from "../review.ts";
import { type Finding, LABELS, type ReviewContext, type ReviewResult } from "../types.ts";

export const PATCH = [
  "@@ -1,3 +1,4 @@",
  " a",
  "-b",
  "+B",
  "+C",
  " d",
  "@@ -10,2 +11,2 @@",
  "-x",
  "+X",
  " y",
  "\\ No newline at end of file",
].join("\n");

export function finding(extra: Partial<Finding> = {}): Finding {
  return {
    kind: "code",
    severity: "major",
    title: "t",
    detail: "d",
    failureScenario: "f",
    ...extra,
  };
}

export const approved: Decision = {
  outcome: "merge-candidate",
  reasons: ["すべての判定に Crit が無い"],
  label: LABELS.approved,
};
export const blocked: Decision = {
  outcome: "blocked",
  reasons: ["code の Crit: 認可の抜け"],
  label: LABELS.blocked,
};

export function result(extra: Partial<ReviewResult> = {}): ReviewResult {
  return {
    kind: "code",
    status: "ok",
    key: "k",
    summary: "",
    findings: [],
    reused: false,
    ...extra,
  };
}

export const pullState = (extra: Partial<PullState> = {}): PullState => ({
  headSha: "head1",
  state: "open",
  draft: false,
  merged: false,
  labels: [LABELS.pending],
  baseRef: "main",
  closedAt: null,
  ...extra,
});

export interface FakeOptions {
  state: PullState;
  files?: PullFile[];
  reviews?: PullReview[];
  compare?: GitHub["compareFiles"];
  reviewFails?: boolean;
}

export function fakeGitHub(opts: FakeOptions): { gh: GitHub; writes: string[] } {
  const writes: string[] = [];
  const unused = async (): Promise<never> => {
    throw new Error("使わない");
  };
  const gh: GitHub = {
    repo: "o/r",
    getPullRequest: unused,
    async getPullState() {
      return opts.state;
    },
    async listPullFiles() {
      return opts.files ?? [{ filename: "a.ts", status: "modified", patch: PATCH }];
    },
    compareFiles: opts.compare ?? (async () => ({ files: [], complete: true })),
    async listReviews() {
      return opts.reviews ?? [];
    },
    async createReview(_pr, review) {
      if (opts.reviewFails) throw new Error("422 Unprocessable Entity");
      writes.push(`createReview ${review.comments.length}`);
    },
    async setCommitStatus(sha, status) {
      writes.push(`status ${sha} ${status.context}=${status.state} ${status.targetUrl ?? "-"}`);
    },
    async ensureLabel(name) {
      writes.push(`ensureLabel ${name}`);
    },
    async addLabels(_issue, names) {
      writes.push(`addLabels ${names.join(",")}`);
    },
    async removeLabel(_issue, name) {
      writes.push(`removeLabel ${name}`);
    },
    async listIssueComments() {
      return [];
    },
    async createComment() {
      writes.push("createComment");
    },
    async upsertComment(_issue, _marker, body) {
      writes.push(`upsertComment ${body.split("\n")[3] ?? ""}`);
    },
    createIssue: unused,
    listIssuesWithLabel: unused,
    async readFile() {
      return null;
    },
    async pushOrphanCommit(dir) {
      writes.push(`push ${readdirSync(join(dir, "results")).join(",")}`);
      return "commit1";
    },
    pruneClosedBranches: unused,
  };
  return { gh, writes };
}

export function context(extra: Partial<ReviewContext> = {}): ReviewContext {
  return {
    repo: "o/r",
    pr: {
      number: 1,
      title: "t",
      body: "",
      headSha: "head1",
      baseSha: "b",
      baseRef: "main",
      defaultBranch: "main",
      state: "open",
      draft: false,
      merged: false,
      labels: [LABELS.pending],
      author: "someone",
      files: ["a.ts"],
    },
    repoRoot: "/",
    harnessRoot: "/",
    mergeSha: "m",
    diffBaseSha: "b",
    workDir: "/",
    model: "x",
    dryRun: false,
    ...extra,
  };
}

export const outcome = (findings: Finding[] = []): ReviewOutcome => ({
  result: result({ findings }),
  renderSection: (rawUrl) => `### コード\n${rawUrl("results/code.json")}`,
});

export const quiet = () => {};
