import { describe, expect, it } from "vitest";
import {
  emit,
  isEngineOnlyScript,
  localList,
  localVar,
  location,
  onJoin,
  removeInteraction,
  script,
  setInteraction,
  spawnInteraction,
} from "../../src/index.js";
import type { InteractionOptions, Stmt } from "../../src/index.js";
import { interactionsScript } from "../../examples/interactions.js";
import { fixture } from "./fixture.js";

const lines = (...body: Stmt[]): string[] =>
  emit(script(onJoin(body)))
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((line) => line.trim());

describe("interaction entities", () => {
  it("interactions sample", () => {
    expect(emit(interactionsScript)).toBe(fixture("interactions.sk"));
    expect(isEngineOnlyScript(interactionsScript)).toBe(false);
  });

  it("writes only what was given", () => {
    expect(lines(spawnInteraction(location(0, 64, 0)))).toEqual([
      "spawn interaction at location(0, 64, 0)",
    ]);
  });

  it("filters the targets before it touches them", () => {
    const of = "{_skript-ts interactions::*}";
    expect(lines(setInteraction(localVar("e"), { persistent: true }))).toEqual([
      `set ${of} to {_e}`,
      `set ${of} to ${of} where [input is an interaction]`,
      `make ${of} persistent`,
    ]);
    expect(lines(removeInteraction(localList("e")))).toEqual([
      `set ${of} to {_e::*}`,
      `set ${of} to ${of} where [input is an interaction]`,
      `delete entities within ${of}`,
    ]);
  });

  it("rejects what no interaction can take", () => {
    const bad: InteractionOptions[] = [{}, { width: -1 }, { height: Infinity }, { tag: "" }];
    for (const changes of bad) {
      expect(() => setInteraction(localVar("e"), changes), JSON.stringify(changes)).toThrow(
        RangeError,
      );
    }
  });
});
