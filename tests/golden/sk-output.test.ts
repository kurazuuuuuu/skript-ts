import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import "../../src/index.js";
import { extensionsWithSk } from "../../src/extension.js";
import * as features from "../../src/features/emitters.js";
import { fixture } from "./fixture.js";

// What can be written to a .sk file is fixed: new features are for the
// engine only (AGENTS.md).
describe("the constructs with a .sk form", () => {
  it("are those of sk-output.json", async () => {
    for (const addon of readdirSync(new URL("../../src/addons/", import.meta.url))) {
      await import(`../../src/addons/${addon}/index.ts`);
    }
    const { extensions: _defineTheirOwn, ...core } = features;
    const forms = new Set(extensionsWithSk().map((id) => `builtin ${id}`));
    for (const feature of Object.values(core)) {
      for (const [section, table] of Object.entries(feature)) {
        for (const [kind, emitter] of Object.entries(table)) {
          if (emitter !== "engine-only") forms.add(`${section} ${kind}`);
        }
      }
    }
    const list = JSON.parse(fixture("sk-output.json")) as Record<string, string[]>;
    const known = new Set(
      Object.entries(list).flatMap(([section, kinds]) => kinds.map((kind) => `${section} ${kind}`)),
    );
    expect(
      [...forms].filter((form) => !known.has(form)),
      `These constructs are new in the .sk output, but new features are engine-only. Give them
"engine-only" in the emit.ts of their feature (a builtin: no sk function), and test their IR
instead of .sk text. Only if the owner has agreed to a .sk form, add them to
tests/fixtures/sk-output.json and quote the owner in the pull request`,
    ).toEqual([]);
    expect(
      [...known].filter((form) => !forms.has(form)),
      `These constructs have lost their .sk form, which breaks scripts that run under Skript. Restore
it. Only if the owner has agreed, remove them from tests/fixtures/sk-output.json and quote the
owner in the pull request`,
    ).toEqual([]);
  });
});
