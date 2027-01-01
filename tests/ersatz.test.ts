import { describe, expect, it } from "vitest";
import { emit, emitIr, isEngineOnlyScript } from "../src/index.js";
import { onPlaceholderRequest } from "../src/addons/placeholders/index.js";
import { ersatzScript } from "../examples/ersatz.js";
import { welcomeScript } from "../examples/welcome.js";

describe("Ersatz builtin slice (phase 10, engine-only)", () => {
  it("ersatz example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(ersatzScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR carries the extension nodes of its addon and the served prefixes", () => {
    type Node = { kind: string; id?: string; args?: Record<string, unknown> };
    const ir = JSON.parse(emitIr(ersatzScript)) as {
      extensions?: unknown;
      body: (Node & { body: (Node & { cond: Node; then: Node[]; else: Node[] })[] })[];
    };
    expect(ir.extensions).toEqual({ "skript-ts-placeholders": "1.0.0" });
    expect(ir.body.map((t) => `${t.kind}:${t.id ?? ""}`)).toEqual([
      "extEvent:skript-ts-placeholders:placeholderRequest",
      "extEvent:skript-ts-placeholders:placeholderRequest",
      "command:",
    ]);
    expect(ir.body[0]?.args).toEqual({ prefixes: ["skriptts"] });
    expect(ir.body[1]?.args).toEqual({ prefixes: ["skripttswho"] });
    // Phase 11: the first handler branches on the identifier with
    // the core equals condition; both branches set the result.
    const branch = ir.body[0]?.body[0];
    expect(ir.body[0]?.body.map((s) => s.kind)).toEqual(["if"]);
    expect(branch?.cond.kind).toBe("equals");
    const setResult = "extStmt:skript-ts-placeholders:setPlaceholderResult";
    expect(branch?.then.map((s) => `${s.kind}:${s.id ?? ""}`)).toEqual([setResult]);
    expect(branch?.else.map((s) => `${s.kind}:${s.id ?? ""}`)).toEqual([setResult]);
    expect(ir.body[1]?.body.map((s) => `${s.kind}:${s.id ?? ""}`)).toEqual([setResult]);
    expect(JSON.stringify(ir.body[2])).toContain('"id":"skript-ts-placeholders:placeholderValue"');
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(ersatzScript)).toThrow(/engine-only/);
  });

  it("placeholder prefixes must be non-empty", () => {
    expect(() => onPlaceholderRequest("", [])).toThrow(RangeError);
    expect(() => onPlaceholderRequest("   ", [])).toThrow(RangeError);
    expect(() => onPlaceholderRequest([], [])).toThrow(RangeError);
    expect(() => onPlaceholderRequest(["ok", ""], [])).toThrow(RangeError);
  });
});
