import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { pullState } from "../apply/test-helpers.ts";
import { LABELS } from "../types.ts";
import { runCommand } from "./run.ts";
import {
  both,
  failure,
  github,
  mergeCheckout,
  options,
  reviewer,
  statuses,
  stubRunEnv,
} from "./run-fixtures.ts";

const root = mkdtempSync(join(tmpdir(), "ai-review-run-test-"));

afterAll(() => rmSync(root, { recursive: true, force: true }));

beforeEach(stubRunEnv);

test("pending を出してから判定し、反映の最後に success を出す", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, ["node/src/a.ts"]);
  await runCommand(options(dir), () => {}, {
    gh,
    reviewers: { code: reviewer("code") },
  });
  expect(writes.slice(0, 2)).toEqual([
    `ensureLabel ${LABELS.pending}`,
    `addLabels ${LABELS.pending}`,
  ]);
  expect(statuses(writes)).toEqual([
    `status ${head} ai-review=pending https://example.com/run/1`,
    `status ${head} ai-review=success https://example.com/run/1`,
  ]);
  expect(writes).toContain(`addLabels ${LABELS.approved}`);
});

test("判定の途中で例外が出たら unverified と failure を付けて投げ直す", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, ["node/src/a.ts"]);
  gh.listPullFiles = async () => {
    throw new Error("API が落ちた");
  };
  await expect(
    runCommand(options(dir), () => {}, {
      gh,
      reviewers: { code: reviewer("code") },
    }),
  ).rejects.toThrow("API が落ちた");
  expect(writes).toContain(`addLabels ${LABELS.unverified}`);
  expect(statuses(writes)).toEqual([
    `status ${head} ai-review=pending https://example.com/run/1`,
    `status ${head} ai-review=failure https://example.com/run/1`,
  ]);
});

test("チェックアウトした head が PR の head と違えば判定せず、success を出さない", async () => {
  const { dir } = mergeCheckout(root);
  const { gh, writes } = github("f".repeat(40), ["node/src/a.ts"]);
  const code = vi.fn(reviewer("code"));
  await runCommand(options(dir), () => {}, { gh, reviewers: { ...both, code } });
  expect(code).not.toHaveBeenCalled();
  expect(writes).toContain(`addLabels ${LABELS.unverified}`);
  expect(writes.some((w) => w.includes("ai-review=success"))).toBe(false);
});

test("要人間パスを含めば failure にする", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, [".github/workflows/x.yml"]);
  await runCommand(options(dir), () => {}, { gh, reviewers: both });
  expect(writes).toContain(`addLabels ${LABELS.approved},${LABELS.human}`);
  expect(statuses(writes).at(-1)).toBe(failure(head));
});

test("no-auto-merge が付いていれば failure にする", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, ["node/src/a.ts"], { labels: [LABELS.noAutoMerge] });
  gh.getPullState = async () =>
    pullState({ headSha: head, labels: [LABELS.pending, LABELS.noAutoMerge] });
  await runCommand(options(dir), () => {}, { gh, reviewers: both });
  expect(statuses(writes).at(-1)).toBe(failure(head));
});

test("判定中に no-auto-merge が付いたら success で上書きしない", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, ["node/src/a.ts"]);
  let reads = 0;
  gh.getPullState = async () => {
    reads += 1;
    const labels = reads > 1 ? [LABELS.pending, LABELS.noAutoMerge] : [LABELS.pending];
    return pullState({ headSha: head, labels });
  };
  await runCommand(options(dir), () => {}, { gh, reviewers: both });
  expect(writes).toContain(`addLabels ${LABELS.approved}`);
  expect(statuses(writes).at(-1)).toBe(failure(head));
});

test("base が既定ブランチでなければ判定せず、unverified と failure を付ける", async () => {
  const { dir, head } = mergeCheckout(root);
  const { gh, writes } = github(head, ["node/src/a.ts"], { baseRef: "release" });
  const code = vi.fn(reviewer("code"));
  const log = vi.fn();
  await runCommand(options(dir), log, { gh, reviewers: { ...both, code } });
  expect(code).not.toHaveBeenCalled();
  expect(writes).toContain(`addLabels ${LABELS.unverified}`);
  expect(statuses(writes)).toEqual([failure(head)]);
  expect(log.mock.calls.join("\n")).toMatch(/base が main でない/);
});

test("--no-code は --dry-run のときだけ使える", async () => {
  const { dir, head } = mergeCheckout(root);
  for (const extra of [{ noCode: true }]) {
    const { gh } = github(head, ["node/src/a.ts"]);
    await expect(
      runCommand(options(dir, extra), () => {}, { gh, reviewers: both }),
    ).rejects.toThrow(/--dry-run のときだけ/);
  }
});
