import { describe, expect, it } from "vitest";
import {
  broadcast,
  cancelEvent,
  changeCause,
  changeSource,
  emit,
  emitIr,
  isEngineOnlyScript,
  onBlockChange,
  onCampfireCook,
  onCrafterCraft,
  onJoin,
  script,
  toIr,
  typeOf,
} from "../../src/index.js";
import type { BlockChangeCause, TopLevel } from "../../src/index.js";
import { blockWatchScript } from "../../examples/blockwatch.js";
import { fixture } from "./fixture.js";

describe("block watch", () => {
  const filterOf = (top: TopLevel): unknown =>
    (toIr(script(top)) as { body: { filter?: unknown }[] }).body[0]?.filter;

  it("is engine-only: no .sk form, with an error that says so", () => {
    for (const [top, name] of [
      [onBlockChange([cancelEvent()]), "blockChange"],
      [onCrafterCraft([cancelEvent()]), "crafterCraft"],
      [onCampfireCook([cancelEvent()]), "campfireCook"],
      [onJoin([broadcast(changeCause())]), "changeCause"],
      [onJoin([broadcast(typeOf(changeSource()))]), "changeSource"],
    ] as const) {
      expect(isEngineOnlyScript(script(top))).toBe(true);
      expect(() => emit(script(top))).toThrow(new RegExp(`${name}.* engine-only`));
    }
  });

  it("takes one cause, several or none", () => {
    expect(filterOf(onBlockChange([cancelEvent()]))).toBeUndefined();
    expect(filterOf(onBlockChange([cancelEvent()], { priority: "low" }))).toBeUndefined();
    expect(filterOf(onBlockChange([cancelEvent()], { cause: "fire" }))).toEqual({
      causes: ["fire"],
    });
    expect(filterOf(onBlockChange([cancelEvent()], { cause: ["fire", "flow"] }))).toEqual({
      causes: ["fire", "flow"],
    });
    expect(() => onBlockChange([cancelEvent()], { cause: [] })).toThrow(RangeError);
    expect(() => onBlockChange([cancelEvent()], { cause: "wind" as BlockChangeCause })).toThrow(
      /unknown cause "wind"/,
    );
  });

  it("the sample program", () => {
    expect(isEngineOnlyScript(blockWatchScript)).toBe(true);
    expect(JSON.parse(emitIr(blockWatchScript))).toEqual(JSON.parse(fixture("blockwatch.ir.json")));
  });
});
