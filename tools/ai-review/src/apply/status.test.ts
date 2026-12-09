import { expect, test } from "vitest";
import { LABELS } from "../types.ts";
import { PENDING_STATUS, reviewStatus, setReviewStatus, unverifiedStatus } from "./status.ts";

test("merge-candidate だけが success で、ほかは failure", () => {
  expect(reviewStatus({ outcome: "merge-candidate", reasons: [] }, []).state).toBe("success");
  expect(reviewStatus({ outcome: "blocked", reasons: ["x"] }, []).state).toBe("failure");
  expect(reviewStatus({ outcome: "human", reasons: [] }, []).state).toBe("failure");
  expect(reviewStatus({ outcome: "unverified", reasons: [] }, []).state).toBe("failure");
});

test("no-auto-merge が付いていれば merge-candidate でも failure", () => {
  const status = reviewStatus({ outcome: "merge-candidate", reasons: [] }, [LABELS.noAutoMerge]);
  expect(status).toEqual({
    state: "failure",
    description: "Crit なし。no-auto-merge が付いている",
  });
});

test("unverified は最初の理由を説明に入れる", () => {
  expect(
    reviewStatus({ outcome: "unverified", reasons: ["code の判定に失敗した: 時間切れ"] }, []),
  ).toEqual({ state: "failure", description: "判定できなかった: code の判定に失敗した: 時間切れ" });
  expect(unverifiedStatus("push された").description).toBe("判定できなかった: push された");
});

test("ステータスは ai-review の context で出し、RUN_URL があればリンクにする", async () => {
  const calls: unknown[] = [];
  const gh = {
    async setCommitStatus(sha: string, status: unknown) {
      calls.push([sha, status]);
    },
  };
  await setReviewStatus(gh, "h", PENDING_STATUS, "https://example.com/run");
  await setReviewStatus(gh, "h", PENDING_STATUS, undefined);
  expect(calls).toEqual([
    [
      "h",
      {
        state: "pending",
        description: "AI レビューの判定中",
        context: "ai-review",
        targetUrl: "https://example.com/run",
      },
    ],
    ["h", { state: "pending", description: "AI レビューの判定中", context: "ai-review" }],
  ]);
});
