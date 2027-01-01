import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  blockDataOf,
  command,
  emit,
  emitIr,
  equals,
  ifElse,
  isEngineOnlyScript,
  item,
  location,
  player,
  script,
  send,
  setBlockAt,
  setBlockData,
  world,
} from "../src/index.js";
import { blockStateScript } from "../examples/blockstate.js";
import { evaluate } from "../src/preview/evaluate.js";

function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), "utf8");
}

// What these do is checked on the server (examples/behavior/blockstate.behavior.ts).
describe("block states as text (engine-only)", () => {
  const at = location(1, 64, 2);

  it("reads and writes a block-data text, with updates unless told otherwise", () => {
    expect(blockDataOf(at)).toMatchObject({ kind: "blockDataOf", location: at });
    expect(setBlockData(at, "minecraft:oak_log[axis=x]")).toMatchObject({
      kind: "setBlockData",
      location: at,
      data: { kind: "string", value: "minecraft:oak_log[axis=x]" },
      physics: true,
    });
    expect(setBlockData(at, blockDataOf(at), { physics: false })).toMatchObject({
      data: { kind: "blockDataOf", location: at },
      physics: false,
    });
  });

  it("the blockstate example is engine-only, with the IR as its golden", () => {
    expect(isEngineOnlyScript(blockStateScript)).toBe(true);
    expect(JSON.parse(emitIr(blockStateScript))).toEqual(JSON.parse(fixture("blockstate.ir.json")));
  });

  it("the .sk emitter refuses the read and the write", () => {
    for (const stmt of [
      send(player(), blockDataOf(at)),
      setBlockData(at, "minecraft:stone"),
      setBlockData(location(1, 64, 2, world("nowhere")), blockDataOf(at)),
    ]) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
  });

  it("the preview does not draw a written state, and does not guess a read one", () => {
    const written = evaluate([
      {
        name: "test.ts",
        script: script(command("x", null, [setBlockData(at, "minecraft:oak_log[axis=x]")])),
      },
    ]);
    expect(written.skipped).toMatchObject([{ what: "setBlockData" }]);

    const read = evaluate([
      {
        name: "test.ts",
        script: script(
          command("x", null, [
            ifElse(equals(blockDataOf(at), "minecraft:stone"), [setBlockAt(at, item("stone"))]),
          ]),
        ),
      },
    ]);
    expect(read.notes).toMatchObject([
      { what: "condition", why: expect.stringContaining("blockDataOf") },
    ]);
  });
});
