import { describe, expect, it } from "vitest";
import {
  broadcast,
  emit,
  isEngineOnlyScript,
  toIr,
  location,
  num,
  onAreaEnter,
  onAreaLeave,
  defineArea,
  script,
  str,
} from "../../src/index.js";
import { moveScript } from "../../examples/move.js";
import { areasScript } from "../../examples/areas.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("move", () => {
    expect(emit(moveScript)).toBe(fixture("move.sk"));
  });
});

describe("more events (feedback D)", () => {
  const body = [broadcast(str("x"))];
  it("areas are engine-only: no .sk form, IR carries the definition and events", () => {
    expect(isEngineOnlyScript(areasScript)).toBe(true);
    expect(() => emit(areasScript)).toThrow(/engine-only/);
    expect(isEngineOnlyScript(script(onAreaEnter(body)))).toBe(true);
    expect(isEngineOnlyScript(script(onAreaLeave(body)))).toBe(true);
    const ir = toIr(areasScript) as {
      body: { kind?: string; name?: string; event?: string }[];
    };
    expect(ir.body[0]?.kind).toBe("defineArea");
    expect(ir.body[0]?.name).toBe("extzone");
    expect(ir.body[1]?.event).toBe("areaEnter");
    expect(ir.body[2]?.event).toBe("areaLeave");
    expect(() =>
      defineArea("  ", location(num(0), num(0), num(0)), location(num(1), num(1), num(1))),
    ).toThrow(RangeError);
  });
});
