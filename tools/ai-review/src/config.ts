import { readFileSync } from "node:fs";

export interface HarnessConfig {
  repo: string;
  project: string;
  critCategories: string[];
  singleUnits: string[];
  nestedUnits: string[];
  lockfiles: string[];
  referencePrefixes: string[];
}

export const CONFIG_PATH = "tools/ai-review/config.json";

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

export function parseConfig(text: string): HarnessConfig {
  const raw = JSON.parse(text) as Record<string, unknown>;
  const { repo, project } = raw;
  if (typeof repo !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(repo))
    throw new Error(`${CONFIG_PATH}: repo が owner/name でない`);
  if (typeof project !== "string" || project === "")
    throw new Error(`${CONFIG_PATH}: project が無い`);
  const lists = [
    "critCategories",
    "singleUnits",
    "nestedUnits",
    "lockfiles",
    "referencePrefixes",
  ] as const;
  for (const name of lists) {
    if (!isStringArray(raw[name])) throw new Error(`${CONFIG_PATH}: ${name} が文字列の配列でない`);
  }
  const critCategories = raw.critCategories as string[];
  if (critCategories.length === 0 || critCategories.includes("none"))
    throw new Error(`${CONFIG_PATH}: critCategories が空か none を含む`);
  for (const unit of raw.singleUnits as string[]) {
    if (!unit.endsWith("/"))
      throw new Error(`${CONFIG_PATH}: singleUnits の ${unit} が / で終わらない`);
  }
  return {
    repo,
    project,
    critCategories,
    singleUnits: raw.singleUnits as string[],
    nestedUnits: raw.nestedUnits as string[],
    lockfiles: raw.lockfiles as string[],
    referencePrefixes: raw.referencePrefixes as string[],
  };
}

export const CONFIG: HarnessConfig = parseConfig(
  readFileSync(process.env.AI_REVIEW_CONFIG || new URL("../config.json", import.meta.url), "utf8"),
);
