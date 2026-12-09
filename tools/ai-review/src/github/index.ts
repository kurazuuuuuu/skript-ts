import { createContentApi, type GitRunner } from "./content.ts";
import { createHttp, type HttpOptions } from "./http.ts";
import { createIssueApi } from "./issues.ts";
import { createPullApi } from "./pulls.ts";
import type { GitHub } from "./types.ts";

export * from "./types.ts";

export interface GitHubOptions extends HttpOptions {
  repo: string;
  git?: GitRunner;
}

export function createGitHub(options: GitHubOptions): GitHub {
  const { repo } = options;
  const http = createHttp(options);
  const pulls = createPullApi(http, repo);
  return {
    repo,
    ...pulls,
    ...createIssueApi(http, repo),
    ...createContentApi(http, repo, pulls, options.git),
  };
}
