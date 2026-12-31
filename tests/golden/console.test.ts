import { describe, expect, it } from "vitest";
import { emit } from "../../src/index.js";
import { consoleCmdScript } from "../../examples/consolecmd.js";
import { consoleHoldScript } from "../../examples/consolehold.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("consolecmd", () => {
    expect(emit(consoleCmdScript)).toBe(fixture("consolecmd.sk"));
  });

  it("consolehold", () => {
    expect(emit(consoleHoldScript)).toBe(fixture("consolehold.sk"));
  });
});
