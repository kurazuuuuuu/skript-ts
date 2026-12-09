import { expect, test } from "vitest";
import { LABELS, STATUS_CONTEXT } from "../types.ts";
import { createGitHub, GitHubError, LABEL_STYLES, STATUS_DESCRIPTION_LIMIT } from "./index.ts";

interface Call {
  method: string;
  url: string;
  body: unknown;
  headers: Record<string, string>;
}

function mockFetch(handler: (call: Call) => { status?: number; body?: unknown; text?: string }) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(input),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const res = handler(call);
    const status = res.status ?? 200;
    const text = res.text ?? (res.body === undefined ? "" : JSON.stringify(res.body));
    return new Response(status === 204 ? null : text, { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

function client(
  handler: Parameters<typeof mockFetch>[0],
  git?: (args: string[], cwd: string) => Promise<string>,
) {
  const { fetchImpl, calls } = mockFetch(handler);
  const gh = createGitHub({
    repo: "owner/repo",
    token: async () => "secret-token",
    fetch: fetchImpl,
    ...(git ? { git } : {}),
  });
  return { gh, calls };
}

const rawPull = {
  number: 3,
  title: "t",
  body: null,
  state: "open",
  draft: false,
  merged: false,
  closed_at: null,
  labels: [{ name: "no-auto-merge" }],
  user: { login: "someone" },
  head: { sha: "h" },
  base: { sha: "b", ref: "main" },
};

test("PR を取得し、files をページングで全部読む", async () => {
  const page1 = Array.from({ length: 100 }, (_, i) => ({ filename: `f${i}`, status: "modified" }));
  const { gh, calls } = client((c) => {
    if (c.url.endsWith("/pulls/3")) return { body: rawPull };
    if (c.url.includes("/files") && c.url.endsWith("&page=1")) return { body: page1 };
    if (c.url.includes("/files") && c.url.endsWith("&page=2"))
      return {
        body: [{ filename: "last", previous_filename: "old", status: "renamed", patch: "@@" }],
      };
    throw new Error(c.url);
  });
  const pr = await gh.getPullRequest(3);
  expect(pr.body).toBe("");
  expect(pr.author).toBe("someone");
  expect(pr.labels).toEqual(["no-auto-merge"]);
  expect(pr.files.length).toBe(101);
  expect(calls[0]?.headers.Authorization).toBe("Bearer secret-token");
  const files = await gh.listPullFiles(3);
  expect(files[100]).toEqual({
    filename: "last",
    previousFilename: "old",
    status: "renamed",
    patch: "@@",
  });
});

test("ラベルが無ければ色と説明付きで作ってから付ける", async () => {
  const { gh, calls } = client((c) => {
    if (c.method === "GET" && c.url.includes("/labels/")) return { status: 404, text: "Not Found" };
    return { status: 201, body: {} };
  });
  await gh.addLabels(3, [LABELS.followup]);
  expect(calls.map((c) => `${c.method} ${c.url.replace("https://api.github.com/", "")}`)).toEqual([
    "GET repos/owner/repo/labels/ai-review%3Afollowup",
    "POST repos/owner/repo/labels",
    "POST repos/owner/repo/issues/3/labels",
  ]);
  expect(calls[1]?.body).toEqual({ name: LABELS.followup, ...LABEL_STYLES[LABELS.followup] });
});

test("外すラベルが付いていない 404 は無視し、それ以外は投げる", async () => {
  const { gh } = client(() => ({ status: 404, text: "" }));
  await gh.removeLabel(3, LABELS.pending);
  const failing = client(() => ({ status: 500, text: "boom" }));
  const error = await failing.gh.removeLabel(3, LABELS.pending).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GitHubError);
  expect(error).toMatchObject({ status: 500 });
});

test("目印で始まるコメントがあれば更新し、無ければ作る", async () => {
  const existing = client((c) =>
    c.method === "GET"
      ? {
          body: [
            { id: 1, body: "x", user: null },
            { id: 9, body: "<!-- m -->\nold", user: { login: "github-actions[bot]", type: "Bot" } },
          ],
        }
      : { body: {} },
  );
  await existing.gh.upsertComment(3, "<!-- m -->", "new");
  expect(await existing.gh.listIssueComments(3)).toEqual([
    { id: 1, body: "x", author: "", authorType: "" },
    { id: 9, body: "<!-- m -->\nold", author: "github-actions[bot]", authorType: "Bot" },
  ]);
  expect(existing.calls[1]?.method).toBe("PATCH");
  expect(existing.calls[1]?.url ?? "").toMatch(/issues\/comments\/9$/);

  const fresh = client((c) => (c.method === "GET" ? { body: [] } : { body: {} }));
  await fresh.gh.upsertComment(3, "<!-- m -->", "new");
  expect(fresh.calls[1]?.method).toBe("POST");
  expect(fresh.calls[1]?.url ?? "").toMatch(/issues\/3\/comments$/);
});

test("目印で始まっても bot 以外のコメントは更新せず、新しく作る", async () => {
  const { gh, calls } = client((c) =>
    c.method === "GET"
      ? {
          body: [
            { id: 4, body: "<!-- m -->\nfake", user: { login: "someone", type: "User" } },
            {
              id: 5,
              body: "<!-- m -->\nfake",
              user: { login: "github-actions[bot]", type: "User" },
            },
          ],
        }
      : { body: {} },
  );
  await gh.upsertComment(3, "<!-- m -->", "new");
  expect(calls[1]?.method).toBe("POST");
  expect(calls[1]?.url ?? "").toMatch(/issues\/3\/comments$/);
});

test("PR の既定ブランチを base のリポジトリから読み、無ければ main", async () => {
  const withRepo = client((c) =>
    c.url.endsWith("/pulls/3")
      ? { body: { ...rawPull, base: { ...rawPull.base, repo: { default_branch: "trunk" } } } }
      : { body: [] },
  );
  expect((await withRepo.gh.getPullRequest(3)).defaultBranch).toBe("trunk");
  const bare = client((c) => (c.url.endsWith("/pulls/3") ? { body: rawPull } : { body: [] }));
  expect((await bare.gh.getPullRequest(3)).defaultBranch).toBe("main");
});

test("レビューは COMMENT で右側の行に付ける", async () => {
  const { gh, calls } = client(() => ({ body: {} }));
  await gh.createReview(3, {
    commitId: "h",
    body: "b",
    comments: [{ path: "a.ts", line: 2, body: "c" }],
  });
  expect(calls[0]?.body).toEqual({
    commit_id: "h",
    body: "b",
    event: "COMMENT",
    comments: [{ path: "a.ts", line: 2, side: "RIGHT", body: "c" }],
  });
});

test("コミットステータスを context・説明・リンク付きで出し、説明は 140 字に切る", async () => {
  const { gh, calls } = client(() => ({ status: 201, body: {} }));
  await gh.setCommitStatus("abc", {
    state: "success",
    context: STATUS_CONTEXT,
    description: "Crit なし",
    targetUrl: "https://example.com/run/1",
  });
  expect(calls[0]?.method).toBe("POST");
  expect(calls[0]?.url).toBe("https://api.github.com/repos/owner/repo/statuses/abc");
  expect(calls[0]?.body).toEqual({
    state: "success",
    context: "ai-review",
    description: "Crit なし",
    target_url: "https://example.com/run/1",
  });

  await gh.setCommitStatus("abc", {
    state: "failure",
    context: STATUS_CONTEXT,
    description: "あ".repeat(200),
  });
  const body = calls[1]?.body as { description: string; target_url?: string };
  expect([...body.description].length).toBe(STATUS_DESCRIPTION_LIMIT);
  expect(body.description.endsWith("…")).toBe(true);
  expect(body.target_url).toBeUndefined();
});

test("raw でファイルを読み、無ければ null", async () => {
  const { gh, calls } = client((c) =>
    c.url.includes("missing") ? { status: 404, text: "" } : { text: "human_review:\n" },
  );
  expect((await gh.readFile(".github/human-review-paths.yml", "main"))?.toString()).toBe(
    "human_review:\n",
  );
  expect(calls[0]?.headers.Accept).toBe("application/vnd.github.raw");
  expect(calls[0]?.url ?? "").toMatch(/contents\/\.github\/human-review-paths\.yml\?ref=main$/);
  expect(await gh.readFile("missing", "main")).toBe(null);
});

test("followup の一覧から PR を除く", async () => {
  const { gh } = client(() => ({
    body: [
      { number: 1, body: "a", html_url: "u", labels: [{ name: LABELS.followup }] },
      { number: 2, body: "b", html_url: "u", labels: [], pull_request: {} },
    ],
  }));
  expect((await gh.listIssuesWithLabel(LABELS.followup)).map((i) => i.number)).toEqual([1]);
});

test("閉じてから 7 日を超えた PR の ai-review/pr-* ブランチだけを消す", async () => {
  const now = Date.parse("2026-12-10T00:00:00Z");
  const { gh, calls } = client((c) => {
    if (c.url.includes("matching-refs")) {
      return {
        body: ["1", "2", "3", "4", "x"].map((n) => ({ ref: `refs/heads/ai-review/pr-${n}` })),
      };
    }
    if (c.url.endsWith("/pulls/1"))
      return { body: { ...rawPull, state: "closed", closed_at: "2026-12-01T00:00:00Z" } };
    if (c.url.endsWith("/pulls/2"))
      return { body: { ...rawPull, state: "closed", closed_at: "2026-12-05T00:00:00Z" } };
    if (c.url.endsWith("/pulls/3")) return { body: rawPull };
    if (c.url.endsWith("/pulls/4"))
      return { body: { ...rawPull, state: "closed", closed_at: null } };
    return { status: 204 };
  });
  expect(await gh.pruneClosedBranches({ now })).toEqual(["refs/heads/ai-review/pr-1"]);
  expect(calls.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual([
    "https://api.github.com/repos/owner/repo/git/refs/heads/ai-review/pr-1",
  ]);
});

test("孤立コミットを強制 push し、失敗してもトークンを漏らさない", async () => {
  const seen: string[][] = [];
  const ok = client(
    () => ({}),
    async (args) => {
      seen.push(args);
      return args[0] === "rev-parse" ? "c0ffee" : "";
    },
  );
  expect(await ok.gh.pushOrphanCommit("/tmp/x", "ai-review/pr-3", "msg")).toBe("c0ffee");
  const commit = seen.find((a) => a.includes("commit"));
  expect(commit?.includes("user.name=github-actions[bot]")).toBeTruthy();
  expect(
    commit?.includes("user.email=41898282+github-actions[bot]@users.noreply.github.com"),
  ).toBeTruthy();
  const push = seen.find((a) => a[0] === "push");
  expect(push).toEqual([
    "push",
    "-q",
    "--force",
    "https://x-access-token:secret-token@github.com/owner/repo.git",
    "HEAD:refs/heads/ai-review/pr-3",
  ]);

  const failing = client(
    () => ({}),
    async (args) => {
      if (args[0] === "push")
        throw Object.assign(new Error(`Command failed: git ${args.join(" ")}`), {
          stderr: "fatal: https://x-access-token:secret-token@github.com",
        });
      return "";
    },
  );
  const error = await failing.gh
    .pushOrphanCommit("/tmp/x", "ai-review/pr-3", "msg")
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  const message = error instanceof Error ? error.message : "";
  expect(message).not.toContain("secret-token");
  expect(message).toMatch(/\*\*\*/);
});

test("トークンは最初の API 呼び出しまで取りに行かない", async () => {
  let asked = 0;
  const { fetchImpl } = mockFetch(() => ({ body: {} }));
  const gh = createGitHub({
    repo: "owner/repo",
    fetch: fetchImpl,
    token: async () => {
      asked++;
      return "t";
    },
  });
  expect(asked).toBe(0);
  await gh.setCommitStatus("h", { state: "pending", context: STATUS_CONTEXT, description: "x" });
  await gh.setCommitStatus("h", { state: "pending", context: STATUS_CONTEXT, description: "x" });
  expect(asked).toBe(1);
});

test("head とマージ結果の差のファイルを返し、300 件で打ち切られたら不完全とする", async () => {
  const few = client(() => ({
    body: { files: [{ filename: "a.ts" }, { filename: "b.ts", previous_filename: "old.ts" }] },
  }));
  expect(await few.gh.compareFiles("h", "m")).toEqual({
    files: ["a.ts", "b.ts", "old.ts"],
    complete: true,
  });
  expect(few.calls[0]?.url ?? "").toMatch(/compare\/h\.\.\.m$/);
  const many = client(() => ({
    body: { files: Array.from({ length: 300 }, (_, i) => ({ filename: `${i}` })) },
  }));
  expect((await many.gh.compareFiles("h", "m")).complete).toBe(false);
});
