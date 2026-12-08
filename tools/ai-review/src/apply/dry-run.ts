import type { GitHub } from "../github/index.ts";

type PassThrough =
  | "repo"
  | "getPullRequest"
  | "listPullFiles"
  | "compareFiles"
  | "listReviews"
  | "listIssueComments"
  | "listIssuesWithLabel"
  | "readFile";

type Writes = Omit<GitHub, PassThrough>;

function labelOverlay(gh: GitHub, log: (message: string) => void) {
  const added = new Map<number, Set<string>>();
  const removed = new Map<number, Set<string>>();
  const touch = (map: Map<number, Set<string>>, issue: number): Set<string> => {
    const existing = map.get(issue);
    if (existing) return existing;
    const created = new Set<string>();
    map.set(issue, created);
    return created;
  };
  const overlay: Pick<Writes, "getPullState" | "ensureLabel" | "addLabels" | "removeLabel"> = {
    async getPullState(number) {
      const state = await gh.getPullState(number);
      const labels = new Set(state.labels);
      for (const l of removed.get(number) ?? []) labels.delete(l);
      for (const l of added.get(number) ?? []) labels.add(l);
      return { ...state, labels: [...labels] };
    },
    async ensureLabel(name) {
      log(`[dry-run] ラベル ${name} を用意する`);
    },
    async addLabels(issue, names) {
      log(`[dry-run] #${issue} にラベル ${names.join(", ")} を付ける`);
      for (const name of names) {
        touch(added, issue).add(name);
        touch(removed, issue).delete(name);
      }
    },
    async removeLabel(issue, name) {
      log(`[dry-run] #${issue} からラベル ${name} を外す`);
      touch(removed, issue).add(name);
      touch(added, issue).delete(name);
    },
  };
  return overlay;
}

export function dryRunGitHub(gh: GitHub, log: (message: string) => void): GitHub {
  const writes: Writes = {
    ...labelOverlay(gh, log),
    async createComment(issue, body) {
      log(`[dry-run] #${issue} にコメントする:\n${body}`);
    },
    async upsertComment(issue, marker, body) {
      log(`[dry-run] #${issue} のコメント ${marker} を更新する:\n${body}`);
    },
    async createReview(pr, review) {
      log(
        `[dry-run] #${pr} に ${review.commitId.slice(0, 7)} のレビューを付ける (インライン ${review.comments.length} 件)`,
      );
      for (const c of review.comments) log(`  ${c.path}:${c.line} ${c.body.split("\n")[0]}`);
    },
    async setCommitStatus(sha, status) {
      log(
        `[dry-run] ${sha.slice(0, 7)} にステータス ${status.context}=${status.state} を出す: ${status.description}`,
      );
    },
    async createIssue(issue) {
      log(`[dry-run] Issue を作る: ${issue.title} [${issue.labels.join(", ")}]\n${issue.body}`);
      return { number: 0, body: issue.body, labels: issue.labels, url: "" };
    },
    async pushOrphanCommit(_dir, branch, message) {
      log(`[dry-run] ${branch} に push する: ${message}`);
      return branch;
    },
    async pruneClosedBranches() {
      log("[dry-run] 閉じた PR のブランチを消す");
      return [];
    },
  };
  return { ...gh, ...writes };
}
