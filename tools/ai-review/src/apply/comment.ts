import type { Decision } from "../decide.ts";
import { resultsDigestComment } from "../followup.ts";
import { COMMENT_MARKER, LABELS, type ReviewResult, STATUS_CONTEXT } from "../types.ts";

function headline(decision: Decision, labels: string[]): string {
  switch (decision.outcome) {
    case "merge-candidate":
      return labels.includes(LABELS.noAutoMerge)
        ? `Crit なし。\`${LABELS.noAutoMerge}\` のため \`${STATUS_CONTEXT}\` を failure にし、auto-merge を止めています。`
        : `Crit なし。\`${STATUS_CONTEXT}\` を success にしました。auto-merge が有効なら、ほかの必須チェックが通るとマージされます。`;
    case "blocked":
      return "Crit があるのでマージを止めています。直して push すると判定し直します。";
    case "human":
      return `要人間パスを含むのでマージを止めています (\`${LABELS.human}\`)。人がレビューしてマージしてください。`;
    case "unverified":
      return "判定できなかったのでマージを止めています。";
  }
}

export function buildComment(args: {
  decision: Decision;
  headSha: string;
  labels: string[];
  sections: string[];
  results?: ReviewResult[];
}): string {
  const { decision, headSha, labels, sections, results } = args;
  const lines = [
    COMMENT_MARKER,
    "## AI レビュー",
    "",
    `**結果: \`${decision.label}\`** — ${headline(decision, labels)}`,
    "",
    `head \`${headSha.slice(0, 7)}\``,
  ];
  if (decision.reasons.length > 0) lines.push("", ...decision.reasons.map((r) => `- ${r}`));
  for (const section of sections) {
    if (section.trim()) lines.push("", section.trim());
  }
  if (results && results.length > 0) lines.push("", resultsDigestComment(results));
  return `${lines.join("\n")}\n`;
}
