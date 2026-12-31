import { describe, expect, it } from "vitest";
import {
  choiceKey,
  command,
  emit,
  emitIr,
  localVar,
  onChoice,
  player,
  script,
  send,
  sendChoices,
} from "../src/index.js";

// What a click does is checked on the server (examples/behavior/choices.behavior.ts).
describe("choices in the chat (engine-only)", () => {
  it("keeps the order of the choices and defaults to 60 seconds", () => {
    expect(sendChoices(player(), "elder", { yes: "&aYes", no: localVar("no") })).toMatchObject({
      kind: "sendChoices",
      id: "elder",
      choices: [
        { key: "yes", label: { kind: "string", value: "&aYes" } },
        { key: "no", label: localVar("no") },
      ],
      seconds: { kind: "number", value: 60 },
    });
    expect(sendChoices(player(), "elder", { yes: "Yes" }, { seconds: 2.5 })).toMatchObject({
      seconds: { kind: "number", value: 2.5 },
    });
  });

  it("onChoice and choiceKey are builtins of the engine", () => {
    const ir = JSON.parse(
      emitIr(script(onChoice("elder", (ctx) => [send(ctx.player(), ctx.choiceKey())]))),
    ) as { body: unknown[]; extensions?: unknown };
    expect(ir.body[0]).toMatchObject({
      kind: "extEvent",
      id: "skript-ts:choice",
      args: { id: "elder" },
      body: [{ kind: "send", message: { kind: "extExpr", id: "skript-ts:choiceKey" } }],
    });
    expect(ir.extensions).toBeUndefined();
  });

  it("the .sk emitter refuses them", () => {
    const ask = sendChoices(player(), "elder", { yes: "Yes" });
    expect(() => emit(script(command("x", null, [ask])))).toThrow(/engine-only/);
    expect(() => emit(script(onChoice("elder", [send(player(), choiceKey())])))).toThrow(
      /engine-only/,
    );
  });

  it("rejects names, times and lists that cannot work", () => {
    for (const name of ["", "Elder", "1st", "a b", "a-b", "a/b"]) {
      expect(() => sendChoices(player(), name, { yes: "Yes" })).toThrow(RangeError);
      expect(() => sendChoices(player(), "elder", { [name]: "Yes" })).toThrow(RangeError);
      expect(() => onChoice(name, [])).toThrow(RangeError);
    }
    expect(() => sendChoices(player(), "elder", {})).toThrow(RangeError);
    for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => sendChoices(player(), "elder", { yes: "Yes" }, { seconds })).toThrow(RangeError);
    }
  });
});
