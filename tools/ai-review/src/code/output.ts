import { CONFIG } from "../config.ts";
import type { CritCategory, Finding, Severity } from "../types.ts";

export const CODE_CRIT_CATEGORIES: readonly string[] = CONFIG.critCategories;

const SEVERITIES = ["crit", "major", "minor", "nit"] as const satisfies readonly Severity[];

export const OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "findings"],
  properties: {
    summary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "severity",
          "critCategory",
          "title",
          "detail",
          "failureScenario",
          "file",
          "line",
        ],
        properties: {
          severity: { type: "string", enum: SEVERITIES },
          critCategory: { type: "string", enum: [...CODE_CRIT_CATEGORIES, "none"] },
          title: { type: "string" },
          detail: { type: "string" },
          failureScenario: { type: "string" },
          file: { type: ["string", "null"] },
          line: { type: ["integer", "null"] },
        },
      },
    },
  },
} as const;

export interface RawFinding {
  severity?: unknown;
  critCategory?: unknown;
  title?: unknown;
  detail?: unknown;
  failureScenario?: unknown;
  file?: unknown;
  line?: unknown;
}

export interface RawOutput {
  summary?: unknown;
  findings?: unknown;
}

export interface CheckedFinding extends RawFinding {
  severity: Severity;
}

export interface CheckedOutput {
  summary: string;
  findings: CheckedFinding[];
}

export type CheckedResult = { ok: true; output: CheckedOutput } | { ok: false; error: string };

export interface FileFacts {
  changed: Set<string>;
  deleted: Set<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptional(value: unknown, accept: (v: unknown) => boolean): boolean {
  return value === undefined || accept(value);
}

const isString = (v: unknown): boolean => typeof v === "string";
const isStringOrNull = (v: unknown): boolean => v === null || typeof v === "string";
const isLine = (v: unknown): boolean =>
  v === null || (typeof v === "number" && Number.isInteger(v));
const isCritCategoryValue = (v: unknown): boolean =>
  v === "none" || (typeof v === "string" && CODE_CRIT_CATEGORIES.includes(v));

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isSeverity(value: unknown): value is Severity {
  return (SEVERITIES as readonly unknown[]).includes(value);
}

function isCodeCritCategory(value: unknown): value is CritCategory {
  return typeof value === "string" && CODE_CRIT_CATEGORIES.includes(value);
}

function findingProblem(raw: unknown): string | null {
  if (!isRecord(raw)) return "オブジェクトではない";
  if (!isSeverity(raw.severity)) return "severity が crit・major・minor・nit のどれでもない";
  if (!isOptional(raw.critCategory, isCritCategoryValue)) return "critCategory が不正";
  if (!isString(raw.title)) return "title が文字列ではない";
  if (!isOptional(raw.detail, isString)) return "detail が文字列ではない";
  if (!isOptional(raw.failureScenario, isString)) return "failureScenario が文字列ではない";
  if (!isOptional(raw.file, isStringOrNull)) return "file が文字列でも null でもない";
  if (!isOptional(raw.line, isLine)) return "line が整数でも null でもない";
  return null;
}

function isCheckedFinding(raw: unknown): raw is CheckedFinding {
  return findingProblem(raw) === null;
}

export function checkOutput(raw: unknown): CheckedResult {
  if (!isRecord(raw)) return { ok: false, error: "出力がオブジェクトではない" };
  if (!Array.isArray(raw.findings)) return { ok: false, error: "findings が配列ではない" };
  if (!isString(raw.summary)) return { ok: false, error: "summary が文字列ではない" };
  const findings: CheckedFinding[] = [];
  for (const [i, finding] of raw.findings.entries()) {
    if (!isCheckedFinding(finding)) {
      return { ok: false, error: `${i + 1} 件目の指摘の ${findingProblem(finding)}` };
    }
    findings.push(finding);
  }
  return { ok: true, output: { summary: text(raw.summary), findings } };
}

export function normalizeFinding(raw: CheckedFinding, facts: FileFacts): Finding {
  const severity = raw.severity;
  const category = isCodeCritCategory(raw.critCategory) ? raw.critCategory : undefined;
  const rawFile = text(raw.file).replace(/^\.?\//, "");
  const known = rawFile !== "" && facts.changed.has(rawFile);
  let detail = text(raw.detail);
  if (rawFile !== "" && !known) detail = `\`${rawFile}\`: ${detail}`;
  const line =
    typeof raw.line === "number" && Number.isInteger(raw.line) && raw.line >= 1
      ? raw.line
      : undefined;
  const finding: Finding = {
    kind: "code",
    severity,
    title: text(raw.title) || "(タイトルなし)",
    detail,
    failureScenario: text(raw.failureScenario),
  };
  if (severity === "crit" && category) finding.critCategory = category;
  if (known) {
    finding.file = rawFile;
    if (line !== undefined && !facts.deleted.has(rawFile)) finding.line = line;
  }
  return finding;
}

function findingKey(f: Finding): string {
  return `${f.file ?? ""}\0${f.line ?? ""}\0${f.title}`;
}

const SEVERITY_ORDER: Record<Severity, number> = { crit: 0, major: 1, minor: 2, nit: 3 };

export function compareFindings(a: Finding, b: Finding): number {
  return (
    SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
    (a.file ?? "￿").localeCompare(b.file ?? "￿") ||
    (a.line ?? 0) - (b.line ?? 0)
  );
}

export interface BatchOutput {
  units: string[];
  output: CheckedOutput;
}

export function mergeOutputs(
  outputs: BatchOutput[],
  facts: FileFacts,
): { summary: string; findings: Finding[] } {
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const { output } of outputs) {
    for (const raw of output.findings) {
      const finding = normalizeFinding(raw, facts);
      const key = findingKey(finding);
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push(finding);
    }
  }
  findings.sort(compareFindings);
  const summaries = outputs
    .map(({ units, output }) => ({ units, summary: text(output.summary) }))
    .filter((s) => s.summary !== "");
  const summary =
    summaries.length === 1 && outputs.length === 1
      ? (summaries[0]?.summary ?? "")
      : summaries.map((s) => `**${s.units.join("・")}**: ${s.summary}`).join("\n\n");
  return { summary, findings };
}

export const PR_BODY_SECTIONS = ["概要", "合意したこと", "確認したこと"] as const;

export function missingBodySections(body: string): string[] {
  const headings = new Set(
    body
      .split(/\r?\n/)
      .map((line) => /^##\s+(.+?)\s*#*\s*$/.exec(line)?.[1]?.replace(/\s+/g, " "))
      .filter((h): h is string => h !== undefined),
  );
  return PR_BODY_SECTIONS.filter((section) => !headings.has(section));
}

export function bodySectionsNote(body: string): string {
  const missing = missingBodySections(body);
  if (missing.length === 0) return "";
  const all = PR_BODY_SECTIONS.map((s) => `\`## ${s}\``).join(" ");
  return `PR の本文に ${missing.map((s) => `\`## ${s}\``).join("・")} の節が無い。判定は本文の合意を前提にするので、次からは ${PR_BODY_SECTIONS.length} 節 (${all}) を書く。`;
}
