import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { vi } from "vitest";
import { fakeGitHub, finding, pullState } from "../apply/test-helpers.ts";
import type { GitHub, PullFile } from "../github/index.ts";
import type { Reviewer } from "../review.ts";
import { LABELS, type PullRequest, type ReviewKind } from "../types.ts";
import type { RunOptions } from "./run.ts";

export function stubRunEnv(): () => void {
  vi.stubEnv("GITHUB_ACTIONS", "true");
  vi.stubEnv("RUN_URL", "https://example.com/run/1");
  vi.stubEnv("GITHUB_STEP_SUMMARY", "");
  vi.spyOn(console, "log").mockImplementation(() => {});
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

export function commit(dir: string, files: Record<string, string>, message: string): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", message);
  return git(dir, "rev-parse", "HEAD");
}

export function mergeCheckout(root: string): { dir: string; head: string } {
  const dir = mkdtempSync(join(root, "repo-"));
  git(dir, "init", "-q", "-b", "main");
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "t");
  commit(dir, { "node/src/a.ts": "a\n" }, "base");
  git(dir, "checkout", "-q", "-b", "pr");
  const head = commit(dir, { "node/src/a.ts": "a2\n" }, "pr");
  git(dir, "checkout", "-q", "main");
  commit(dir, { "control/src/z.ts": "z\n" }, "main");
  git(dir, "merge", "-q", "--no-ff", "-m", "merge", "pr");
  return { dir, head };
}

export function pullRequest(
  head: string,
  files: string[],
  extra: Partial<PullRequest>,
): PullRequest {
  return {
    number: 7,
    title: "t",
    body: "",
    headSha: head,
    baseSha: "b",
    baseRef: "main",
    defaultBranch: "main",
    state: "open",
    draft: false,
    merged: false,
    labels: [],
    author: "a",
    files,
    ...extra,
  };
}

export function github(
  head: string,
  files: string[],
  extra: Partial<PullRequest> = {},
): { gh: GitHub; writes: string[] } {
  const fake = fakeGitHub({ state: pullState({ headSha: head, labels: [LABELS.pending] }) });
  const pullFiles: PullFile[] = files.map((filename) => ({ filename, status: "modified" }));
  fake.gh.getPullRequest = async () => pullRequest(head, files, extra);
  fake.gh.listPullFiles = async () => pullFiles;
  fake.gh.readFile = async () => Buffer.from("human_review:\n  - '.github/**'\n");
  fake.gh.pruneClosedBranches = async () => [];
  return fake;
}

export function reviewer(kind: ReviewKind, crit = false): Reviewer {
  return async () => ({
    result: {
      kind,
      status: "ok",
      key: "k",
      summary: "",
      findings: crit ? [finding({ severity: "crit", title: "認可の抜け" })] : [],
      reused: false,
    },
    renderSection: () => `### ${kind}`,
  });
}

export function options(repoRoot: string, extra: Partial<RunOptions> = {}): RunOptions {
  return {
    pr: 7,
    repoRoot,
    harnessRoot: repoRoot,
    dryRun: false,
    allowClosed: false,
    noCode: false,
    model: "m",
    ...extra,
  };
}

export const statuses = (writes: string[]) => writes.filter((w) => w.startsWith("status "));

export const failure = (head: string) =>
  `status ${head} ai-review=failure https://example.com/run/1`;

export const both = { code: reviewer("code") };
