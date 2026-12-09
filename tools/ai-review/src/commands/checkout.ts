import { join } from "node:path";
import type { PullRequest } from "../types.ts";
import { git, hasRevision } from "./shared.ts";

export function reviewedHead(repoRoot: string): string | undefined {
  return hasRevision(repoRoot, "HEAD^2") ? git(repoRoot, "rev-parse", "HEAD^2") : undefined;
}

export function resolveShas(
  repoRoot: string,
  pr: PullRequest,
): { mergeSha: string; diffBaseSha: string } {
  const mergeSha = git(repoRoot, "rev-parse", "HEAD");
  if (hasRevision(repoRoot, "HEAD^2") && hasRevision(repoRoot, "HEAD^1")) {
    return { mergeSha, diffBaseSha: git(repoRoot, "rev-parse", "HEAD^1") };
  }
  if (!hasRevision(repoRoot, pr.baseSha)) {
    git(repoRoot, "fetch", "--no-tags", "--quiet", "--depth=1", "origin", pr.baseSha);
  }
  return { mergeSha, diffBaseSha: pr.baseSha };
}

export function checkoutPrMerge(
  sourceRoot: string,
  pr: PullRequest,
  workDir: string,
  sha?: string,
): string {
  const ref = `refs/ai-review/pr-${pr.number}`;
  if (!sha) {
    git(
      sourceRoot,
      "fetch",
      "--no-tags",
      "--quiet",
      "origin",
      `+refs/pull/${pr.number}/merge:${ref}`,
    );
  }
  const dir = join(workDir, "pr");
  git(sourceRoot, "worktree", "add", "--detach", "--force", dir, sha ?? ref);
  return dir;
}
