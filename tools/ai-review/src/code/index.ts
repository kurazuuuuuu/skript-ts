import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG } from "../config.ts";
import { ClaudeError, type ClaudeResponse, callClaude } from "../claude.ts";
import { inputKey } from "../key.ts";
import type { Reviewer, ReviewOutcome } from "../review.ts";
import { MAX_JUDGE_CALLS, type ReviewContext, type ReviewResult, type Usage } from "../types.ts";
import {
  type Batch,
  type ChangedFile,
  type ExcludedFile,
  formatStat,
  groupUnits,
  parseNameStatus,
  parseNumstat,
  partitionFiles,
  pathspecs,
  planBatches,
  withStatus,
} from "./files.ts";
import { gitDiff, gitPatch } from "./git.ts";
import {
  type BatchOutput,
  bodySectionsNote,
  checkOutput,
  type FileFacts,
  mergeOutputs,
  OUTPUT_SCHEMA,
  type RawOutput,
} from "./output.ts";
import { buildPrompt } from "./prompt.ts";
import { EXCLUDED_KINDS, renderCodeSection } from "./render.ts";

export const MANUAL_PATH = "tools/ai-review/CODE.md";

export const SYSTEM_PREAMBLE = [
  `あなたは ${CONFIG.project} の PR の判定役。作業ディレクトリは判定する変更を入れた後のチェックアウト。`,
  "使えるツールは Read・Grep・Glob だけ。以下の手順書に従って判定し、指定の JSON スキーマで返す。",
].join("\n");

const TOOLS = ["Read", "Grep", "Glob"];
const TIMEOUT_SECONDS = 900;

interface BatchPlan {
  units: string[];
  mode: Batch["mode"];
  lines: number;
  files: string[];
}

export interface CodeReviewDetails {
  batches: BatchPlan[];
  excluded: ExcludedFile[];
}

interface Prepared {
  included: ChangedFile[];
  excluded: ExcludedFile[];
  deleted: Set<string>;
  changed: Set<string>;
  diff: string;
}

async function prepare(ctx: ReviewContext): Promise<Prepared> {
  const range = [ctx.repoRoot, ctx.diffBaseSha, ctx.mergeSha] as const;
  const [numstat, nameStatus] = await Promise.all([
    gitDiff(...range, ["--numstat", "-z"]),
    gitDiff(...range, ["--name-status", "-z"]),
  ]);
  const statuses = parseNameStatus(nameStatus);
  const all = withStatus(parseNumstat(numstat), statuses);
  const { included, excluded } = partitionFiles(all);
  const diff = included.length > 0 ? await gitPatch(...range, pathspecs(included)) : "";
  return {
    included,
    excluded,
    deleted: new Set(all.filter((f) => f.status === "D").map((f) => f.path)),
    changed: new Set([...all.map((f) => f.path), ...ctx.pr.files]),
    diff,
  };
}

export function codeInputKey(ctx: ReviewContext, diff: string, instructions: string): string {
  return inputKey({
    diff,
    title: ctx.pr.title,
    body: ctx.pr.body,
    files: [...ctx.pr.files].sort().join("\n"),
    instructions,
    model: ctx.model,
    harness: `${SYSTEM_PREAMBLE}\n${JSON.stringify(OUTPUT_SCHEMA)}`,
  });
}

function failure(
  key: string,
  message: string,
  details: CodeReviewDetails,
  usage?: Usage,
): ReviewResult {
  return {
    kind: "code",
    status: "failed",
    key,
    summary: "",
    findings: [],
    reused: false,
    failure: message,
    usage,
    details,
  };
}

function outcome(result: ReviewResult): ReviewOutcome {
  return { result, renderSection: () => renderCodeSection(result) };
}

function describeError(units: string[], error: unknown): string {
  const scope = units.join("・");
  if (error instanceof ClaudeError) {
    const reason = {
      auth: "認証の失敗 (トークンの期限切れなど)",
      limit: "使用量の上限",
      timeout: "時間切れ",
      failure: "Claude の障害または異常終了",
    }[error.reason];
    return `${scope}: ${reason}。${error.message.slice(0, 300)}`;
  }
  return `${scope}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 400);
}

export const runCodeReview: Reviewer = async (ctx, opts) => {
  const manualFile = join(ctx.harnessRoot, MANUAL_PATH);
  if (!existsSync(manualFile)) {
    return outcome(failure("", `${MANUAL_PATH} が無い`, { batches: [], excluded: [] }));
  }
  const instructions = readFileSync(manualFile, "utf8");
  let prepared: Prepared;
  try {
    prepared = await prepare(ctx);
  } catch (e) {
    return outcome(
      failure(
        "",
        `差分を取れなかった: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400),
        { batches: [], excluded: [] },
      ),
    );
  }
  const key = codeInputKey(ctx, prepared.diff, instructions);
  const batches = planBatches(groupUnits(prepared.included));
  const details: CodeReviewDetails = {
    excluded: prepared.excluded,
    batches: batches.map((b) => ({
      units: b.units,
      mode: b.mode,
      lines: b.lines,
      files: b.files.map((f) => f.path),
    })),
  };

  if (prepared.included.length === 0) {
    const summary =
      prepared.excluded.length > 0
        ? `判定の対象になる変更が無い (除外 ${prepared.excluded.length} 件: ${EXCLUDED_KINDS})。`
        : "変更が無い。";
    return outcome({
      kind: "code",
      status: "skipped",
      key,
      summary,
      findings: [],
      reused: false,
      details,
    });
  }

  const previous = opts.previous;
  if (previous && previous.kind === "code" && previous.key === key && previous.status === "ok") {
    const usage = previous.usage && {
      ...previous.usage,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 0,
    };
    return outcome({ ...previous, reused: true, usage });
  }

  if (batches.length > MAX_JUDGE_CALLS) {
    return outcome(
      failure(
        key,
        `差分を ${batches.length} 回の呼び出しに分ける必要があり、上限の ${MAX_JUDGE_CALLS} 回を超える`,
        details,
      ),
    );
  }

  const system = `${SYSTEM_PREAMBLE}\n\n${instructions}`;
  const started = Date.now();
  const settled = await Promise.allSettled(
    batches.map(async (batch): Promise<ClaudeResponse<RawOutput>> => {
      const paths = pathspecs(batch.files);
      const body =
        batch.mode === "diff"
          ? await gitPatch(ctx.repoRoot, ctx.diffBaseSha, ctx.mergeSha, paths)
          : formatStat(batch.files);
      return callClaude<RawOutput>({
        model: ctx.model,
        system,
        content: [{ type: "text", text: buildPrompt(ctx, batch, body, prepared.excluded) }],
        schema: OUTPUT_SCHEMA,
        tools: TOOLS,
        cwd: ctx.repoRoot,
        timeoutSeconds: TIMEOUT_SECONDS,
      });
    }),
  );
  const responses = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  const usage: Usage = {
    model: responses[0]?.model ?? ctx.model,
    calls: batches.length,
    inputTokens: responses.reduce((sum, r) => sum + r.inputTokens, 0),
    outputTokens: responses.reduce((sum, r) => sum + r.outputTokens, 0),
    durationMs: Date.now() - started,
  };
  const errors: string[] = [];
  const outputs: BatchOutput[] = [];
  settled.forEach((s, i) => {
    const units = batches[i]?.units ?? [];
    if (s.status === "rejected") {
      errors.push(describeError(units, s.reason));
      return;
    }
    const checked = checkOutput(s.value.output);
    if (checked.ok) outputs.push({ units, output: checked.output });
    else errors.push(`${units.join("・")}: 出力の形が不正: ${checked.error}`);
  });
  if (errors.length > 0) {
    return outcome(failure(key, errors.join(" / "), details, usage));
  }

  const facts: FileFacts = { changed: prepared.changed, deleted: prepared.deleted };
  const merged = mergeOutputs(outputs, facts);
  const note = bodySectionsNote(ctx.pr.body);
  const summary = [merged.summary, note].filter(Boolean).join("\n\n");
  return outcome({
    kind: "code",
    status: "ok",
    key,
    summary,
    findings: merged.findings,
    reused: false,
    usage,
    details,
  });
};
