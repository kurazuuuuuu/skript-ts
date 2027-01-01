import { describe, expect, it } from "vitest";
import { emit } from "../../src/index.js";
import { leavesDecayScript } from "../../examples/leavesdecay.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("leavesdecay", () => {
    expect(emit(leavesDecayScript)).toBe(fixture("leavesdecay.sk"));
  });
});
