import { expect, test } from "vitest";
import { LABELS } from "../types.ts";
import { labelChanges, setStateLabels } from "./labels.ts";
import { approved, fakeGitHub, pullState } from "./test-helpers.ts";

test("状態ラベルを 1 つに付け替え、human では needs-human-review も付ける", () => {
  expect(labelChanges(approved, [LABELS.pending, LABELS.human, "bug"])).toEqual({
    add: [LABELS.approved],
    remove: [LABELS.pending, LABELS.human],
  });
  expect(labelChanges({ outcome: "human", label: LABELS.blocked }, [LABELS.approved])).toEqual({
    add: [LABELS.blocked, LABELS.human],
    remove: [LABELS.approved],
  });
  expect(
    labelChanges({ outcome: "unverified", label: LABELS.unverified }, [LABELS.unverified]),
  ).toEqual({ add: [], remove: [] });
});

test("setStateLabels は現在のラベルを取り直して状態ラベルを 1 つにする", async () => {
  const { gh, writes } = fakeGitHub({
    state: pullState({ labels: [LABELS.pending, LABELS.approved, LABELS.human, "bug"] }),
  });
  await setStateLabels(gh, 1, { outcome: "unverified", label: LABELS.unverified });
  expect(writes).toEqual([
    `addLabels ${LABELS.unverified}`,
    `removeLabel ${LABELS.pending}`,
    `removeLabel ${LABELS.approved}`,
    `removeLabel ${LABELS.human}`,
  ]);
});
