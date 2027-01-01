import { describe, expect, it } from "vitest";
import { command, emit, loadChunk, location, script } from "../src/index.js";

// What it loads, and for how long, is checked on the server (examples/behavior/loadchunk.behavior.ts).
describe("loadChunk (engine-only)", () => {
  const at = location(0, 64, 0);

  it("loads one chunk and keeps it for ten seconds unless told otherwise", () => {
    expect(loadChunk(at)).toMatchObject({ location: at, radius: 0, keepSeconds: 10 });
    expect(loadChunk(at, { radius: 2, keepSeconds: 0.5 })).toMatchObject({
      radius: 2,
      keepSeconds: 0.5,
    });
  });

  it("the .sk emitter refuses it", () => {
    expect(() => emit(script(command("x", null, [loadChunk(at)])))).toThrow(/engine-only/);
  });

  it("rejects options that cannot work", () => {
    for (const radius of [-1, 0.5, 9, Number.NaN]) {
      expect(() => loadChunk(at, { radius })).toThrow(RangeError);
    }
    for (const keepSeconds of [0, -1, 3601, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => loadChunk(at, { keepSeconds })).toThrow(RangeError);
    }
  });
});
