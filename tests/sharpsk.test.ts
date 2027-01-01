import { describe, expect, it } from "vitest";
import { emit, emitIr, isEngineOnlyScript } from "../src/index.js";
import { timerCreate } from "../src/addons/timers/index.js";
import { sharpskScript } from "../examples/sharpsk.js";
import { welcomeScript } from "../examples/welcome.js";

describe("SharpSK builtin slice (phase 7, engine-only)", () => {
  it("sharpsk example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(sharpskScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR carries the timers as builtin extension nodes (namespace skript-ts)", () => {
    const ir = JSON.parse(emitIr(sharpskScript)) as {
      body: { kind: string; id?: string; body: { kind: string; id?: string }[] }[];
      extensions?: unknown;
    };
    const kinds = ir.body.map((t) => (t.kind === "extEvent" ? `extEvent:${t.id ?? ""}` : t.kind));
    expect(kinds).toEqual([
      "command",
      "extEvent:skript-ts:timerTick",
      "extEvent:skript-ts:timerComplete",
      "command",
      "command",
      "command",
      "command",
    ]);
    expect(ir.body[0]?.body.map((s) => s.id ?? s.kind)).toEqual(["skript-ts:timerCreate", "send"]);
    expect(ir.body[1]?.body.map((s) => s.kind)).toEqual(["broadcast"]);
    expect(ir.body[6]?.body.map((s) => s.kind)).toEqual(["if"]);
    // Builtins ship with the engine: no extensions record.
    expect(ir.extensions).toBeUndefined();
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(sharpskScript)).toThrow(/engine-only/);
  });

  it("timer ids must be non-empty", () => {
    expect(() => timerCreate("", { kind: "number", value: 3 })).toThrow(RangeError);
    expect(() => timerCreate("   ", { kind: "number", value: 3 })).toThrow(RangeError);
  });
});
