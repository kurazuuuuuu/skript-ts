import { describe, expect, it } from "vitest";
import {
  broadcast,
  emit,
  isEngineOnlyScript,
  onSmelt,
  onMove,
  script,
  str,
} from "../../src/index.js";
import { smeltScript } from "../../examples/smelt.js";
import { moveScript } from "../../examples/move.js";
import { fixture } from "./fixture.js";

describe("whole sample programs (golden fixtures)", () => {
  it("smelt", () => {
    expect(emit(smeltScript)).toBe(fixture("smelt.sk"));
  });
});

describe("more events (feedback D)", () => {
  const body = [broadcast(str("x"))];
  it("smelt and move are core language, not engine-only", () => {
    expect(isEngineOnlyScript(smeltScript)).toBe(false);
    expect(isEngineOnlyScript(moveScript)).toBe(false);
    expect(emit(script(onSmelt(body)))).toBe('on smelt:\n    broadcast "x"\n');
    expect(emit(script(onSmelt(body, { item: ["raw iron", "raw gold"] })))).toBe(
      'on smelt of raw iron or raw gold:\n    broadcast "x"\n',
    );
    expect(emit(script(onMove(body)))).toBe('on player move:\n    broadcast "x"\n');
  });
});
