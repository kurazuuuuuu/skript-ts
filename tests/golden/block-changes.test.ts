import { describe, expect, it } from "vitest";
import {
  broadcast,
  brewingResults,
  cancelEvent,
  emit,
  explodedBlocks,
  fmt,
  futureBlock,
  hangingEntity,
  hangingRemover,
  isEngineOnlyScript,
  isSet,
  localList,
  loopIndex,
  loopList,
  loopValue,
  movedBlocks,
  onBlockBurn,
  onBlockFlow,
  onBlockIgnite,
  onBrew,
  onBucketEmpty,
  onBucketFill,
  onEntityChangeBlock,
  onExplode,
  onHangingBreak,
  onPistonExtend,
  onPistonRetract,
  onPressurePlate,
  onTripwire,
  script,
  spareBlock,
  when,
} from "../../src/index.js";
import { blockChangesScript } from "../../examples/blockchanges.js";
import { fixture } from "./fixture.js";

describe("block changes", () => {
  it("event headers", () => {
    const headers = [
      [onBucketFill, "bucket fill"],
      [onBucketEmpty, "bucket empty"],
      [onPistonExtend, "piston extend"],
      [onPistonRetract, "piston retract"],
      [onExplode, "explode"],
      [onBlockFlow, "block flow"],
      [onBlockIgnite, "block ignition"],
      [onBlockBurn, "block burn"],
      [onPressurePlate, "step on pressure plate"],
      [onTripwire, "tripwire"],
      [onEntityChangeBlock, "entity change block"],
      [onBrew, "brewing complete"],
      [onHangingBreak, "break of item frame or glow item frame or painting"],
    ] as const;
    for (const [on, header] of headers) {
      expect(emit(script(on([cancelEvent()])))).toBe(`on ${header}:\n    cancel event\n`);
      expect(emit(script(on([cancelEvent()], { priority: "low" })))).toBe(
        `on ${header} with priority low:\n    cancel event\n`,
      );
    }
  });

  it("values and spareBlock", () => {
    expect(emit(script(onExplode([loopList(explodedBlocks(), [spareBlock(loopValue())])])))).toBe(
      "on explode:\n    loop exploded blocks:\n        remove loop-value from exploded blocks\n",
    );
    expect(emit(script(onExplode([spareBlock(localList("keep"))])))).toBe(
      "on explode:\n    remove {_keep::*} from exploded blocks\n",
    );
    const heads = [
      [movedBlocks(), "moved blocks"],
      [brewingResults(), "brewing results"],
      [futureBlock(), "future event-block"],
      [hangingEntity(), "hanging entity"],
      [hangingRemover(), "hanging remover"],
    ] as const;
    for (const [value, text] of heads) {
      expect(emit(script(onBrew([when(isSet(value), cancelEvent())])))).toContain(
        `if ${text} is set:`,
      );
    }
  });

  it("the lists have no index", () => {
    for (const list of [movedBlocks(), explodedBlocks(), brewingResults()]) {
      expect(() => loopList(list, [broadcast(fmt(loopIndex()))])).toThrow(
        `loopIndex() is not known in a loop over ${list.kind}()`,
      );
    }
  });

  it("the sample program", () => {
    expect(isEngineOnlyScript(blockChangesScript)).toBe(false);
    expect(emit(blockChangesScript)).toBe(fixture("blockchanges.sk"));
  });
});
