import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  equals,
  finalDamage,
  ifElse,
  isSprinting,
  onDamage,
  onToggleSprint,
  player,
  removeAttributeModifier,
  script,
  send,
  setAttributeModifier,
  setFinalDamage,
  showExperience,
  showRealExperience,
  sprintStarts,
  totalAttributeOf,
  victim,
} from "../src/index.js";
import type { AttributeOperation, Cond, Expr, Stmt } from "../src/index.js";

// What these do is checked on the server (examples/behavior/vitals.behavior.ts).
describe("health and stamina of your own (engine-only)", () => {
  it("takes plain numbers", () => {
    expect(setFinalDamage(1.5)).toMatchObject({
      kind: "setFinalDamage",
      value: { kind: "number", value: 1.5 },
    });
    expect(showExperience(player(), 0.5, 7)).toMatchObject({
      kind: "showExperience",
      progress: { kind: "number", value: 0.5 },
      level: { kind: "number", value: 7 },
    });
  });

  it("the damage context has the final damage", () => {
    expect(onDamage((ctx) => [setFinalDamage(ctx.finalDamage())])).toMatchObject({
      body: [{ kind: "setFinalDamage", value: finalDamage() }],
    });
  });

  it("a modifier has an attribute, a name for a key and an operation", () => {
    expect(
      setAttributeModifier(player(), "movement speed", "game/dash-2", "add share", 0.3),
    ).toMatchObject({
      kind: "setAttributeModifier",
      attribute: "movement speed",
      name: "game/dash-2",
      operation: "add share",
      amount: { kind: "number", value: 0.3 },
    });
    for (const name of ["", "Dash", "two words", "a:b", "ダッシュ"]) {
      expect(() => setAttributeModifier(player(), "armor", name, "add", 1)).toThrow(
        /modifier name/,
      );
      expect(() => removeAttributeModifier(player(), "armor", name)).toThrow(/modifier name/);
    }
    const wrong = "add_value" as AttributeOperation;
    expect(() => setAttributeModifier(player(), "armor", "a", wrong, 1)).toThrow(/operation/);
    // @ts-expect-error not an attribute
    expect(() => totalAttributeOf(player(), "speed")).toThrow(/attribute name/);
  });

  it("the .sk emitter refuses all of it", () => {
    const say = (value: Expr): Stmt => send(player(), value);
    const test = (cond: Cond): Stmt => ifElse(cond, [send(player(), "yes")]);
    const statements: Stmt[] = [
      say(finalDamage()),
      setFinalDamage(1),
      setAttributeModifier(victim(), "armor", "a", "add", 1),
      removeAttributeModifier(victim(), "armor", "a"),
      say(totalAttributeOf(player(), "armor")),
      test(isSprinting(player())),
      test(sprintStarts()),
      showExperience(player(), 0, 0),
      showRealExperience(player()),
      test(equals(finalDamage(), 1)),
    ];
    for (const stmt of statements) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
    expect(() => emit(script(onToggleSprint([])))).toThrow(/engine/);
  });
});
