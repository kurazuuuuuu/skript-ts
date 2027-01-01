import { describe, expect, it } from "vitest";
import { capabilitiesOf, emit, emitIr, isEngineOnlyScript, str } from "../src/index.js";
import { wsConnect } from "../src/addons/websockets/index.js";
import { mundoskScript } from "../examples/mundosk.js";
import { welcomeScript } from "../examples/welcome.js";

describe("MundoSK builtin slice (phase 6, engine-only)", () => {
  it("mundosk example is detected as engine-only, the v0 examples are not", () => {
    expect(isEngineOnlyScript(mundoskScript)).toBe(true);
    expect(isEngineOnlyScript(welcomeScript)).toBe(false);
  });

  it("the IR carries MundoSK as extension nodes of its addon", () => {
    const ir = JSON.parse(emitIr(mundoskScript)) as {
      body: { kind: string; id?: string; body: { kind: string; id?: string }[] }[];
      extensions?: unknown;
    };
    const kinds = ir.body.map((t) => (t.kind === "extEvent" ? `extEvent:${t.id ?? ""}` : t.kind));
    expect(kinds).toEqual([
      "command",
      "extEvent:skript-ts-websockets:wsOpen",
      "extEvent:skript-ts-websockets:wsMessage",
      "command",
      "extEvent:skript-ts-websockets:wsClose",
      "command",
    ]);
    expect(ir.body[0]?.body.map((s) => s.id ?? s.kind)).toEqual(["skript-ts-websockets:wsConnect"]);
    expect(ir.body[1]?.body.map((s) => s.id ?? s.kind)).toEqual(["skript-ts-websockets:wsSend"]);
    expect(ir.body[5]?.body.map((s) => s.id ?? s.kind)).toEqual([
      "skript-ts:setBorderSize",
      "send",
    ]);
    expect(ir.extensions).toEqual({ "skript-ts-websockets": "1.0.0" });
  });

  it("the .sk emitter refuses engine-only constructs instead of guessing", () => {
    expect(() => emit(mundoskScript)).toThrow(/engine-only/);
  });

  it("the capability manifest still lists the websocket target", () => {
    expect(capabilitiesOf(mundoskScript).websocket.length).toBeGreaterThan(0);
  });

  it("websocket ids must be non-empty", () => {
    expect(() => wsConnect("", str("ws://127.0.0.1:1"))).toThrow(RangeError);
    expect(() => wsConnect("   ", str("ws://127.0.0.1:1"))).toThrow(RangeError);
  });
});
