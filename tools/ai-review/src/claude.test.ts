import { expect, test } from "vitest";
import { claudeEnv, isolationArgs } from "./claude.ts";

test("claudeEnv は GitHub のトークンを渡さない", () => {
  const env = claudeEnv({
    PATH: "/bin",
    GH_TOKEN: "gh",
    GITHUB_TOKEN: "gt",
    ACTIONS_RUNTIME_TOKEN: "rt",
    CLAUDE_CODE_OAUTH_TOKEN: "oauth",
  });
  expect(env).toEqual({
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
    PATH: "/bin",
    CLAUDE_CODE_OAUTH_TOKEN: "oauth",
  });
});

test("isolationArgs はファイルツールを作業ディレクトリに閉じる", () => {
  const args = isolationArgs(["Read"]);
  expect(args.includes("--restricted")).toBeTruthy();
  expect(args[args.indexOf("--setting-sources") + 1]).toBe("");
});
