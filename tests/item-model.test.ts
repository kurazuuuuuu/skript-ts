import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  emitIr,
  giveItem,
  isEngineOnlyScript,
  item,
  localVar,
  player,
  script,
  setItemModel,
  str,
  variable,
  withItemModel,
  withLore,
  withName,
} from "../src/index.js";
import { itemModelScript } from "../examples/itemmodel.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

// What these do is checked on the server (examples/behavior/itemmodel.behavior.ts).
describe("item models (engine-only)", () => {
  it("builds the nodes, and composes with the other item builders", () => {
    const relic = withItemModel(item("book"), str("demo:relic"));
    expect(relic).toMatchObject({
      kind: "itemWithModel",
      base: { kind: "item", name: "book" },
      model: { kind: "string", value: "demo:relic" },
    });
    expect(withLore(withName(relic, str("Relic")), str("old"))).toMatchObject({
      kind: "itemWithLore",
      base: { kind: "itemWithName", base: relic },
    });
    expect(setItemModel(variable("relic"), localVar("model"))).toMatchObject({
      kind: "setItemModel",
      target: { kind: "variable", name: "relic" },
      model: { kind: "localVariable", name: "model" },
    });
  });

  it("the itemmodel example is engine-only, with the IR as its golden", () => {
    expect(isEngineOnlyScript(itemModelScript)).toBe(true);
    expect(JSON.parse(emitIr(itemModelScript))).toEqual(JSON.parse(fixture("itemmodel.ir.json")));
  });

  it("the .sk emitter refuses both, also inside another item builder", () => {
    const relic = withItemModel(item("book"), str("demo:relic"));
    for (const stmt of [
      giveItem(player(), relic),
      giveItem(player(), withName(relic, str("Relic"))),
      setItemModel(variable("relic"), str("demo:relic")),
    ]) {
      const program = script(command("x", null, [stmt]));
      expect(isEngineOnlyScript(program)).toBe(true);
      expect(() => emit(program)).toThrow(/engine-only/);
    }
  });
});
