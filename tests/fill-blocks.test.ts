import { describe, expect, it } from "vitest";
import {
  command,
  emit,
  fillBlocks,
  item,
  lastFillCount,
  location,
  player,
  script,
  send,
} from "../src/index.js";

// What a fill does is checked on the server (examples/behavior/fillblocks.behavior.ts).
describe("filling boxes (engine-only)", () => {
  const a = location(0, 64, 0);
  const b = location(7, 70, 7);

  it("updates the blocks around it unless told otherwise, like setBlockAt", () => {
    expect(fillBlocks(a, b, item("stone"))).toMatchObject({
      kind: "fillBlocks",
      from: a,
      to: b,
      item: { kind: "item", name: "stone" },
      physics: true,
    });
    expect(fillBlocks(a, b, item("air"), { physics: false })).toMatchObject({ physics: false });
  });

  it("the .sk emitter refuses the statement and the count", () => {
    for (const stmt of [fillBlocks(a, b, item("stone")), send(player(), lastFillCount())]) {
      expect(() => emit(script(command("x", null, [stmt])))).toThrow(/engine-only/);
    }
  });
});
