import { describe, expect, it } from "vitest";
import {
  biomeOf,
  emit,
  type Expr,
  isEngineOnlyScript,
  localVar,
  location,
  onJoin,
  player,
  plus,
  script,
  set,
  surfaceY,
  world,
} from "../../src/index.js";
import { terrainScript } from "../../examples/terrain.js";
import { fixture } from "./fixture.js";

const emitted = (value: Expr): string | undefined =>
  emit(script(onJoin([set(localVar("v"), value)])))
    .trimEnd()
    .split("\n")
    .at(-1)
    ?.replace("    set {_v} to ", "");

describe("whole sample programs (golden fixtures)", () => {
  it("terrain", () => {
    expect(emit(terrainScript)).toBe(fixture("terrain.sk"));
    expect(isEngineOnlyScript(terrainScript)).toBe(false);
  });
});

describe("terrain", () => {
  it("asks for the chunk before it looks for the ground", () => {
    expect(emitted(surfaceY(1, -2.5))).toBe(
      "(((y-coordinate of highest block at location(1, 0, -2.5)) + 0.5) if chunk at location(1, 0, -2.5) is loaded else {_skript-ts-nothing})",
    );
    expect(emitted(surfaceY(1, 2, world("mine")))).toContain(
      'chunk at location(1, 0, 2, world "mine") is loaded',
    );
  });

  it("stays one value inside a larger expression", () => {
    expect(emitted(plus(surfaceY(1, 2), 3))).toMatch(/^\(?\(.* else \{_skript-ts-nothing\}\) \+ 3/);
  });

  it("asks for the world before it reads the biome, which throws without one", () => {
    expect(emitted(biomeOf(player()))).toBe(
      "(concat(biome at player) if world of player is set else {_skript-ts-nothing})",
    );
    expect(emitted(biomeOf(location(1, 2, 3)))).toContain("concat(biome at location(1, 2, 3))");
  });
});
