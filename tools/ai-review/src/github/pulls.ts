import type { Http } from "./http.ts";
import {
  COMPARE_FILES_LIMIT,
  DEFAULT_BRANCH,
  type PullApi,
  type PullFile,
  STATUS_DESCRIPTION_LIMIT,
} from "./types.ts";

interface RawPull {
  number: number;
  title: string;
  body: string | null;
  state: "open" | "closed";
  draft: boolean;
  merged: boolean;
  closed_at: string | null;
  labels: { name: string }[];
  user: { login: string };
  head: { sha: string };
  base: { sha: string; ref: string; repo?: { default_branch?: string } | null };
}

interface RawPullFile {
  filename: string;
  previous_filename?: string;
  status: string;
  patch?: string;
}

function toPullFile(f: RawPullFile): PullFile {
  return {
    filename: f.filename,
    ...(f.previous_filename ? { previousFilename: f.previous_filename } : {}),
    status: f.status,
    ...(f.patch !== undefined ? { patch: f.patch } : {}),
  };
}

export function truncateDescription(text: string): string {
  const chars = [...text.replace(/\s+/g, " ").trim()];
  if (chars.length <= STATUS_DESCRIPTION_LIMIT) return chars.join("");
  return `${chars.slice(0, STATUS_DESCRIPTION_LIMIT - 1).join("")}…`;
}

export function createPullApi(http: Http, repo: string): PullApi {
  const getRaw = (number: number) => http.json<RawPull>("GET", `repos/${repo}/pulls/${number}`);

  const listPullFiles: PullApi["listPullFiles"] = async (number) => {
    const raw = await http.paginate<RawPullFile>(`repos/${repo}/pulls/${number}/files`);
    return raw.map(toPullFile);
  };

  return {
    async getPullRequest(number) {
      const raw = await getRaw(number);
      const files = await listPullFiles(number);
      return {
        number: raw.number,
        title: raw.title,
        body: raw.body ?? "",
        headSha: raw.head.sha,
        baseSha: raw.base.sha,
        baseRef: raw.base.ref,
        defaultBranch: raw.base.repo?.default_branch || DEFAULT_BRANCH,
        state: raw.state,
        draft: raw.draft,
        merged: raw.merged,
        labels: raw.labels.map((l) => l.name),
        author: raw.user.login,
        files: files.map((f) => f.filename),
      };
    },

    async getPullState(number) {
      const raw = await getRaw(number);
      return {
        headSha: raw.head.sha,
        state: raw.state,
        draft: raw.draft,
        merged: raw.merged,
        labels: raw.labels.map((l) => l.name),
        baseRef: raw.base.ref,
        closedAt: raw.closed_at,
      };
    },

    listPullFiles,

    async compareFiles(base, head) {
      const raw = await http.json<{ files?: { filename: string; previous_filename?: string }[] }>(
        "GET",
        `repos/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`,
      );
      const files = raw.files ?? [];
      return {
        files: files.flatMap((f) =>
          f.previous_filename ? [f.filename, f.previous_filename] : [f.filename],
        ),
        complete: files.length < COMPARE_FILES_LIMIT,
      };
    },

    async listReviews(pr) {
      const raw = await http.paginate<{ id: number; commit_id: string; body: string | null }>(
        `repos/${repo}/pulls/${pr}/reviews`,
      );
      return raw.map((r) => ({ id: r.id, commitId: r.commit_id, body: r.body ?? "" }));
    },

    async createReview(pr, review) {
      await http.send("POST", `repos/${repo}/pulls/${pr}/reviews`, {
        commit_id: review.commitId,
        body: review.body,
        event: "COMMENT",
        comments: review.comments.map((c) => ({
          path: c.path,
          line: c.line,
          side: "RIGHT",
          body: c.body,
        })),
      });
    },

    async setCommitStatus(sha, status) {
      await http.send("POST", `repos/${repo}/statuses/${encodeURIComponent(sha)}`, {
        state: status.state,
        context: status.context,
        description: truncateDescription(status.description),
        ...(status.targetUrl ? { target_url: status.targetUrl } : {}),
      });
    },
  };
}
