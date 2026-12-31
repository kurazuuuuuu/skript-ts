import { describe, expect, it } from "vitest";
import {
  isClean,
  judgedHash,
  relayObjection,
  type RelayInput,
  type Status,
} from "../.github/scripts/local-review-rules.js";

describe("isClean", () => {
  const output = (...severities: string[]): string =>
    `### コード\n[\nnot the findings\n${JSON.stringify(
      severities.map((severity) => ({ severity, title: "[]", tags: ["x"] })),
      null,
      2,
    )}\n`;

  it("accepts nothing and nits", () => {
    expect(isClean(output())).toBe(true);
    expect(isClean(output("nit", "nit"))).toBe(true);
  });

  it("rejects everything GitHub would post or file", () => {
    for (const severity of ["crit", "major", "minor", "unknown"]) {
      expect(isClean(output("nit", severity)), severity).toBe(false);
    }
  });

  it("does not take missing or broken output for a pass", () => {
    expect(() => isClean("")).toThrow();
    expect(() => isClean("[\n  {")).toThrow();
  });
});

describe("judgedHash", () => {
  it("sees through line ends and outer white space only", () => {
    expect(judgedHash("t", "a\nb\n")).toBe(judgedHash("t ", "a\r\nb"));
    expect(judgedHash("t", "a\nb")).not.toBe(judgedHash("t", "a b"));
    expect(judgedHash("t", "a")).not.toBe(judgedHash("u", "a"));
    expect(judgedHash("ta", "")).not.toBe(judgedHash("t", "a"));
  });
});

describe("relayObjection", () => {
  const pull = { title: "fix(cli): 直す", body: "## 概要\r\n", labels: [{ name: "bug" }] };
  const local: Status = {
    context: "local/ai-review",
    state: "success",
    description: `base abc ${judgedHash(pull.title, "## 概要")} no Crit, Major or Minor`,
    creator: { login: "owner" },
  };
  const judge = (change: Partial<RelayInput>): string | null =>
    relayObjection({
      pull,
      statuses: [local],
      owner: "owner",
      main: "abc",
      needsHuman: false,
      ...change,
    });
  const github = (state: string): Status => ({
    context: "ai-review",
    state,
    description: null,
    creator: { login: "github-actions[bot]" },
  });

  it("relays a clean review of the same title and body", () => {
    expect(judge({})).toBeNull();
    expect(judge({ statuses: [github("pending"), local] })).toBeNull();
  });

  it("needs a success of the owner", () => {
    expect(judge({ statuses: [] })).toMatch(/no local review/);
    expect(judge({ statuses: [{ ...local, creator: { login: "other" } }] })).toMatch(/no local/);
    expect(judge({ statuses: [{ ...local, state: "failure" }, local] })).toMatch(/no local/);
  });

  it("needs the title and body that were judged", () => {
    expect(judge({ pull: { ...pull, title: "other" } })).toMatch(/another title or body/);
    expect(judge({ pull: { ...pull, body: null } })).toMatch(/another title or body/);
    expect(judge({ statuses: [{ ...local, description: "base abc no Crit" }] })).toMatch(
      /another title/,
    );
  });

  it("needs the main it was judged on", () => {
    expect(judge({ main: "def" })).toMatch(/main has moved/);
    expect(judge({ statuses: [{ ...local, description: null }] })).toMatch(/main has moved/);
  });

  it("never overrides GitHub or a person", () => {
    expect(judge({ statuses: [local, github("failure")] })).toMatch(/already failed/);
    expect(judge({ needsHuman: true })).toMatch(/human/);
    for (const name of ["no-auto-merge", "needs-human-review", "ai-review:approved"]) {
      expect(judge({ pull: { ...pull, labels: [{ name }] } })).toBe(`labelled ${name}`);
    }
  });
});
