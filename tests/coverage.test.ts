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

  it("every verified entry names a real suite and an asserting snippet in it", () => {
    for (const entry of data.entries) {
      if (entry.status !== "verified") continue;
      const match = /^([\w-]+)\.behavior\.ts:`(.*)`$/s.exec(entry.evidence ?? "");
      expect(match, entry.class).not.toBeNull();
      const suite = (match as unknown as [string, string, string])[1] as string;
      expect(entry.suites, entry.class).toContain(suite);
      expect(existsSync(suitePath(suite)), `${entry.class} -> ${suite}`).toBe(true);
      expect(
        evidenceFound(entry.evidence as string, readFileSync(suitePath(suite), "utf8")),
        `${entry.class} evidence ${entry.evidence} is not an asserting snippet in ${suite} (if the suite changed, re-run tools/coverage/extract.sh and regenerate)`,
      ).toBe(true);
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
