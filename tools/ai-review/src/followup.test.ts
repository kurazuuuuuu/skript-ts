import { expect, test } from "vitest";
import {
  buildFollowupIssue,
  createFollowup,
  followupFindings,
  followupMarker,
  loadResultsFromBranch,
  parseResultsDigest,
  resultsDigestComment,
  serializeResult,
} from "./followup.ts";
import type { GitHub, IssueComment, IssueSummary } from "./github/index.ts";
import type { Finding, ReviewResult, Severity } from "./types.ts";
import { COMMENT_MARKER, LABELS } from "./types.ts";

const REPO = "owner/repo";

function finding(severity: Severity, extra: Partial<Finding> = {}): Finding {
  return {
    kind: "code",
    severity,
    title: `${severity} の指摘`,
    detail: "詳細",
    failureScenario: "壊れ方",
    ...extra,
  };
}

function result(findings: Finding[]): ReviewResult {
  return { kind: "code", status: "ok", key: "k", summary: "", findings, reused: false };
}

test("Issue の対象は Major と Minor だけで、Major を先に並べる", () => {
  const found = followupFindings([
    result([finding("minor"), finding("crit"), finding("nit"), finding("major")]),
  ]);
  expect(found.map((f) => f.severity)).toEqual(["major", "minor"]);
});

test("Issue の本文に目印・元の PR・場所・重大度・壊れる例を書く", () => {
  const { title, body } = buildFollowupIssue(REPO, { number: 42, title: "登壇者の交代" }, [
    finding("major", {
      file: "control/src/a.ts",
      line: 10,
      title: "削除の条件",
      detail: "行\n2",
      failureScenario: "ほかのイベントの登壇者が消える",
    }),
    finding("minor", { title: "余白" }),
  ]);
  expect(title).toMatch(/#42/);
  expect(body.startsWith(followupMarker(42))).toBeTruthy();
  expect(body).toMatch(/https:\/\/github\.com\/owner\/repo\/pull\/42/);
  expect(body).toMatch(/- \[ \] \*\*Major\*\* `control\/src\/a\.ts:10` 削除の条件/);
  expect(body).toMatch(/内容: 行 2/);
  expect(body).toMatch(/壊れる例: ほかのイベントの登壇者が消える/);
  expect(body).toMatch(/- \[ \] \*\*Minor\*\* 場所の指定なし 余白/);
});

interface FakeState {
  issues: IssueSummary[];
  calls: string[];
}

function fake(init: Partial<FakeState> = {}): { gh: GitHub; state: FakeState } {
  const state: FakeState = { issues: [], calls: [], ...init };
  const gh: Pick<GitHub, "listIssuesWithLabel" | "createIssue"> = {
    async listIssuesWithLabel(label) {
      return state.issues.filter((i) => i.labels.includes(label));
    },
    async createIssue(issue) {
      state.calls.push(`createIssue ${issue.labels.join(",")}`);
      const created = {
        number: 100 + state.issues.length,
        body: issue.body,
        labels: issue.labels,
        url: "",
      };
      state.issues.push(created);
      return created;
    },
  };
  return { gh: gh as GitHub, state };
}

const pr = { number: 42, title: "x" };
const quiet = () => {};

test("指摘が無ければ Issue を作らない", async () => {
  const { gh, state } = fake();
  const r = await createFollowup({
    gh,
    repo: REPO,
    pr,
    results: [result([finding("nit"), finding("crit")])],
    log: quiet,
  });
  expect(r.issue).toBe(null);
  expect(state.calls).toEqual([]);
});

test("Major・Minor があれば ai-review:followup を付けた Issue を作るだけで、コメントはしない", async () => {
  const { gh, state } = fake();
  const r = await createFollowup({
    gh,
    repo: REPO,
    pr,
    results: [result([finding("minor"), finding("major")])],
    log: quiet,
  });
  expect(r.created).toBe(true);
  expect(r.issue?.number).toBe(100);
  expect(state.issues[0]?.labels).toEqual([LABELS.followup]);
  expect(state.calls).toEqual([`createIssue ${LABELS.followup}`]);
});

test("既にこの PR の Issue があれば作らない", async () => {
  const existing = {
    number: 5,
    body: `${followupMarker(42)}\n...`,
    labels: [LABELS.followup],
    url: "",
  };
  const other = {
    number: 6,
    body: `${followupMarker(420)}\n...`,
    labels: [LABELS.followup],
    url: "",
  };
  const { gh, state } = fake({ issues: [other, existing] });
  const r = await createFollowup({
    gh,
    repo: REPO,
    pr,
    results: [result([finding("major")])],
    log: quiet,
  });
  expect(r.created).toBe(false);
  expect(r.issue?.number).toBe(5);
  expect(state.calls).toEqual([]);
});

const codeResult = result([finding("major")]);
const branchFiles: Record<string, string> = {
  "results/code.json": serializeResult(codeResult),
};

function branchReader(comments: IssueComment[], files = branchFiles): GitHub {
  const reader: Pick<GitHub, "listIssueComments" | "readFile"> = {
    async listIssueComments(n) {
      expect(n).toBe(42);
      return comments;
    },
    async readFile(path, ref) {
      expect(ref).toBe("ai-review/pr-42");
      const content = files[path];
      return content === undefined ? null : Buffer.from(content);
    },
  };
  return reader as GitHub;
}

const botComment = (body: string): IssueComment => ({
  id: 1,
  body,
  author: "github-actions[bot]",
  authorType: "Bot",
});
const signedBody = `${COMMENT_MARKER}\n...\n${resultsDigestComment([codeResult])}\n`;

test("bot のコメントの sha256 と一致する results/<kind>.json だけを読む", async () => {
  const results = await loadResultsFromBranch(
    branchReader([{ id: 0, body: "x", author: "u", authorType: "User" }, botComment(signedBody)]),
    42,
  );
  expect(results.map((r) => r.kind)).toEqual(["code"]);
});

test("ブランチの中身が書き換えられた kind は返さない", async () => {
  const tampered = { ...branchFiles, "results/code.json": serializeResult(result([])) };
  const results = await loadResultsFromBranch(branchReader([botComment(signedBody)], tampered), 42);
  expect(results).toEqual([]);
});

test("bot 以外のコメント・目印や sha256 の無いコメントからは読まない", async () => {
  const cases: IssueComment[][] = [
    [{ id: 1, body: signedBody, author: "someone", authorType: "User" }],
    [{ id: 1, body: signedBody, author: "github-actions[bot]", authorType: "User" }],
    [botComment(`${COMMENT_MARKER}\n未実施\n`)],
    [botComment(`他のコメント\n${resultsDigestComment([codeResult])}`)],
    [botComment(`${COMMENT_MARKER}\n<!-- ai-review:results {"code":"zz"} -->`)],
    [],
  ];
  for (const comments of cases)
    expect(await loadResultsFromBranch(branchReader(comments), 42)).toEqual([]);
});

test("sha256 の行を読み戻せる", () => {
  const digest = parseResultsDigest(resultsDigestComment([codeResult]));
  expect(Object.keys(digest)).toEqual(["code"]);
  expect(digest.code ?? "").toMatch(/^[0-9a-f]{64}$/);
  expect(parseResultsDigest("<!-- ai-review:results {broken -->")).toEqual({});
});

test("sha256 の行は本文の途中に偽の行があっても末尾のものを使う", () => {
  const fake = `<!-- ai-review:results {"code":"${"a".repeat(64)}"} -->`;
  const real = resultsDigestComment([codeResult]);
  expect(parseResultsDigest(`${fake}\n要約\n${real}`)).toEqual(parseResultsDigest(real));
});
