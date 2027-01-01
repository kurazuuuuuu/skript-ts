import { describe, expect, it } from "vitest";
import {
  defineBgm,
  emit,
  emitIr,
  isEngineOnlyScript,
  keysBlend,
  noteBlock,
  player,
  script,
  sequence,
} from "../src/index.js";
import type { BgmScene } from "../src/index.js";
import { bgm, bgmScript } from "../examples/bgm.js";

// How it sounds from place to place is checked on the server
// (examples/behavior/bgm.behavior.ts).

const tracks = [{ instrument: noteBlock("harp"), part: sequence(["F#4", "F#5"], "1m") }];
/** Scenes the types know nothing about. */
const make =
  (scenes: Record<string, BgmScene>, options: object = {}, name = "a") =>
  () =>
    defineBgm(name, { bpm: 150, scenes, ...options });

describe("keysBlend", () => {
  it("lets keys overlap that share all notes but one", () => {
    for (const [a, b] of [
      ["D", "D"],
      ["D", "Bm"],
      ["D", "A"],
      ["D", "Em"],
      ["C", "F"],
      ["Db", "F#"],
      ["B", "Gb"],
    ] as const) {
      expect(keysBlend(a, b), `${a} ${b}`).toBe(true);
      expect(keysBlend(b, a), `${b} ${a}`).toBe(true);
    }
    for (const [a, b] of [
      ["D", "Dm"],
      ["C", "D"],
      ["C", "F#"],
      ["Am", "Cm"],
    ] as const) {
      expect(keysBlend(a, b), `${a} ${b}`).toBe(false);
    }
  });
});

describe("defineBgm (engine-only)", () => {
  it("is made of scores and functions", () => {
    expect(isEngineOnlyScript(bgmScript)).toBe(true);
    expect(() => emit(bgmScript)).toThrow(/engine-only/);
    expect(Object.keys(bgm.scores)).toEqual([
      "town",
      "market",
      "forest",
      "cave",
      "shrine",
      "fight",
    ]);
    expect(bgm.scores.cave.id).toBe("bgm_cave");
    expect(bgm.scores.shrine.notes).toEqual([]);
  });

  it("only lets the keys that do not fit follow each other", () => {
    const ir = emitIr(script(...bgm.definitions));
    const pairs = /"\|([a-z]+>[a-z]+(?:\|[a-z]+>[a-z]+)*)\|"/.exec(ir)?.[1]?.split("|");
    expect(pairs).toEqual([
      "town>cave",
      "market>cave",
      "forest>cave",
      "cave>town",
      "cave>market",
      "cave>forest",
      "cave>fight",
      "fight>cave",
    ]);
  });

  it("the variation pair play carries the delay (issue #268)", () => {
    const ir = JSON.parse(emitIr(script(...bgm.definitions))) as unknown;
    const pairPlays: Record<string, unknown>[] = [];
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (v !== null && typeof v === "object") {
        const node = v as Record<string, unknown>;
        if (node.kind === "extStmt" && node.id === "skript-ts:playScore") {
          const args = node.args as Record<string, unknown> | undefined;
          if (args?.follow !== undefined) pairPlays.push(args);
        }
        Object.values(node).forEach(walk);
      }
    };
    walk(ir);
    expect(pairPlays.length).toBeGreaterThan(0);
    for (const play of pairPlays) expect(play.delay).toBeDefined();
  });

  it("refuses what cannot work", () => {
    expect(make({ a: { tracks } }, {}, "A")).toThrow(/invalid name/);
    expect(make({})).toThrow(/at least one scene/);
    expect(make({ "the town": { tracks } })).toThrow(/invalid scene name/);
    expect(make({ a: { tracks, key: "H" as "B" } })).toThrow(/invalid key/);
    expect(make({ a: { tracks }, b: { tracks, variationOf: "c" } })).toThrow(/variationOf/);
    expect(make({ a: { tracks, variationOf: "a" } })).toThrow(/variationOf/);
    expect(make({ a: { tracks }, b: { tracks, length: "4m", variationOf: "a" } })).toThrow(
      /as many measures/,
    );
    for (const options of [{ fade: -1 }, { phrase: 0 }, { phrase: 1.5 }, { settleSeconds: NaN }]) {
      expect(make({ a: { tracks } }, options), JSON.stringify(options)).toThrow(/must be/);
    }
    // @ts-expect-error no such scene
    expect(() => bgm.play(player(), "desert")).toThrow(/there is no scene/);
    // @ts-expect-error not a scene for the top
    expect(() => bgm.overlay(player(), "town")).toThrow(/no priority/);
  });
});
