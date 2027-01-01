import { describe, expect, it } from "vitest";
import { setupCliEntryFixture } from "./fixture.js";

const fx = setupCliEntryFixture();

describe("verify --engine (the engine logs a failure)", () => {
  it.each([
    ["skript-ts reload", "skript-ts: AudioFeature.programEnds failed", ["Load check"]],
    ["stop", "skript-ts: could not save variables to x: full", ["Stop"]],
  ])(
    "at %s",
    (command, text, stages) => {
      const { status, failed, output } = fx.verifyEngineFailure(command, text);
      expect(failed, output).toEqual(stages);
      expect(status).toBe(stages.length > 0 ? 1 : 0);
      if (text !== "") expect(output).toContain(text.replace("skript-ts: ", ""));
    },
    120_000,
  );
});
