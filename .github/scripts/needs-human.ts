// Does a pull request change a path that waits for a human
// (tools/ai-review/human-review-paths.yml)? Reads the changed paths
// from stdin, one per line. Exit code: 0 no, 1 yes or cannot tell.
import { readFileSync } from "node:fs";
import {
  HUMAN_REVIEW_PATHS_FILE,
  matchHumanReview,
  parseHumanReviewPatterns,
} from "../../tools/ai-review/src/paths.ts";

const files = readFileSync(0, "utf8")
  .split("\n")
  .filter((line) => line !== "");
const patterns = parseHumanReviewPatterns(readFileSync(HUMAN_REVIEW_PATHS_FILE, "utf8"));
const matches = matchHumanReview(files, patterns);
for (const match of matches) console.log(`${match.file} (${match.pattern})`);
// 3000 is where the API stops listing files.
process.exitCode =
  files.length === 0 || files.length >= 3000 || patterns.length === 0 || matches.length > 0 ? 1 : 0;
