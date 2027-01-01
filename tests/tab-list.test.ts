import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  emitIr,
  fmt,
  isEngineOnlyScript,
  localVar,
  num,
  player,
  resetTabName,
  script,
  setTabList,
  setTabName,
  setTabOrder,
} from "../src/index.js";
import { tabListScript } from "../examples/tablist.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

// What these do is checked on the server (examples/behavior/tablist.behavior.ts).
describe("the Tab player list (engine-only)", () => {
  it("sets header and footer, each on its own when the other is left out", () => {
    expect(setTabList(player(), { header: "top", footer: "bottom" })).toMatchObject({
      kind: "setTabList",
      target: { kind: "player" },
      header: { kind: "string", value: "top" },
      footer: { kind: "string", value: "bottom" },
    });
    expect(setTabList(player(), { footer: fmt("below ", num(2)) })).toMatchObject({
      kind: "setTabList",
      footer: { kind: "format", parts: ["below ", { kind: "number", value: 2 }] },
    });
    expect(setTabList(player(), { header: "top" })).not.toHaveProperty("footer");
    expect(setTabList(player(), {})).toMatchObject({ kind: "setTabList" });
  });

  it("sets and resets the list name, and sets the order", () => {
    expect(setTabName(player(), fmt("[VIP] ", player()))).toMatchObject({
      kind: "setTabName",
      name: { kind: "format", parts: ["[VIP] ", { kind: "player" }] },
    });
    expect(resetTabName(player())).toMatchObject({ kind: "resetTabName" });
    expect(setTabOrder(player(), 42)).toMatchObject({
      kind: "setTabOrder",
      order: { kind: "number", value: 42 },
    });
    expect(setTabOrder(player(), localVar("n"))).toMatchObject({
      order: { kind: "localVariable", name: "n" },
    });
  });

  it("the tablist example is engine-only, with the IR as its golden", () => {
    expect(isEngineOnlyScript(tabListScript)).toBe(true);
    expect(JSON.parse(emitIr(tabListScript))).toEqual(JSON.parse(fixture("tablist.ir.json")));
  });

  it("the .sk emitter refuses every statement", () => {
    for (const stmt of [
      setTabList(player(), { header: "top" }),
      setTabName(player(), "x"),
      resetTabName(player()),
      setTabOrder(player(), 1),
    ]) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
  });
});
