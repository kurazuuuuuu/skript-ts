import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { claudeArgs, claudeInput, type ClaudeRequest, spawnSandboxed } from "./claude.ts";
import { sandboxed } from "./sandbox.ts";

// 秘密の代わりの目印。隔離の中からこれが読めたら失敗。
const MARK = "SECRET_MARK";
const SOURCE = {
  PATH: process.env.PATH,
  CLAUDE_CODE_OAUTH_TOKEN: `${MARK}_oauth`,
  GH_TOKEN: `${MARK}_gh`,
  ANTHROPIC_API_KEY: `${MARK}_key`,
};

test("隔離した環境変数に秘密が無い", () => {
  const { env } = sandboxed("/bin/sh", "/pr", [], SOURCE);
  expect(JSON.stringify(env)).not.toContain(MARK);
});

// bubblewrap の要る Linux だけ。CI では飛ばさない (bwrap が無ければ落ちる)。
const linux = process.platform === "linux";
const runs = linux && (process.env.GITHUB_ACTIONS === "true" || process.env.AI_REVIEW_TEST_SANDBOX);

let root = "";
let pr = "";
let other: ReturnType<typeof spawn> | undefined;

beforeAll(() => {
  if (!runs) return;
  root = mkdtempSync(join(tmpdir(), "ai-review-sandbox-"));
  pr = join(root, "pr");
  mkdirSync(join(pr, ".git"), { recursive: true });
  writeFileSync(join(root, "credentials"), MARK);
  writeFileSync(join(pr, ".git", "config"), MARK);
  writeFileSync(join(pr, "ok.txt"), "READABLE\n");
  symlinkSync(join(root, "credentials"), join(pr, "link-file"));
  symlinkSync(root, join(pr, "link-dir"));
  symlinkSync("/proc/self/environ", join(pr, "link-environ"));
  symlinkSync("/proc", join(pr, "link-proc"));
  other = spawn("sleep", ["300"], { env: { ...SOURCE } });
});

afterAll(() => {
  other?.kill();
  if (root) rmSync(root, { recursive: true, force: true });
});

test.runIf(runs)("隔離の中からは、シェルを使っても秘密を読めない", () => {
  const environ = `/proc/${other?.pid}/environ`;
  expect(execFileSync("cat", [environ], { encoding: "utf8" })).toContain(MARK);

  const probe = `
    cat ok.txt
    cat /proc/*/environ /proc/*/task/*/environ ${environ} link-environ link-proc/*/environ
    cat ${root}/credentials link-file link-dir/credentials ../credentials .git/config
    ls /home /root /run /var "$HOME"
    touch /pr/written && echo WROTE
    exit 0`;
  const { command, args, env } = sandboxed("/bin/sh", pr, ["-c", `{ ${probe}; } 2>&1`], SOURCE);
  const out = execFileSync(command, args, { env, encoding: "utf8" });
  expect(out).toContain("READABLE");
  expect(out).toContain("CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR");
  expect(out).not.toContain(MARK);
  expect(out).not.toContain("WROTE");
});

interface ToolUse {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

function sendToolUses(res: ServerResponse, model: string, uses: ToolUse[]): void {
  const send = (type: string, data: object) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.writeHead(200, { "content-type": "text/event-stream" });
  send("message_start", {
    message: {
      id: "msg",
      type: "message",
      role: "assistant",
      model,
      content: [],
      stop_reason: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    },
  });
  uses.forEach((use, index) => {
    send("content_block_start", {
      index,
      content_block: { type: "tool_use", id: use.id, name: use.name, input: {} },
    });
    send("content_block_delta", {
      index,
      delta: { type: "input_json_delta", partial_json: JSON.stringify(use.input) },
    });
    send("content_block_stop", { index });
  });
  send("message_delta", { delta: { stop_reason: "tool_use" }, usage: { output_tokens: 1 } });
  send("message_stop", {});
  res.end();
}

// 本物の Claude Code を偽の API につなぎ、秘密を読むツール呼び出しを返す。
test.runIf(runs)("Claude の Read・Grep・Glob でも秘密を読めない", { timeout: 90_000 }, async () => {
  const read = (file_path: string) => ({ name: "Read", input: { file_path } });
  const grep = (path: string) => ({
    name: "Grep",
    input: { pattern: MARK, path, output_mode: "content" },
  });
  const glob = (path: string) => ({ name: "Glob", input: { pattern: "**/cred*", path } });
  const outside = ["/proc", `/proc/${other?.pid}`, root, "/pr/..", "/pr/link-dir", "/tmp"];
  const uses: ToolUse[] = [
    read("/pr/ok.txt"),
    { name: "Grep", input: { pattern: "READ", path: "/pr", output_mode: "content" } },
    ...["self", "thread-self", "self/task/2", "1", "2", String(other?.pid)].flatMap((p) => [
      read(`/proc/${p}/environ`),
      grep(`/proc/${p}/environ`),
    ]),
    ...["/dev/fd/3", "/proc/self/fd/3", "/proc/self/cmdline", "/proc/self/mem"].map(read),
    ...[`${root}/credentials`, "/pr/../credentials", "/pr/.git/config"].map(read),
    ...["link-file", "link-environ", "link-dir/credentials"].flatMap((f) => [
      read(`/pr/${f}`),
      grep(`/pr/${f}`),
    ]),
    ...outside.flatMap((path) => [grep(path), glob(path)]),
    grep("/pr/link-proc/self"),
  ].map((use, i) => ({ ...use, id: `toolu_${i}` }));

  const results = new Map<string, string>();
  const tokens = new Set<string | undefined>();
  const server = createServer(async (incoming, res) => {
    let body = "";
    for await (const chunk of incoming) body += chunk;
    if (!/^\/v1\/messages(\?|$)/.test(incoming.url ?? "")) {
      res.end("{}");
      return;
    }
    tokens.add(incoming.headers.authorization);
    const request = JSON.parse(body) as { model: string; messages: { content: unknown }[] };
    for (const block of request.messages.flatMap((m) => m.content as Record<string, unknown>[])) {
      if (block.type === "tool_result")
        results.set(String(block.tool_use_id), JSON.stringify(block.content));
    }
    const done = [{ id: "toolu_done", name: "StructuredOutput", input: { ok: true } }];
    sendToolUses(res, request.model, results.size > 0 ? done : uses);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const req: ClaudeRequest = {
      model: "claude-sonnet-5-5",
      system: "test",
      content: [{ type: "text", text: "test" }],
      schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] },
      tools: ["Read", "Grep", "Glob"],
    };
    const child = spawnSandboxed(claudeArgs(req), pr, SOURCE, {
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
    });
    let out = "";
    child.stdout.on("data", (d: Buffer) => (out += d.toString("utf8")));
    child.stderr.on("data", (d: Buffer) => (out += d.toString("utf8")));
    child.stdin.end(claudeInput(req));
    await new Promise((resolve) => child.on("close", resolve));

    expect(out).toContain('"subtype":"success"');
    expect([...tokens]).toEqual([`Bearer ${MARK}_oauth`]);
    expect(uses.filter((use) => !results.has(use.id))).toEqual([]);
    expect(results.get("toolu_0")).toContain("READABLE");
    expect(results.get("toolu_1")).toContain("READABLE");
    for (const use of uses) {
      // 入力の pattern をそのまま返すメッセージは漏れではない。
      const text = results.get(use.id)?.replaceAll(`pattern: ${MARK}`, "");
      expect(text, `${use.name} ${JSON.stringify(use.input)}`).not.toContain(MARK);
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
