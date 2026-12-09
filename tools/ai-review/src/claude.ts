import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { sandboxed, TOKEN_FD } from "./sandbox.ts";

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: "image/png"; data: string } };

export interface ClaudeRequest {
  model: string;
  system: string;
  content: ContentBlock[];
  schema: object;
  tools?: string[];
  cwd?: string;
  timeoutSeconds?: number;
}

export interface ClaudeResponse<T> {
  output: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export class ClaudeError extends Error {
  readonly reason: "auth" | "limit" | "timeout" | "failure";

  constructor(reason: ClaudeError["reason"], message: string) {
    super(message);
    this.reason = reason;
  }
}

const RETRY_DELAY_MS = 30_000;

const NODE_MODULES = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules");

function claudeBin(): string {
  return process.env.AI_REVIEW_CLAUDE_BIN || join(NODE_MODULES, ".bin", "claude");
}

export function isolationArgs(tools: string[]): string[] {
  return [
    "--tools",
    tools.join(","),
    "--strict-mcp-config",
    "--mcp-config",
    '{"mcpServers":{}}',
    "--disable-slash-commands",
    "--settings",
    '{"disableAllHooks":true}',
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--restricted",
  ];
}

const PASSED_ENV = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "CLAUDE_CONFIG_DIR",
  "XDG_CONFIG_HOME",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "TZ",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_API_KEY",
  "HTTPS_PROXY",
  "HTTP_PROXY",
  "NO_PROXY",
  "NODE_EXTRA_CA_CERTS",
];

export function claudeEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ENABLE_CLAUDEAI_MCP_SERVERS: "false" };
  for (const name of PASSED_ENV) {
    if (source[name] !== undefined) env[name] = source[name];
  }
  return env;
}

/** GitHub Actions では必ず隔離して動かす。bwrap が無ければ起動に失敗し、判定も失敗する。 */
export function spawnSandboxed(
  args: string[],
  cwd: string,
  source: NodeJS.ProcessEnv,
  extraEnv: NodeJS.ProcessEnv = {},
): ChildProcessWithoutNullStreams {
  const bin = join(NODE_MODULES, "@anthropic-ai", "claude-code", "bin", "claude.exe");
  const launch = sandboxed(bin, cwd, args, source);
  const child = spawn(launch.command, launch.args, {
    env: { ...launch.env, ...extraEnv },
    stdio: ["pipe", "pipe", "pipe", "pipe"],
  });
  const token = child.stdio[TOKEN_FD] as Writable;
  token.on("error", () => {});
  token.end(source.CLAUDE_CODE_OAUTH_TOKEN ?? "");
  return child as ChildProcessWithoutNullStreams;
}

function spawnClaude(args: string[], cwd: string): ChildProcessWithoutNullStreams {
  if (process.env.GITHUB_ACTIONS === "true" && !process.env.AI_REVIEW_CLAUDE_BIN)
    return spawnSandboxed(args, cwd, process.env);
  return spawn(claudeBin(), args, { cwd, env: claudeEnv(process.env) });
}

export function claudeArgs(req: ClaudeRequest): string[] {
  const args = [
    "-p",
    "--model",
    req.model,
    ...isolationArgs(req.tools ?? []),
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--verbose",
    "--system-prompt",
    req.system,
    "--json-schema",
    JSON.stringify(req.schema),
  ];
  if (req.tools?.length)
    args.push("--allowedTools", req.tools.join(","), "--permission-mode", "dontAsk");
  return args;
}

export function claudeInput(req: ClaudeRequest): string {
  return `${JSON.stringify({ type: "user", message: { role: "user", content: req.content } })}\n`;
}

function classify(text: string): ClaudeError["reason"] {
  if (/401|unauthori[sz]ed|invalid.*token|oauth|not logged in/i.test(text)) return "auth";
  if (/rate.?limit|usage limit|429|quota/i.test(text)) return "limit";
  return "failure";
}

interface ResultMessage {
  type: "result";
  subtype: string;
  structured_output?: unknown;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  modelUsage?: Record<string, unknown>;
  duration_ms?: number;
  result?: string;
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function isResultMessage(value: unknown): value is ResultMessage {
  return (
    typeof value === "object" && value !== null && (value as { type?: unknown }).type === "result"
  );
}

function findResult(stdout: string): ResultMessage | undefined {
  return stdout.trim().split("\n").map(parseLine).find(isResultMessage);
}

function runOnce<T>(req: ClaudeRequest): Promise<ClaudeResponse<T>> {
  const cwd = req.cwd ?? mkdtempSync(join(tmpdir(), "ai-review-"));
  return new Promise((resolve, reject) => {
    const child = spawnClaude(claudeArgs(req), cwd);
    let timedOut = false;
    const timer = setTimeout(
      () => {
        timedOut = true;
        child.kill("SIGKILL");
      },
      (req.timeoutSeconds ?? 600) * 1000,
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d: Buffer) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new ClaudeError("failure", e.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(
          new ClaudeError("timeout", `claude が ${req.timeoutSeconds ?? 600} 秒で終わらなかった`),
        );
        return;
      }
      const result = findResult(stdout);
      if (result?.subtype !== "success" || result.structured_output == null) {
        const text = `${result?.subtype ?? ""} ${result?.result ?? ""} ${stderr.slice(-2000)}`;
        reject(new ClaudeError(classify(text), `claude exited ${code}: ${text.trim()}`));
        return;
      }
      const usage = result.usage ?? {};
      resolve({
        output: result.structured_output as T,
        model: Object.keys(result.modelUsage ?? {})[0] ?? req.model,
        inputTokens:
          (usage.input_tokens ?? 0) +
          (usage.cache_creation_input_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens ?? 0,
        durationMs: result.duration_ms ?? 0,
      });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(claudeInput(req));
  });
}

export async function callClaude<T>(req: ClaudeRequest): Promise<ClaudeResponse<T>> {
  try {
    return await runOnce<T>(req);
  } catch (e) {
    if (e instanceof ClaudeError && e.reason === "auth") throw e;
    await sleep(Number(process.env.AI_REVIEW_RETRY_DELAY_MS ?? RETRY_DELAY_MS));
    return runOnce<T>(req);
  }
}
