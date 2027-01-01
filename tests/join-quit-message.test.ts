import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  emitIr,
  fmt,
  isEngineOnlyScript,
  player,
  script,
  setJoinMessage,
  setQuitMessage,
} from "../src/index.js";
import { joinQuitScript } from "../examples/joinquit.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

// What these do is checked on the server (examples/behavior/joinquit.behavior.ts).
describe("the join and quit lines (engine-only)", () => {
  it("has the text, and none for null", () => {
    expect(setJoinMessage(fmt("+ ", player()))).toMatchObject({
      kind: "setJoinMessage",
      text: { kind: "format" },
    });
    expect(setQuitMessage("bye")).toMatchObject({
      kind: "setQuitMessage",
      text: { kind: "string", value: "bye" },
    });
    expect(setJoinMessage(null)).not.toHaveProperty("text");
    expect(setQuitMessage(null)).not.toHaveProperty("text");
  });

  it("the joinquit example is engine-only, with the IR as its golden", () => {
    expect(isEngineOnlyScript(joinQuitScript)).toBe(true);
    expect(JSON.parse(emitIr(joinQuitScript))).toEqual(JSON.parse(fixture("joinquit.ir.json")));
  });

  it("the .sk emitter refuses both statements", () => {
    for (const stmt of [setJoinMessage("x"), setQuitMessage(null)]) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
  });
});
