import type { ReviewContext } from "../types.ts";
import { type Batch, describeFile, type ExcludedFile } from "./files.ts";
import { EXCLUDED_KINDS } from "./render.ts";

export function buildPrompt(
  ctx: ReviewContext,
  batch: Batch,
  body: string,
  excluded: ExcludedFile[],
): string {
  const scope = batch.files.map((f) => `- ${describeFile(f)}`);
  const parts = [
    `# ${ctx.pr.number > 0 ? `PR #${ctx.pr.number} ` : ""}${ctx.pr.title}`,
    "",
    "## PR の本文",
    "<pr_body>",
    ctx.pr.body.trim() || "(本文なし)",
    "</pr_body>",
    "",
    `## PR 全体の変更ファイル (${ctx.pr.files.length} 件)`,
    ...ctx.pr.files.map((f) => `- ${f}`),
  ];
  if (excluded.length > 0) {
    parts.push(
      "",
      `## 判定から外したファイル (${excluded.length} 件、${EXCLUDED_KINDS})`,
      ...excluded.map((f) => `- ${f.path} (${f.reason})`),
    );
  }
  parts.push(
    "",
    `## この呼び出しで判定する範囲: ${batch.units.join("・")} (${batch.files.length} ファイル)`,
    "先頭の文字は A=追加・M=変更・D=削除・R=リネーム・C=コピー・T=種類の変更。",
    ...scope,
    "",
  );
  if (batch.mode === "diff") {
    parts.push("## 差分 (base → 判定する変更を入れた結果)", "<diff>", body.trimEnd(), "</diff>");
  } else {
    parts.push(
      `## 差分の統計 (差分が ${batch.lines} 行と大きいので中身は渡さない)`,
      "<diff_stat>",
      body.trimEnd(),
      "</diff_stat>",
      "",
      "変更されたファイルは Read・Grep で中身を読み、A・M・R のどのファイルの問題も findings に入れてよい。手順書の「差分が大きい単位」に従う。",
    );
  }
  parts.push("", "上の範囲のファイルについて、手順書に従って summary と findings を返す。");
  return parts.join("\n");
}
