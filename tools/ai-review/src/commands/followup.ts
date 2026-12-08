import { createFollowup, loadResultsFromBranch } from "../followup.ts";
import { createGitHub } from "../github/index.ts";
import { DEFAULT_REPO, type Log } from "./shared.ts";

export async function followupCommand(prNumber: number, log: Log): Promise<void> {
  const repo = process.env.REPO || DEFAULT_REPO;
  const gh = createGitHub({ repo });
  const pr = await gh.getPullRequest(prNumber);
  if (!pr.merged) {
    log(`#${pr.number} はマージされていないので起票しない`);
    return;
  }
  const results = await loadResultsFromBranch(gh, pr.number);
  const result = await createFollowup({ gh, repo, pr, results, log });
  log(JSON.stringify(result));
}
