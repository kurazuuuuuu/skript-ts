import type { HumanReviewMatch } from "./paths.ts";
import type { ReviewResult } from "./types.ts";
import { LABELS } from "./types.ts";

export type Outcome = "merge-candidate" | "blocked" | "human" | "unverified";

export type StateLabel = typeof LABELS.approved | typeof LABELS.blocked | typeof LABELS.unverified;

export interface DecisionInput {
  results: ReviewResult[];
  humanMatches: HumanReviewMatch[];
  labels: string[];
  draft: boolean;
}

export interface Decision {
  outcome: Outcome;
  reasons: string[];
  label: StateLabel;
}

function critReasons(results: ReviewResult[]): string[] {
  return results.flatMap((r) =>
    r.findings
      .filter((f) => f.severity === "crit")
      .map(
        (f) =>
          `${r.kind} の Crit: ${f.title}${f.file ? ` (${f.file}${f.line ? `:${f.line}` : ""})` : ""}`,
      ),
  );
}

function holdReasons(input: DecisionInput): string[] {
  const reasons: string[] = [];
  if (input.labels.includes(LABELS.noAutoMerge))
    reasons.push(
      `\`${LABELS.noAutoMerge}\` が付いているので、ステータスを failure にして auto-merge を止める`,
    );
  if (input.draft) reasons.push("ドラフトなので、Ready for review にするまでマージされない");
  return reasons;
}

export function decide(input: DecisionInput): Decision {
  const failed = input.results.filter((r) => r.status === "failed");
  if (failed.length > 0) {
    return {
      outcome: "unverified",
      reasons: failed.map((r) => `${r.kind} の判定に失敗した${r.failure ? `: ${r.failure}` : ""}`),
      label: LABELS.unverified,
    };
  }

  const crits = critReasons(input.results);

  if (input.humanMatches.length > 0) {
    return {
      outcome: "human",
      reasons: [
        ...input.humanMatches.map((m) => `要人間パスを含む: \`${m.file}\` (\`${m.pattern}\`)`),
        ...crits,
      ],
      label: crits.length > 0 ? LABELS.blocked : LABELS.approved,
    };
  }

  if (!input.results.some((r) => r.kind === "code" && r.status === "ok")) {
    return {
      outcome: "unverified",
      reasons: ["コードの判定が無い"],
      label: LABELS.unverified,
    };
  }

  if (crits.length > 0) {
    return { outcome: "blocked", reasons: crits, label: LABELS.blocked };
  }

  return {
    outcome: "merge-candidate",
    reasons: ["すべての判定に Crit が無い", ...holdReasons(input)],
    label: LABELS.approved,
  };
}
