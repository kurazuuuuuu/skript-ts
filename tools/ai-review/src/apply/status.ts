import type { Decision } from "../decide.ts";
import type { CommitState, GitHub } from "../github/index.ts";
import { LABELS, STATUS_CONTEXT } from "../types.ts";

export interface ReviewStatus {
  state: CommitState;
  description: string;
}

export const PENDING_STATUS: ReviewStatus = {
  state: "pending",
  description: "AI レビューの判定中",
};

export function reviewStatus(
  decision: Pick<Decision, "outcome" | "reasons">,
  labels: string[],
): ReviewStatus {
  switch (decision.outcome) {
    case "merge-candidate":
      return labels.includes(LABELS.noAutoMerge)
        ? { state: "failure", description: `Crit なし。${LABELS.noAutoMerge} が付いている` }
        : { state: "success", description: "Crit なし" };
    case "blocked":
      return {
        state: "failure",
        description: `Crit ${decision.reasons.length} 件: ${decision.reasons[0] ?? ""}`,
      };
    case "human":
      return { state: "failure", description: "要人間パスを含む。人がレビューしてマージする" };
    case "unverified":
      return {
        state: "failure",
        description: `判定できなかった: ${decision.reasons[0] ?? "理由不明"}`,
      };
  }
}

export function unverifiedStatus(reason: string): ReviewStatus {
  return { state: "failure", description: `判定できなかった: ${reason}` };
}

export async function setReviewStatus(
  gh: Pick<GitHub, "setCommitStatus">,
  sha: string,
  status: ReviewStatus,
  runUrl: string | undefined,
): Promise<void> {
  await gh.setCommitStatus(sha, {
    ...status,
    context: STATUS_CONTEXT,
    ...(runUrl ? { targetUrl: runUrl } : {}),
  });
}
