import { parseArgs } from "node:util";
import { followupCommand } from "./commands/followup.ts";
import { DEFAULT_LOCAL_BASE, EXIT_FAILED, localCommand } from "./commands/local.ts";
import { runCommand } from "./commands/run.ts";
import { errorMessage } from "./commands/shared.ts";
import { DEFAULT_MODEL } from "./types.ts";

const USAGE = `usage:
  cli.ts run [--pr N] [--repo-root DIR] [--harness-root DIR]
             [--dry-run [--allow-closed] [--checkout SHA] [--no-code]] [--model M]
      CI 用。PR を判定し、コメント・ラベル・コミットステータス (ai-review) を付ける
  cli.ts followup [--pr N]
      マージ済みの PR の Major・Minor の指摘を Issue に起票する
  cli.ts local [--base REF] [--title T] [--body-file F] [--no-code] [--model M]
      PR を作る前に手元で判定する。GitHub には触らない
      --base の既定は ${DEFAULT_LOCAL_BASE}。merge-base から HEAD までのコミット済みの変更を見る
      終了コード: 0 = Crit なし / 1 = Crit あり / 2 = 判定に失敗した

  PR 番号は --pr か環境変数 PR_NUMBER。リポジトリは環境変数 REPO (既定は config.json の repo)`;

const OPTIONS = {
  help: { type: "boolean", short: "h", default: false },
  pr: { type: "string" },
  "repo-root": { type: "string" },
  "harness-root": { type: "string" },
  "dry-run": { type: "boolean", default: false },
  "allow-closed": { type: "boolean", default: false },
  checkout: { type: "string" },
  "no-code": { type: "boolean", default: false },
  base: { type: "string", default: DEFAULT_LOCAL_BASE },
  title: { type: "string" },
  "body-file": { type: "string" },
  model: { type: "string", default: process.env.AI_REVIEW_MODEL || DEFAULT_MODEL },
} as const;

type Args = ReturnType<typeof parseArgs<{ options: typeof OPTIONS; allowPositionals: true }>>;

function parse(): Args {
  try {
    return parseArgs({ options: OPTIONS, allowPositionals: true });
  } catch (error) {
    console.error(`${errorMessage(error)}\n\n${USAGE}`);
    process.exit(2);
  }
}

function prNumber(raw: string | undefined): number {
  const value = raw ?? process.env.PR_NUMBER;
  const number = Number(value);
  if (!value || !Number.isInteger(number) || number <= 0) {
    throw new Error(`PR 番号が無い (--pr か PR_NUMBER)\n${USAGE}`);
  }
  return number;
}

function stdout(message: string): void {
  console.log(message);
}

function stderr(message: string): void {
  console.error(message);
}

const { values: args, positionals } = parse();

const commands: Record<string, () => Promise<number>> = {
  async run() {
    await runCommand(
      {
        pr: prNumber(args.pr),
        ...(args["repo-root"] ? { repoRoot: args["repo-root"] } : {}),
        ...(args["harness-root"] ? { harnessRoot: args["harness-root"] } : {}),
        ...(args.checkout ? { checkout: args.checkout } : {}),
        dryRun: args["dry-run"],
        allowClosed: args["allow-closed"],
        noCode: args["no-code"],
        model: args.model,
      },
      stdout,
    );
    return 0;
  },
  async followup() {
    await followupCommand(prNumber(args.pr), stdout);
    return 0;
  },
  async local() {
    return localCommand(
      {
        base: args.base,
        ...(args.title ? { title: args.title } : {}),
        ...(args["body-file"] ? { bodyFile: args["body-file"] } : {}),
        noCode: args["no-code"],
        model: args.model,
      },
      stdout,
      stderr,
    );
  },
};

const command = positionals[0];
const handler = command ? commands[command] : undefined;
if (args.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!handler) {
  console.error(USAGE);
  process.exit(2);
}
try {
  process.exitCode = await handler();
} catch (error) {
  const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
  console.error(`::error::${detail}`);
  process.exit(command === "local" ? EXIT_FAILED : 1);
}
