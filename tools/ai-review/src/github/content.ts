import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { BRANCH_PREFIX } from "../types.ts";
import { contentsPath, type Http, isStatus } from "./http.ts";
import { ACTIONS_BOT, type ContentApi, PRUNE_AFTER_CLOSED_DAYS, type PullApi } from "./types.ts";

const execFileAsync = promisify(execFile);

export type GitRunner = (args: string[], cwd: string) => Promise<string>;

const DAY_MS = 86_400_000;

async function defaultGit(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout.trim();
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join("***") : text;
}

function describeGitError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const stderr =
    typeof error === "object" && error !== null ? (error as { stderr?: unknown }).stderr : "";
  return [message, typeof stderr === "string" ? stderr : ""].join("\n");
}

export function createContentApi(
  http: Http,
  repo: string,
  pulls: Pick<PullApi, "getPullState">,
  git: GitRunner = defaultGit,
): ContentApi {
  return {
    async readFile(path, ref) {
      try {
        const res = await http.request(
          "GET",
          contentsPath(repo, path, ref),
          undefined,
          "application/vnd.github.raw",
        );
        return Buffer.from(await res.arrayBuffer());
      } catch (error) {
        if (isStatus(error, 404)) return null;
        throw error;
      }
    },

    async pushOrphanCommit(dir, branch, message) {
      const secret = await http.token();
      const identity = [
        "-c",
        `user.name=${ACTIONS_BOT.login}`,
        "-c",
        `user.email=${ACTIONS_BOT.email}`,
        "-c",
        "commit.gpgsign=false",
      ];
      const remote = `https://x-access-token:${secret}@github.com/${repo}.git`;
      try {
        await git(["init", "-q", "-b", "main"], dir);
        await git(["add", "-A"], dir);
        await git(
          [...identity, "commit", "-q", "--no-verify", "--allow-empty", "-m", message],
          dir,
        );
        await git(["push", "-q", "--force", remote, `HEAD:refs/heads/${branch}`], dir);
        return await git(["rev-parse", "HEAD"], dir);
      } catch (error) {
        throw new Error(
          `ブランチ ${branch} への push に失敗した: ${redact(describeGitError(error), secret)}`,
        );
      }
    },

    async pruneClosedBranches({ now = Date.now(), minClosedDays = PRUNE_AFTER_CLOSED_DAYS } = {}) {
      const refs = await http.json<{ ref: string }[]>(
        "GET",
        `repos/${repo}/git/matching-refs/heads/${BRANCH_PREFIX}`,
      );
      const deleted: string[] = [];
      for (const { ref } of refs) {
        const number = ref.slice(`refs/heads/${BRANCH_PREFIX}`.length);
        if (!/^\d+$/.test(number)) continue;
        const state = await pulls.getPullState(Number(number)).catch(() => null);
        if (state?.state !== "closed" || !state.closedAt) continue;
        if (now - Date.parse(state.closedAt) <= minClosedDays * DAY_MS) continue;
        await http.ignoreStatus(http.send("DELETE", `repos/${repo}/git/${ref}`), 404);
        deleted.push(ref);
      }
      return deleted;
    },
  };
}
