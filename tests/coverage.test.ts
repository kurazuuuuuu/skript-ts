import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { evidenceFound } from "../tools/coverage/build-data.js";
import type { CoverageData } from "../tools/coverage/build-data.js";
import {
  countsOf,
  renderCoverageDoc,
  renderReadmeSection,
  sectionOf,
} from "../tools/coverage/generate.js";

const data = JSON.parse(
  readFileSync(new URL("../docs/coverage/skript-2.17.1.json", import.meta.url), "utf8"),
) as CoverageData;

const suitePath = (suite: string) =>
  new URL(`../examples/behavior/${suite}.behavior.ts`, import.meta.url);

describe("coverage data", () => {
  it("targets Skript 2.17.1 on Paper 1.21.11 with a counting date", () => {
    expect(data.skriptVersion).toBe("2.17.1");
    expect(data.paperVersion).toBe("1.21.11");
    expect(data.countedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.entries.length).toBeGreaterThan(0);
  });

  it("stores identifiers and judgements only (no copied Skript text fields)", () => {
    const allowed = new Set([
      "id",
      "category",
      "class",
      "registration",
      "patterns",
      "status",
      "builder",
      "suites",
      "evidence",
      "note",
    ]);
    for (const entry of data.entries) {
      expect(
        Object.keys(entry).every((key) => allowed.has(key)),
        entry.class,
      ).toBe(true);
      expect(["verified", "executed", "emitted", "partial", "missing"]).toContain(entry.status);
    }
  });

  // The evidence snippet itself is checked only when the data is
  // rebuilt (tools/coverage/build-data.ts, from a manual extraction):
  // a suite's wording changing must not fail this test for unrelated
  // work. Here the reference only has to name a real suite (issue #293).
  // A snippet that no longer matches is warned about instead, so the
  // staleness is visible in CI logs without blocking the change.
  it("every verified entry names a real suite in its evidence", () => {
    const stale: string[] = [];
    for (const entry of data.entries) {
      if (entry.status !== "verified") continue;
      const match = /^([\w-]+)\.behavior\.ts:`(.*)`$/s.exec(entry.evidence ?? "");
      expect(match, entry.class).not.toBeNull();
      const suite = (match as unknown as [string, string, string])[1] as string;
      expect(entry.suites, entry.class).toContain(suite);
      expect(existsSync(suitePath(suite)), `${entry.class} -> ${suite}`).toBe(true);
      if (!evidenceFound(entry.evidence as string, readFileSync(suitePath(suite), "utf8"))) {
        stale.push(`${entry.class} (${suite})`);
      }
    }
    if (stale.length > 0) {
      // A GitHub Actions warning annotation, so the staleness shows up
      // in the run summary instead of drowning in the log.
      console.warn(
        `::warning title=Stale coverage evidence::${stale.length} evidence snippet(s) no longer match an asserting line in their suite; ` +
          `re-run tools/coverage/extract.sh and regenerate when convenient: ${stale.join(", ")}`,
      );
    }
  });

  it("judgements match the generated data (no hand-edited drift)", () => {
    const judgements = JSON.parse(
      readFileSync(new URL("../tools/coverage/judgements.json", import.meta.url), "utf8"),
    ) as Record<string, { status?: string; builder?: string; evidence?: string }>;
    for (const [key, judgement] of Object.entries(judgements)) {
      let entry = data.entries.find(
        (candidate) => candidate.category === "functions" && candidate.id === key,
      );
      if (entry === undefined && key.includes("#")) {
        const [cls, raw] = key.split("#") as [string, string];
        const registration = raw.replace(/^\*/, "").replaceAll("_", "-");
        entry = data.entries.find(
          (candidate) => candidate.class === cls && candidate.registration === registration,
        );
      }
      if (entry === undefined) {
        const matches = data.entries.filter((candidate) => candidate.class === key);
        expect(matches.length, key).toBe(1);
        entry = matches[0];
      }
      expect(entry, key).toBeDefined();
      if (judgement.status !== undefined) expect(entry?.status, key).toBe(judgement.status);
      if (judgement.evidence !== undefined) expect(entry?.evidence, key).toBe(judgement.evidence);
      if (judgement.builder !== undefined) expect(entry?.builder, key).toBe(judgement.builder);
    }
    expect(data.entries.filter((entry) => entry.status === "verified").length).toBe(
      Object.values(judgements).filter((judgement) => judgement.status === "verified").length,
    );
  });

  it("executed and verified entries name real behavior suites", () => {
    for (const entry of data.entries) {
      if (entry.status !== "executed" && entry.status !== "verified") continue;
      expect(entry.suites?.length, entry.class).toBeGreaterThan(0);
      for (const suite of entry.suites ?? []) {
        expect(existsSync(suitePath(suite)), `${entry.class} -> ${suite}`).toBe(true);
      }
    }
  });

  it("counts in the documents match the data", () => {
    const total = countsOf(data);
    expect(total.total).toBe(data.entries.length);
    expect(total.verified + total.executed + total.emitted + total.partial + total.missing).toBe(
      total.total,
    );
  });
});

describe("evidence matching (synthetic suites)", () => {
  const ev = (snippet: string) => `x.behavior.ts:\`${snippet}\``;

  it("accepts a snippet on an asserting line", () => {
    const suite = `await bot.waitForMessage("hello");`;
    expect(evidenceFound(ev(`await bot.waitForMessage("hello");`), suite)).toBe(true);
  });

  it("accepts a local helper only when its definition throws", () => {
    const asserting = [
      "const say = async (mark: number, expected: string) => {",
      '  if (!heard) throw new Error("no");',
      "};",
      'await say(mark, "protected thing");',
    ].join("\n");
    expect(evidenceFound(ev(`await say(mark, "protected thing");`), asserting)).toBe(true);
    const inputOnly = [
      "const say = async (text: string) => { await bot.chat(text); };",
      'await say(mark, "protected thing");',
    ].join("\n");
    expect(evidenceFound(ev(`await say(mark, "protected thing");`), inputOnly)).toBe(false);
    // A one-line input helper followed by an unrelated throw in the
    // next block is still only an input helper.
    const oneLineInput = [
      "const tp = (place: string) => bot.chat(place);",
      'try { throw new Error("later"); } catch { }',
      'await tp("somewhere");',
    ].join("\n");
    expect(evidenceFound(ev(`await tp("somewhere");`), oneLineInput)).toBe(false);
    // A one-line block-bodied helper that throws does assert.
    const oneLineAsserting = [
      'const say = async (m: number) => { if (!heard) throw new Error("no"); };',
      'await say(mark, "protected thing");',
    ].join("\n");
    expect(evidenceFound(ev(`await say(mark, "protected thing");`), oneLineAsserting)).toBe(true);
    // An apostrophe in a comment inside the definition must not hide
    // its closing brace (and let a later unrelated throw vouch for it).
    const commentedInput = [
      "const tp = (place: string) => {",
      "  // don't throw this away",
      "  bot.chat(place);",
      "};",
      'try { throw new Error("later"); } catch { }',
      'await tp("somewhere");',
    ].join("\n");
    expect(evidenceFound(ev(`await tp("somewhere");`), commentedInput)).toBe(false);
    const commentedAsserting = [
      "const say = async (m: number) => {",
      "  // don't skip this check",
      '  if (!heard) throw new Error("no");',
      "};",
      'await say(mark, "protected thing");',
    ].join("\n");
    expect(evidenceFound(ev(`await say(mark, "protected thing");`), commentedAsserting)).toBe(true);
  });

  it("accepts a quoted table entry only when the table is asserted on", () => {
    const asserted = [
      "const EXPECTED = [",
      '  "first line",',
      '  "second line",',
      "];",
      "for (const line of EXPECTED) {",
      "  await bot.waitNew(bot, mark, line);",
      "}",
    ].join("\n");
    expect(evidenceFound(ev(`"first line"`), asserted)).toBe(true);
    const inputs = [
      "const COMMANDS = [",
      '  "give WatchBot stone",',
      "];",
      "await bot.chat(COMMANDS[0]);",
    ].join("\n");
    expect(evidenceFound(ev(`"give WatchBot stone"`), inputs)).toBe(false);
    // An assertion right before the declaration is not a use of it.
    const preceded = [
      'await bot.waitForMessage("ready");',
      "const COMMANDS = [",
      '  "give WatchBot stone",',
      "];",
      "await bot.chat(COMMANDS[0]);",
    ].join("\n");
    expect(evidenceFound(ev(`"give WatchBot stone"`), preceded)).toBe(false);
  });

  it("does not borrow an assertion across a block boundary", () => {
    const suite = [
      "if (ready) {",
      '  await bot.waitForMessage("earlier");',
      "}",
      'const line = "target snippet";',
      "await bot.chat(line);",
    ].join("\n");
    expect(evidenceFound(ev(`target snippet`), suite)).toBe(false);
  });
});

describe("generated coverage documents", () => {
  it("docs/coverage.md and docs/coverage.ja.md match the data", () => {
    expect(readFileSync(new URL("../docs/coverage.md", import.meta.url), "utf8")).toBe(
      renderCoverageDoc(data, "en"),
    );
    expect(readFileSync(new URL("../docs/coverage.ja.md", import.meta.url), "utf8")).toBe(
      renderCoverageDoc(data, "ja"),
    );
  });

  it("README coverage sections match the data", () => {
    const en = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    const ja = readFileSync(new URL("../README.ja.md", import.meta.url), "utf8");
    expect(sectionOf(en)).toBe(renderReadmeSection(data, "en"));
    expect(sectionOf(ja)).toBe(renderReadmeSection(data, "ja"));
  });
});
