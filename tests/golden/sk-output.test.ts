import { describe, expect, it } from "vitest";
import "../../src/index.js";
import { builtinsWithSk } from "../../src/extension.js";
import * as features from "../../src/features/emitters.js";
import { fixture } from "./fixture.js";

// What can be written to a .sk file is fixed: new features are for the
// engine only (AGENTS.md). A kind that is missing here has lost its .sk
// form, which breaks scripts that run under Skript. One that is new here
// belongs to a new feature: mark it "engine-only" in its emit.ts.
describe("the constructs with a .sk form", () => {
  it("are those of sk-output.json", () => {
    const { extensions: _defineTheirOwn, ...core } = features;
    const forms: Record<string, string[]> = { builtin: builtinsWithSk() };
    for (const feature of Object.values(core)) {
      for (const [section, table] of Object.entries(feature)) {
        for (const [kind, emitter] of Object.entries(table)) {
          if (emitter !== "engine-only") (forms[section] ??= []).push(kind);
        }
      }
    }
    for (const kinds of Object.values(forms)) kinds.sort();
    expect(forms).toEqual(JSON.parse(fixture("sk-output.json")));
  });
});
