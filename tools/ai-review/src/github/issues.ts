import { type Http, isStatus } from "./http.ts";
import { type IssueApi, type IssueSummary, isActionsBotComment, LABEL_STYLES } from "./types.ts";

interface RawIssue {
  number: number;
  body: string | null;
  html_url: string;
  labels: { name: string }[];
  pull_request?: unknown;
}

interface RawComment {
  id: number;
  body: string | null;
  user: { login: string; type: string } | null;
}

function toIssue(raw: RawIssue): IssueSummary {
  return {
    number: raw.number,
    body: raw.body ?? "",
    labels: raw.labels.map((l) => l.name),
    url: raw.html_url,
  };
}

export function createIssueApi(http: Http, repo: string): IssueApi {
  const api: IssueApi = {
    async ensureLabel(name) {
      const exists = await http
        .send("GET", `repos/${repo}/labels/${encodeURIComponent(name)}`)
        .then(
          () => true,
          (error: unknown) => {
            if (isStatus(error, 404)) return false;
            throw error;
          },
        );
      if (exists) return;
      await http.ignoreStatus(
        http.send("POST", `repos/${repo}/labels`, { name, ...LABEL_STYLES[name] }),
        422,
      );
    },

    async addLabels(issue, names) {
      if (names.length === 0) return;
      for (const name of names) await api.ensureLabel(name);
      await http.send("POST", `repos/${repo}/issues/${issue}/labels`, { labels: names });
    },

    async removeLabel(issue, name) {
      await http.ignoreStatus(
        http.send("DELETE", `repos/${repo}/issues/${issue}/labels/${encodeURIComponent(name)}`),
        404,
      );
    },

    async listIssueComments(issue) {
      const raw = await http.paginate<RawComment>(`repos/${repo}/issues/${issue}/comments`);
      return raw.map((c) => ({
        id: c.id,
        body: c.body ?? "",
        author: c.user?.login ?? "",
        authorType: c.user?.type ?? "",
      }));
    },

    async createComment(issue, body) {
      await http.send("POST", `repos/${repo}/issues/${issue}/comments`, { body });
    },

    async upsertComment(issue, marker, body) {
      const existing = (await api.listIssueComments(issue)).find(
        (c) => c.body.startsWith(marker) && isActionsBotComment(c),
      );
      if (existing) {
        await http.send("PATCH", `repos/${repo}/issues/comments/${existing.id}`, { body });
      } else {
        await api.createComment(issue, body);
      }
    },

    async createIssue(issue) {
      for (const name of issue.labels) await api.ensureLabel(name);
      return toIssue(await http.json<RawIssue>("POST", `repos/${repo}/issues`, issue));
    },

    async listIssuesWithLabel(label) {
      const raw = await http.paginate<RawIssue>(
        `repos/${repo}/issues?state=all&labels=${encodeURIComponent(label)}`,
      );
      return raw.filter((i) => i.pull_request === undefined).map(toIssue);
    },
  };
  return api;
}
