// The AI review on the owner's machine (.githooks/gate.sh) and what
// GitHub makes of it (ai-review-target.sh). Node built-ins only.
//
//   local-review.ts record OUTPUT TITLE BODY_FILE
//       Print the description for the status local/ai-review, given the
//       standard output of `ai-review local`. Exit code 1 when a finding
//       has to be left to GitHub.
//   local-review.ts relay PR SHA
//       Exit code 0 when that status may stand in for the review of the
//       pull request; $REPO names the repository.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  HUMAN_REVIEW_PATHS_FILE,
  matchHumanReview,
  parseHumanReviewPatterns,
} from "../../tools/ai-review/src/paths.ts";
import {
  isClean,
  judgedHash,
  relayObjection,
  type RelayInput,
  type Status,
} from "./local-review-rules.ts";

const api = (path: string): string =>
  execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 1 << 28 });
/** Every page of a list. */
const list = <T>(path: string): T[] =>
  (
    JSON.parse(
      execFileSync("gh", ["api", "--paginate", "--slurp", `${path}?per_page=100`], {
        encoding: "utf8",
        maxBuffer: 1 << 28,
      }),
    ) as T[][]
  ).flat();

function needsHuman(pr: string, repo: string): boolean {
  const files = list<{ filename: string; previous_filename?: string }>(
    `repos/${repo}/pulls/${pr}/files`,
  );
  const patterns = parseHumanReviewPatterns(readFileSync(HUMAN_REVIEW_PATHS_FILE, "utf8"));
  const paths = files.flatMap((file) => [file.filename, file.previous_filename ?? file.filename]);
  // 3000 is where the API stops listing files.
  const unclear = files.length === 0 || files.length >= 3000 || patterns.length === 0;
  return unclear || matchHumanReview(paths, patterns).length > 0;
}

const [command, ...args] = process.argv.slice(2);
if (command === "record" && args.length === 3) {
  const [output, title, bodyFile] = args as [string, string, string];
  if (isClean(readFileSync(output, "utf8"))) {
    console.log(`${judgedHash(title, readFileSync(bodyFile, "utf8"))} no Crit, Major or Minor`);
  } else {
    process.exitCode = 1;
  }
} else if (command === "relay" && args.length === 2) {
  const [pr, sha] = args as [string, string];
  const repo = process.env.REPO ?? "";
  const pull = JSON.parse(api(`repos/${repo}/pulls/${pr}`)) as RelayInput["pull"] & {
    base: { ref: string };
  };
  const main = JSON.parse(api(`repos/${repo}/commits/${pull.base.ref}`)) as { sha: string };
  const objection = relayObjection({
    pull,
    main: main.sha,
    statuses: list<Status>(`repos/${repo}/commits/${sha}/statuses`),
    owner: repo.split("/")[0] ?? "",
    needsHuman: needsHuman(pr, repo),
  });
  console.log(objection === null ? "judged locally" : `to be judged here: ${objection}`);
  process.exitCode = objection === null ? 0 : 1;
} else {
  throw new Error("usage: local-review.ts record OUTPUT TITLE BODY_FILE | relay PR SHA");
}
