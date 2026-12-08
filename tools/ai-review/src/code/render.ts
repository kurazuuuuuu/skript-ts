import type { Finding, ReviewResult, Severity, Usage } from "../types.ts";

export const EXCLUDED_KINDS = "lockfile・バイナリ・参考ファイル";

const SEVERITY_LABEL: Record<Severity, string> = {
  crit: "Crit",
  major: "Major",
  minor: "Minor",
  nit: "nit",
};

function cell(value: string): string {
  return value
    .replace(/\|/g, "\\|")
    .replace(/\r?\n+/g, " ")
    .trim();
}

function location(f: Finding): string {
  if (!f.file) return "-";
  return `\`${f.file}${f.line ? `:${f.line}` : ""}\``;
}

function counts(findings: Finding[]): string {
  return (Object.keys(SEVERITY_LABEL) as Severity[])
    .map((s) => `${SEVERITY_LABEL[s]} ${findings.filter((f) => f.severity === s).length}`)
    .join(" / ");
}

export function usageLine(usage: Usage | undefined, reused: boolean): string {
  if (reused) return "<sub>入力が前回と同じなので前回の判定を使った (Claude は呼んでいない)</sub>";
  if (!usage) return "";
  const seconds = Math.round(usage.durationMs / 1000);
  const tokens = `入力 ${usage.inputTokens.toLocaleString("en-US")} / 出力 ${usage.outputTokens.toLocaleString("en-US")} トークン`;
  return `<sub>${usage.model} ・ 呼び出し ${usage.calls} 回 ・ ${seconds} 秒 ・ ${tokens}</sub>`;
}

function excludedCount(details: unknown): number {
  if (typeof details !== "object" || details === null || !("excluded" in details)) return 0;
  return Array.isArray(details.excluded) ? details.excluded.length : 0;
}

function excludedLine(details: unknown): string {
  const count = excludedCount(details);
  if (count === 0) return "";
  return `<sub>判定から外したファイル ${count} 件 (${EXCLUDED_KINDS})</sub>`;
}

export function renderCodeSection(result: ReviewResult): string {
  const lines = ["### コード", ""];
  if (result.status === "skipped") {
    lines.push(result.summary || "判定の対象になる変更が無い。");
    return lines.join("\n");
  }
  if (result.status === "failed") {
    lines.push(`判定できなかった: ${result.failure ?? "理由不明"}`);
    const usage = usageLine(result.usage, false);
    if (usage) lines.push("", usage);
    return lines.join("\n");
  }
  lines.push(counts(result.findings));
  const crit = result.findings.filter((f) => f.severity === "crit");
  if (crit.length > 0) {
    lines.push("", "#### Crit (マージを止める)", "");
    for (const f of crit) {
      lines.push(`- **${cell(f.title)}** [${f.critCategory ?? "-"}] ${location(f)}`);
      if (f.detail) lines.push(`  - 理由: ${cell(f.detail)}`);
      if (f.failureScenario) lines.push(`  - 壊れる例: ${cell(f.failureScenario)}`);
    }
  }
  const others = result.findings.filter((f) => f.severity !== "crit");
  if (others.length > 0) {
    lines.push("", "#### その他の指摘", "", "| 場所 | 重大度 | 内容 |", "| --- | --- | --- |");
    for (const f of others)
      lines.push(`| ${location(f)} | ${SEVERITY_LABEL[f.severity]} | ${cell(f.title)} |`);
  }
  if (result.summary) lines.push("", result.summary);
  const footer = [usageLine(result.usage, result.reused), excludedLine(result.details)].filter(
    Boolean,
  );
  if (footer.length > 0) lines.push("", footer.join("<br>"));
  return lines.join("\n");
}
