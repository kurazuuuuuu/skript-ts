import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { parseConfig } from "./config.ts";

const valid = {
  repo: "o/r",
  project: "p",
  critCategories: ["security"],
  singleUnits: ["src/"],
  nestedUnits: [],
  lockfiles: [],
  referencePrefixes: [],
};

test("リポジトリの config.json を読める", () => {
  const config = parseConfig(readFileSync(new URL("../config.json", import.meta.url), "utf8"));
  expect(config.critCategories).toContain("agreement");
  expect(config.critCategories).toContain("security");
});

test("形の崩れた設定は読み込みで止める", () => {
  expect(parseConfig(JSON.stringify(valid)).repo).toBe("o/r");
  const broken = [
    { ...valid, repo: "r" },
    { ...valid, project: "" },
    { ...valid, critCategories: [] },
    { ...valid, critCategories: ["none"] },
    { ...valid, singleUnits: ["src"] },
    { ...valid, lockfiles: [1] },
  ];
  for (const config of broken) expect(() => parseConfig(JSON.stringify(config))).toThrow();
});
