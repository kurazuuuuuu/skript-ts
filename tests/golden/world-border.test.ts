import { describe, expect, it } from "vitest";
import {
  borderCenter,
  borderSize,
  emit,
  isEngineOnlyScript,
  localVar,
  locationOf,
  onJoin,
  player,
  script,
  set,
  setBorderCenter,
  setBorderSize,
  timespan,
  world,
  worldOf,
} from "../../src/index.js";
import { worldBorderScript } from "../../examples/worldborder.js";
import { fixture } from "./fixture.js";

describe("world borders", () => {
  it("emits the sample, which is not engine-only", () => {
    expect(emit(worldBorderScript)).toBe(fixture("worldborder.sk"));
    expect(isEngineOnlyScript(worldBorderScript)).toBe(false);
  });

  it("sets the size at once or over a time, and the center", () => {
    const out = emit(
      script(
        onJoin([
          setBorderSize(world("world"), 200),
          setBorderSize(world("world"), 88, timespan(60, "seconds")),
          setBorderCenter(worldOf(player()), locationOf(player())),
          set(localVar("size"), borderSize(world("world"))),
          set(localVar("center"), borderCenter(world("world"))),
        ]),
      ),
    );
    expect(
      out
        .split("\n")
        .filter((line) => line.includes("border"))
        .map((line) => line.trim()),
    ).toEqual([
      'set world border diameter of world border of world "world" to 200',
      'expand world border of world "world" to 88 over 60 seconds',
      "set world border center of world border of world of player to location of player",
      'set {_size} to world border size of world border of world "world"',
      'set {_center} to world border center of world border of world "world"',
    ]);
  });
});
