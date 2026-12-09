import { type GitHub, PULL_FILES_LIMIT, type PullFile } from "./github/index.ts";

export const HUMAN_REVIEW_PATHS_FILE = "tools/ai-review/human-review-paths.yml";

export interface HumanReviewMatch {
  file: string;
  pattern: string;
}

export function parseHumanReviewPatterns(yaml: string): string[] {
  const patterns: string[] = [];
  let inBlock = false;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^\S/.test(line) && !line.startsWith("#")) {
      inBlock = /^human_review\s*:\s*$/.test(line);
      continue;
    }
    if (!inBlock) continue;
    const item = /^\s*-\s*(?:'([^']*)'|"([^"]*)"|([^\s#'"][^#]*?))\s*(?:#.*)?$/.exec(line);
    const pattern = item?.[1] ?? item?.[2] ?? item?.[3];
    if (pattern) patterns.push(pattern);
  }
  return patterns;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function segmentToRegExp(segment: string): string {
  let out = "";
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i] as string;
    if (ch === "*") {
      while (segment[i + 1] === "*") i++;
      out += "[^/]*";
    } else if (ch === "?") {
      out += "[^/]";
    } else if (ch === "[") {
      const end = segment.indexOf("]", i + 2);
      if (end === -1) {
        out += "\\[";
        continue;
      }
      let body = segment.slice(i + 1, end);
      if (body.startsWith("!")) body = `^${body.slice(1)}`;
      out += `[${body.replace(/\\/g, "\\\\")}]`;
      i = end;
    } else if (ch === "{") {
      const end = segment.indexOf("}", i);
      if (end === -1) {
        out += "\\{";
        continue;
      }
      out += `(?:${segment
        .slice(i + 1, end)
        .split(",")
        .map(segmentToRegExp)
        .join("|")})`;
      i = end;
    } else {
      out += escapeRegExp(ch);
    }
  }
  return out;
}

export function globToRegExp(pattern: string): RegExp {
  const segments = pattern.replace(/^\.\//, "").split("/");
  const last = segments.length - 1;
  let out = "";
  let separated = true;
  segments.forEach((segment, i) => {
    if (segment === "**") {
      if (i === last) out += i === 0 ? ".*" : "(?:/.*)?";
      else out += i === 0 ? "(?:.*/)?" : "/(?:.*/)?";
      separated = i !== last;
      return;
    }
    out += (separated ? "" : "/") + segmentToRegExp(segment);
    separated = false;
  });
  return new RegExp(`^${out}$`);
}

export function matchHumanReview(files: string[], patterns: string[]): HumanReviewMatch[] {
  const compiled = patterns.map((pattern) => ({ pattern, re: globToRegExp(pattern) }));
  const matches: HumanReviewMatch[] = [];
  for (const file of new Set(files)) {
    const hit = compiled.find(({ re }) => re.test(file));
    if (hit) matches.push({ file, pattern: hit.pattern });
  }
  return matches;
}

export function changedPaths(files: PullFile[]): string[] {
  return files.flatMap((f) =>
    f.previousFilename ? [f.filename, f.previousFilename] : [f.filename],
  );
}

export async function findHumanReviewPaths(
  gh: GitHub,
  files: PullFile[],
  ref = process.env.AI_REVIEW_PATHS_REF || "main",
): Promise<HumanReviewMatch[]> {
  const raw = await gh.readFile(HUMAN_REVIEW_PATHS_FILE, ref);
  if (raw === null) return [{ file: HUMAN_REVIEW_PATHS_FILE, pattern: `${ref} から読めない` }];
  const patterns = parseHumanReviewPatterns(raw.toString("utf8"));
  if (patterns.length === 0)
    return [{ file: HUMAN_REVIEW_PATHS_FILE, pattern: `${ref} のパターンが 0 件` }];
  const matches = matchHumanReview(changedPaths(files), patterns);
  if (files.length >= PULL_FILES_LIMIT) {
    matches.push({
      file: `変更ファイル ${files.length} 件`,
      pattern: `GitHub の API が返す上限 (${PULL_FILES_LIMIT} 件) に達し、全ファイルを照合できない`,
    });
  }
  return matches;
}
