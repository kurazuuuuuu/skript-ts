// When may an AI review that ran on the owner's machine stand in for the
// one on GitHub? Only when nothing is lost by it. The decisions behind
// local-review.ts, free of I/O (tests/local-review.test.ts).
import { createHash } from "node:crypto";

/**
 * Did `ai-review local` end without a finding that GitHub would post or
 * file as an issue (Crit, Major, Minor)? Its standard output ends with
 * the findings as a JSON array. Throws when there is none.
 */
export function isClean(output: string): boolean {
  const lines = output.trimEnd().split("\n");
  const start = Math.max(lines.lastIndexOf("["), lines.lastIndexOf("[]"));
  if (start < 0) throw new Error("the output has no findings");
  const findings = JSON.parse(lines.slice(start).join("\n")) as { severity?: unknown }[];
  return findings.every((finding) => finding.severity === "nit");
}

/** A short hash of the title and body a review judged. */
export function judgedHash(title: string, body: string): string {
  // GitHub's editor saves CRLF line ends.
  const text = [title, body].map((part) => part.replaceAll("\r\n", "\n").trim());
  return createHash("sha256").update(JSON.stringify(text)).digest("hex").slice(0, 16);
}

export interface Status {
  context: string;
  state: string;
  description: string | null;
  creator: { login: string } | null;
}

export interface RelayInput {
  pull: { title: string; body: string | null; labels: { name: string }[] };
  /** The commit statuses of the head, newest first. */
  statuses: Status[];
  owner: string;
  /** The commit main is at. */
  main: string;
  /** Changes a path that waits for a human, or that cannot be told. */
  needsHuman: boolean;
}

/** Why the review has to run on GitHub, or null when the local one will do. */
export function relayObjection({
  pull,
  statuses,
  owner,
  main,
  needsHuman,
}: RelayInput): string | null {
  const local = statuses.find(
    (status) => status.context === "local/ai-review" && status.creator?.login === owner,
  );
  if (local?.state !== "success") return "no local review by the owner";
  // "base <main> <hash> ...", see gate.sh and local-review.ts.
  const [, base, hash] = local.description?.split(" ") ?? [];
  if (base !== main) return "main has moved since the local review";
  if (hash !== judgedHash(pull.title, pull.body ?? "")) {
    return "the local review judged another title or body";
  }
  if (needsHuman) return "a human has to look";
  if (statuses.some((s) => s.context === "ai-review" && /^(failure|error)$/.test(s.state))) {
    return "ai-review already failed on this commit";
  }
  // A review on GitHub left comments and labels that need an update, or
  // someone asked for a hold.
  const label = pull.labels.find(({ name }) =>
    /^(ai-review:.*|needs-human-review|no-auto-merge)$/.test(name),
  );
  return label === undefined ? null : `labelled ${label.name}`;
}
