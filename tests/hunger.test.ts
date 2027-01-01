import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  command,
  eatingFood,
  emit,
  emitIr,
  equals,
  exhaustionOf,
  foodChange,
  ifElse,
  isEngineOnlyScript,
  isGliding,
  isInWater,
  isRiding,
  isSet,
  nutritionOf,
  onExhaust,
  onFoodChange,
  onRegain,
  player,
  regainAmount,
  regainReason,
  script,
  send,
  setExhaustion,
  setRegainAmount,
  toolOf,
} from "../src/index.js";
import type { Cond, Expr, Stmt } from "../src/index.js";
import { hungerScript } from "../examples/hunger.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

// What these do is checked on the server (examples/behavior/hunger.behavior.ts).
describe("regained health, food and exhaustion (engine-only)", () => {
  it("takes plain numbers", () => {
    expect(setRegainAmount(1.5)).toMatchObject({
      kind: "setRegainAmount",
      value: { kind: "number", value: 1.5 },
    });
    expect(setExhaustion(player(), 4)).toMatchObject({
      kind: "setExhaustion",
      value: { kind: "number", value: 4 },
    });
  });

  it("the contexts carry amounts, reasons and the food", () => {
    expect(onRegain((ctx) => [setRegainAmount(ctx.regainAmount())])).toMatchObject({
      body: [{ kind: "setRegainAmount", value: regainAmount() }],
    });
    expect(equals(regainReason(), "satiated")).toMatchObject({ kind: "equals" });
    expect(
      onFoodChange((ctx) => [ifElse(ctx.eatingFood(), [send(player(), ctx.foodChange())])]),
    ).toMatchObject({ body: [{ cond: eatingFood() }] });
    expect(onExhaust([], { reason: "regen" })).toMatchObject({
      event: "exhaust",
      filter: { reasons: ["regen"] },
    });
    expect(onExhaust([], { reason: ["attack", "jump"] })).toMatchObject({
      filter: { reasons: ["attack", "jump"] },
    });
    expect(() => onExhaust([], { reason: "zoomies" as never })).toThrow(/unknown reason/);
    expect(() => onExhaust([], { reason: [] })).toThrow(/at least one/);
  });

  it("the hunger example is engine-only, with the IR as its golden", () => {
    expect(isEngineOnlyScript(hungerScript)).toBe(true);
    expect(JSON.parse(emitIr(hungerScript))).toEqual(JSON.parse(fixture("hunger.ir.json")));
  });

  it("the .sk emitter refuses all of it", () => {
    const say = (value: Expr): Stmt => send(player(), value);
    const test = (cond: Cond): Stmt => ifElse(cond, [send(player(), "yes")]);
    const statements: Stmt[] = [
      say(regainAmount()),
      say(regainReason()),
      say(foodChange()),
      say(exhaustionOf(player())),
      say(nutritionOf(toolOf(player()))),
      setRegainAmount(1),
      setExhaustion(player(), 1),
      test(eatingFood()),
      test(isGliding(player())),
      test(isInWater(player())),
      test(isRiding(player())),
      test(isSet(nutritionOf(toolOf(player())))),
    ];
    for (const stmt of statements) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
    expect(() => emit(script(onRegain([])))).toThrow(/engine/);
    expect(() => emit(script(onFoodChange([])))).toThrow(/engine/);
    expect(() => emit(script(onExhaust([], { reason: "walk" })))).toThrow(/engine/);
  });
});
